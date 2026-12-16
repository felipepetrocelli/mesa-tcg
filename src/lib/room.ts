import Peer, { type DataConnection, type MediaConnection } from 'peerjs'
import type { Msg } from './types'

const PREFIX = 'mesatcg-'

/** Mensagens que só valem pela última versão: na queda, guarda só a mais nova de cada tipo. */
const LATEST_ONLY = new Set<Msg['type']>(['state', 'vboard', 'tokens', 'clock', 'hello', 'decklist'])
/** Envelope com número de sequência (as outras mensagens chegam uma vez só, mesmo com queda no meio). */
type Wire = { t: 'env'; sid: string; s: number; m: Msg } | { t: 'ack'; sid: string; s: number } | { t: 'ping' }
const isWire = (d: unknown): d is Wire => typeof d === 'object' && !!d && 't' in d && !('type' in d)
/** Sem nada do oponente por esse tempo com o canal "aberto": a conexão morreu (ex.: Wi-Fi caiu). */
const DEAD_MS = 12000

/** Servidor de sinalização. Sem variáveis, usa o servidor público gratuito do PeerJS. */
function peerOptions() {
  const env = import.meta.env
  if (!env.VITE_PEER_HOST) return {}
  return {
    host: env.VITE_PEER_HOST as string,
    port: Number(env.VITE_PEER_PORT ?? 443),
    path: (env.VITE_PEER_PATH as string) ?? '/',
    secure: env.VITE_PEER_SECURE !== 'false',
  }
}
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function newRoomCode(len = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len))
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export type RoomStatus = 'conectando' | 'aguardando' | 'conectado' | 'reconectando' | 'desconectado' | 'erro'

export type RoomEvents = {
  onStatus: (s: RoomStatus, detail?: string) => void
  onRemoteStream: (s: MediaStream | null) => void
  onMessage: (m: Msg) => void
}

/**
 * Sala 1 contra 1 sobre WebRTC (PeerJS).
 * O anfitrião registra o ID "mesatcg-<código>"; o convidado conecta nesse ID.
 * Vídeo/áudio vão por uma MediaConnection; o estado do jogo por uma DataConnection.
 */
export class Room {
  readonly isHost: boolean
  code: string
  private peer: Peer | null = null
  private data: DataConnection | null = null
  private call: MediaConnection | null = null
  private localStream: MediaStream
  private ev: RoomEvents
  private closed = false
  /** Já esteve conectado: quedas viram tentativas automáticas de reconexão. */
  private wasConnected = false
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private idRetries = 0
  private restartTimer: ReturnType<typeof setTimeout> | null = null
  private restartMs = 2000
  private beat: ReturnType<typeof setInterval> | null = null
  private lastHeard = 0
  /** Entrega garantida: sequência que mando, o que ainda não confirmaram e o que já recebi. */
  private seq: { sid: string; out: number; inSid: string; in: number }
  private unacked: { s: number; m: Msg; at: number }[] = []
  private latest = new Map<Msg['type'], Msg>()
  private onOnline = () => this.kick()

  constructor(opts: { isHost: boolean; code: string; localStream: MediaStream; events: RoomEvents }) {
    this.isHost = opts.isHost
    this.code = normalizeCode(opts.code)
    this.localStream = opts.localStream
    this.ev = opts.events
    let saved: Room['seq'] | null = null
    try {
      saved = JSON.parse(localStorage.getItem(this.seqKey) ?? 'null')
    } catch {
      saved = null
    }
    this.seq = saved ?? { sid: Math.random().toString(36).slice(2, 10), out: 0, inSid: '', in: 0 }
  }

  private get seqKey() {
    return `mesa.seq.${this.code}.${this.isHost ? 'h' : 'g'}`
  }
  private saveSeq() {
    try {
      localStorage.setItem(this.seqKey, JSON.stringify(this.seq))
    } catch {
      /* sem espaço */
    }
  }

  /** Recebeu algo do canal de dados: confirma, descarta repetidas e entrega. */
  private receive(conn: DataConnection, d: unknown) {
    this.lastHeard = Date.now()
    if (!isWire(d)) return this.ev.onMessage(d as Msg)
    if (d.t === 'ping') return
    if (d.t === 'ack') {
      if (d.sid === this.seq.sid) this.unacked = this.unacked.filter((u) => u.s > d.s)
      return
    }
    if (d.sid !== this.seq.inSid) {
      // Outro remetente (oponente novo ou que limpou o navegador): começa a contar de novo.
      this.seq.inSid = d.sid
      this.seq.in = 0
    }
    if (d.s > this.seq.in) {
      this.seq.in = d.s
      this.saveSeq()
      this.ev.onMessage(d.m)
    }
    if (conn.open) conn.send({ t: 'ack', sid: d.sid, s: d.s } satisfies Wire)
  }

  /** Conexão aberta: manda o que ficou parado durante a queda. */
  private flush() {
    const c = this.data
    if (!c?.open) return
    for (const m of this.latest.values()) c.send(m)
    this.latest.clear()
    for (const u of this.unacked) {
      u.at = Date.now()
      c.send({ t: 'env', sid: this.seq.sid, s: u.s, m: u.m } satisfies Wire)
    }
  }

  /** Tenta de novo agora (voltou a internet, ou o usuário pediu). */
  kick() {
    if (this.closed || this.data?.open) return
    const peer = this.peer
    if (!peer || peer.destroyed) return this.restart(0)
    if (peer.disconnected) peer.reconnect()
    else if (!this.isHost) this.connectToHost()
  }

  /** Recria a conexão com o servidor de salas (sem internet, servidor caiu…), com espera crescente. */
  private restart(ms = this.restartMs) {
    if (this.closed || this.restartTimer) return
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      if (this.closed) return
      this.peer?.destroy()
      this.restartMs = Math.min(this.restartMs * 1.5, 15000)
      this.start()
    }, ms)
  }

  /** Convidado: tenta (de novo) abrir dados e vídeo com o anfitrião. */
  private connectToHost() {
    const peer = this.peer
    if (!peer || this.closed || this.data?.open) return
    if (peer.disconnected) {
      peer.reconnect()
      return // 'open' chama de novo
    }
    const target = PREFIX + this.code
    this.call?.close()
    this.attachData(peer.connect(target, { reliable: true }))
    this.attachCall(peer.call(target, this.localStream, { sdpTransform: hiBitrateSdp }))
  }

  private scheduleRetry(ms = 3000) {
    if (this.closed || this.retryTimer) return
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      if (this.closed || this.data?.open) return
      this.connectToHost()
      this.scheduleRetry(Math.min(ms * 1.5, 10000))
    }, ms)
  }

  start() {
    if (!this.beat) {
      window.addEventListener('online', this.onOnline)
      // Batimento: mostra que a conexão está viva e detecta queda silenciosa.
      this.beat = setInterval(() => {
        const c = this.data
        if (!c?.open) return
        c.send({ t: 'ping' } satisfies Wire)
        if (Date.now() - this.lastHeard > DEAD_MS) return c.close()
        // Sem confirmação há 5 s: manda de novo (quem recebe ignora repetidas).
        if (this.unacked.some((u) => Date.now() - u.at > 5000)) this.flush()
      }, 3000)
    }
    this.ev.onStatus(this.wasConnected ? 'reconectando' : 'conectando')
    const peer = this.isHost ? new Peer(PREFIX + this.code, peerOptions()) : new Peer(peerOptions())
    this.peer = peer

    peer.on('open', () => {
      this.idRetries = 0
      this.restartMs = 2000
      if (this.isHost) {
        if (!this.data?.open) this.ev.onStatus(this.wasConnected ? 'reconectando' : 'aguardando')
      } else {
        this.connectToHost()
      }
    })

    peer.on('connection', (conn) => {
      if (this.data?.open && Date.now() - this.lastHeard > 6000) {
        // A conexão antiga estava morta (o oponente caiu e voltou): troca pela nova.
        const old = this.data
        this.data = null
        old.close()
      }
      if (this.data && this.data.open) {
        // Sala cheia: recusa um terceiro jogador.
        conn.on('open', () => {
          conn.send({ type: 'chat', text: 'Sala cheia.', at: Date.now() } satisfies Msg)
          setTimeout(() => conn.close(), 500)
        })
        return
      }
      this.attachData(conn)
    })

    peer.on('call', (call) => {
      if (this.call && this.call.open && this.data?.open) {
        call.close()
        return
      }
      call.answer(this.localStream, { sdpTransform: hiBitrateSdp })
      this.attachCall(call)
    })

    peer.on('disconnected', () => {
      if (!this.closed) peer.reconnect()
    })

    peer.on('error', (err) => {
      const type = (err as { type?: string }).type
      if (type === 'unavailable-id' && (this.idRetries < 8 || this.wasConnected)) {
        // Recarregou a página: o servidor ainda guarda o código antigo por alguns segundos.
        this.idRetries++
        this.ev.onStatus('reconectando', 'liberando o código da sala…')
        peer.destroy()
        setTimeout(() => !this.closed && this.start(), 4000)
      } else if (type === 'unavailable-id') {
        this.ev.onStatus('erro', 'Esse código de sala já está em uso. Crie outra sala.')
      } else if (type === 'peer-unavailable' && !this.isHost && this.wasConnected) {
        // O anfitrião caiu ou recarregou: continua tentando.
        this.ev.onStatus('reconectando', 'esperando o oponente voltar…')
        this.scheduleRetry()
      } else if (type === 'peer-unavailable') {
        this.ev.onStatus('erro', 'Sala não encontrada. Confira o código ou peça um link novo.')
      } else if (type === 'browser-incompatible') {
        this.ev.onStatus('erro', 'Este navegador não suporta WebRTC.')
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed' || type === 'disconnected') {
        // Sem internet ou servidor de salas fora do ar: continua tentando sozinho.
        this.ev.onStatus(this.wasConnected || this.data?.open ? 'reconectando' : 'conectando', navigator.onLine ? 'sem resposta do servidor de salas, tentando de novo…' : 'sem internet, tentando de novo quando voltar…')
        if (!this.data?.open) this.restart()
      } else {
        this.ev.onStatus('erro', String(err))
      }
    })
  }

  private attachData(conn: DataConnection) {
    this.data = conn
    conn.on('open', () => {
      this.wasConnected = true
      this.lastHeard = Date.now()
      this.ev.onStatus('conectado')
      this.flush()
    })
    conn.on('data', (d) => this.receive(conn, d))
    conn.on('close', () => {
      if (this.data === conn) {
        this.data = null
        if (this.closed) return
        if (this.isHost) {
          // libera a chamada antiga para o oponente poder ligar de novo
          this.call?.close()
          this.call = null
          this.ev.onRemoteStream(null)
          this.ev.onStatus('reconectando', 'esperando o oponente voltar…')
        } else {
          this.ev.onStatus('reconectando', 'tentando reconectar…')
          this.scheduleRetry(1500)
        }
      }
    })
  }

  private attachCall(call: MediaConnection) {
    this.call = call
    call.on('stream', (s) => {
      this.ev.onRemoteStream(s)
      void this.tuneVideo()
    })
    call.on('close', () => {
      if (this.call === call) {
        this.call = null
        this.ev.onRemoteStream(null)
      }
    })
  }

  /**
   * Prioriza nitidez em vez de fluidez: para ler e reconhecer cartas,
   * resolução importa mais que quadros por segundo.
   */
  private async tuneVideo() {
    const pc = this.call?.peerConnection
    if (!pc) return
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== 'video') continue
      sender.track.contentHint = 'detail'
      const params = sender.getParameters()
      params.degradationPreference = 'maintain-resolution'
      if (!params.encodings?.length) params.encodings = [{}]
      params.encodings[0].maxBitrate = 8_000_000
      params.encodings[0].maxFramerate = 30
      params.encodings[0].scaleResolutionDownBy = 1
      try {
        await sender.setParameters(params)
      } catch {
        /* navegador sem suporte: segue com o padrão */
      }
    }
  }

  /** Resolução e taxa do vídeo que estou mandando e recebendo (para mostrar a qualidade real). */
  async videoStats(): Promise<VideoStats | null> {
    const pc = this.call?.peerConnection
    if (!pc) return null
    const r = await pc.getStats()
    const out: VideoStats = {}
    const now = performance.now()
    r.forEach((st) => {
      if (st.type === 'outbound-rtp' && st.kind === 'video') {
        out.sendW = st.frameWidth
        out.sendH = st.frameHeight
        out.sendFps = st.framesPerSecond
        out.limit = st.qualityLimitationReason
        if (this.lastOut) out.sendKbps = Math.round(((st.bytesSent - this.lastOut.bytes) * 8) / (now - this.lastOut.at))
        this.lastOut = { bytes: st.bytesSent, at: now }
      }
      if (st.type === 'inbound-rtp' && st.kind === 'video') {
        out.recvW = st.frameWidth
        out.recvH = st.frameHeight
        out.recvFps = st.framesPerSecond
      }
    })
    return out
  }
  private lastOut: { bytes: number; at: number } | null = null

  send(m: Msg) {
    const open = !!this.data?.open
    if (LATEST_ONLY.has(m.type)) {
      if (open) this.data!.send(m)
      else this.latest.set(m.type, m)
      return
    }
    const s = ++this.seq.out
    this.saveSeq()
    this.unacked.push({ s, m, at: Date.now() })
    if (this.unacked.length > 500) this.unacked.shift()
    if (open) this.data!.send({ t: 'env', sid: this.seq.sid, s, m } satisfies Wire)
  }

  get connected() {
    return !!this.data?.open
  }

  /** Troca a câmera/microfone sem derrubar a chamada. */
  async replaceStream(stream: MediaStream) {
    this.localStream = stream
    const pc = this.call?.peerConnection
    if (!pc) return
    for (const sender of pc.getSenders()) {
      const kind = sender.track?.kind
      if (!kind) continue
      const next = stream.getTracks().find((t) => t.kind === kind)
      if (next) await sender.replaceTrack(next)
    }
    await this.tuneVideo()
  }

  close() {
    this.closed = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    if (this.restartTimer) clearTimeout(this.restartTimer)
    if (this.beat) clearInterval(this.beat)
    window.removeEventListener('online', this.onOnline)
    this.call?.close()
    this.data?.close()
    this.peer?.destroy()
  }
}

export type VideoStats = { sendW?: number; sendH?: number; sendFps?: number; sendKbps?: number; limit?: string; recvW?: number; recvH?: number; recvFps?: number }

/**
 * Faz o Chrome começar o vídeo já com taxa alta (em vez de subir aos poucos a partir de ~300 kbps),
 * para a mesa chegar nítida em 1080p logo no início.
 */
export function hiBitrateSdp(sdp: string): string {
  const lines = sdp.split('\r\n')
  const out: string[] = []
  let inVideo = false
  for (const l of lines) {
    if (l.startsWith('m=')) inVideo = l.startsWith('m=video')
    if (inVideo && l.startsWith('a=fmtp:') && !l.includes('x-google-start-bitrate') && !/apt=/.test(l)) {
      out.push(`${l};x-google-start-bitrate=3000;x-google-min-bitrate=1200;x-google-max-bitrate=8000`)
      continue
    }
    out.push(l)
    if (inVideo && l.startsWith('c=IN')) out.push('b=AS:8000')
  }
  return out.join('\r\n')
}
