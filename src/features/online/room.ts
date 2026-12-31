import type Peer from 'peerjs'
import type { DataConnection, MediaConnection } from 'peerjs'

/** PeerJS (WebRTC) só é baixado quando o jogador entra numa sala: o lobby abre mais rápido. */
let PeerCls: typeof Peer | null = null
let peerLoading: Promise<typeof Peer> | null = null
export function loadPeer(): Promise<typeof Peer> {
  peerLoading ??= import('peerjs').then((m) => (PeerCls = m.default))
  return peerLoading
}
import { gameTag } from '../../../shared/games'
import { GAME } from '../../games/current'
import type { Msg } from '../../shared/types'
import { voiceOnlyStreams } from '../camera/media'
import { applyLevel, readOutbound, SAMPLE_MS, sampleFrom, VideoHealth, type RawOut, type SlowCause } from './videoHealth'

const PREFIX = 'mesatcg-'

/** Mensagens que só valem pela última versão: na queda, guarda só a mais nova de cada tipo. */
const LATEST_ONLY = new Set<Msg['type']>(['state', 'vboard', 'tokens', 'clock', 'hello', 'look', 'decklist', 'video'])
/** Envelope com número de sequência (as outras mensagens chegam uma vez só, mesmo com queda no meio). */
type Wire = { t: 'env'; sid: string; s: number; m: Msg } | { t: 'ack'; sid: string; s: number } | { t: 'ping' }
const isWire = (d: unknown): d is Wire => typeof d === 'object' && !!d && 't' in d && !('type' in d)
/** Sem nada do oponente por esse tempo com o canal "aberto": a conexão morreu (ex.: Wi-Fi caiu). */
const DEAD_MS = 12000

/** Servidor de sinalização. Sem variáveis, usa o servidor público gratuito do PeerJS. */
export function peerOptions() {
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
  /** Quantas pessoas estão assistindo e quantas telas de transmissão estão abertas (só o anfitrião recebe). */
  onSpectators?: (n: number, live: number) => void
  /** O vídeo que mando ficou lento (e por quê), ou voltou ao normal (null). */
  onMyVideo?: (cause: SlowCause | null) => void
  /** O vídeo que recebo quase parou, ou voltou. */
  onVideoStall?: (stalled: boolean) => void
}

/** Mensagem repassada aos espectadores: de quem veio (anfitrião ou convidado) e o conteúdo. */
export type SpecMsg = { t: 'spec'; from: 'host' | 'guest'; m: Msg }
/** Tipos que o espectador precisa logo ao entrar (o estado mais recente de cada jogador). */
const SNAPSHOT = new Set<Msg['type']>(['hello', 'look', 'state', 'vboard', 'turn', 'clock', 'decklist', 'series', 'tokens'])
/** Marcadores: de quem é a câmera em que eles estão (cada um pode pôr na sua ou na do outro). */
export const tokensOwner = (from: 'host' | 'guest', on?: 'sender' | 'receiver') => (on === 'receiver' ? (from === 'host' ? 'guest' : 'host') : from)
type SpecMeta = { spectator?: boolean; live?: boolean }
const isLive = (c: DataConnection) => !!(c.metadata as SpecMeta | undefined)?.live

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
  /** Partida marcada: o convidado pode chegar antes e espera o anfitrião abrir a sala. */
  private waitHost: boolean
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
  /** Saúde do vídeo: ajusta a resolução que mando e percebe quando o vídeo recebido para. */
  private health = new VideoHealth()
  private healthTimer: ReturnType<typeof setInterval> | null = null
  private lastRaw: RawOut | null = null
  private lastIn: { frames: number; at: number } | null = null
  private slowIn = 0
  private stalled = false
  // Espectadores (só no anfitrião): canais de dados, último estado de cada jogador e o vídeo do convidado.
  private specs: DataConnection[] = []
  private specCache = new Map<string, SpecMsg>()
  private remote: MediaStream | null = null
  private specCalls = new Map<string, MediaConnection>()
  private allowSpec = true
  /** Aceita espectadores (o anfitrião pode fechar a sala para quem só quer assistir). */
  get allowSpectators() {
    return this.allowSpec
  }
  set allowSpectators(on: boolean) {
    this.allowSpec = on
    if (!on) for (const c of [...this.specs]) this.refuse(c)
  }
  private refuse(conn: DataConnection) {
    if (conn.open) conn.send({ t: 'spec-off' })
    setTimeout(() => conn.close(), 300)
  }
  /** Nome do anfitrião, para o espectador que entra antes do convidado. */
  myName = ''

  private relay(from: 'host' | 'guest', m: Msg) {
    if (!this.isHost) return
    const sm: SpecMsg = { t: 'spec', from, m }
    if (SNAPSHOT.has(m.type)) this.specCache.set(`${m.type === 'tokens' ? tokensOwner(from, m.on) : from}:${m.type}`, sm)
    for (const c of this.specs) if (c.open) c.send(sm)
  }
  private attachSpectator(conn: DataConnection) {
    if (!this.allowSpectators) {
      conn.on('open', () => this.refuse(conn))
      return
    }
    this.specs.push(conn)
    const update = () => {
      const open = this.specs.filter((c) => c.open)
      this.ev.onSpectators?.(open.length, open.filter(isLive).length)
    }
    conn.on('open', () => {
      // Foto do momento: nomes, tabuleiros, vidas e turno.
      if (!this.specCache.has('host:hello')) conn.send({ t: 'spec', from: 'host', m: { type: 'hello', name: this.myName, ...gameTag(GAME) } } satisfies SpecMsg)
      for (const k of ['host:hello', 'guest:hello', ...[...this.specCache.keys()].filter((k) => !k.endsWith(':hello'))]) {
        const sm = this.specCache.get(k)
        if (sm) conn.send(sm)
      }
      this.callSpec(conn, 'host', this.localStream)
      if (this.remote) this.callSpec(conn, 'guest', this.remote)
      update()
    })
    conn.on('close', () => {
      this.specs = this.specs.filter((c) => c !== conn)
      update()
    })
  }
  /** Manda o vídeo de um jogador para um espectador (no lugar do anterior, se ele trocou de câmera). */
  private callSpec(conn: DataConnection, who: 'host' | 'guest', stream: MediaStream) {
    const peer = this.peer
    if (!peer || peer.destroyed) return
    const key = `${conn.peer}:${who}`
    const old = this.specCalls.get(key)
    // Na transmissão as cartas precisam sair nítidas desde o começo.
    const call = peer.call(conn.peer, stream, { metadata: { who }, ...(isLive(conn) ? { sdpTransform: hiBitrateSdp } : {}) })
    if (call) this.specCalls.set(key, call)
    old?.close()
  }

  constructor(opts: { isHost: boolean; code: string; localStream: MediaStream; events: RoomEvents; waitHost?: boolean }) {
    this.waitHost = !!opts.waitHost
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
    if (!isWire(d)) {
      this.relay('guest', d as Msg)
      return this.ev.onMessage(d as Msg)
    }
    if (d.t === 'ping') return
    if (d.t === 'ack') {
      if (d.sid === this.seq.sid) this.unacked = this.unacked.filter((u) => u.s > d.s)
      return
    }
    if (d.sid !== this.seq.inSid) {
      // Outro remetente (oponente novo ou que limpou o navegador): começa a contar de novo.
      this.seq.inSid = d.sid
      this.seq.in = 0
      this.ahead.clear()
    }
    // Entrega sempre em ordem: se chegou uma mensagem adiantada (a anterior se perdeu na queda), guarda até a que falta chegar.
    if (d.s === this.seq.in + 1) {
      this.deliver(d.m)
      this.seq.in = d.s
      for (let m = this.ahead.get(this.seq.in + 1); m; m = this.ahead.get(this.seq.in + 1)) {
        this.ahead.delete(this.seq.in + 1)
        this.seq.in++
        this.deliver(m)
      }
      this.saveSeq()
    } else if (d.s > this.seq.in + 1 && this.ahead.size < 500) this.ahead.set(d.s, d.m)
    // Confirma até a última recebida em sequência (o remetente reenvia o resto).
    if (conn.open) conn.send({ t: 'ack', sid: d.sid, s: this.seq.in } satisfies Wire)
  }
  private ahead = new Map<number, Msg>()
  private deliver(m: Msg) {
    this.relay('guest', m)
    this.ev.onMessage(m)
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
    this.healthTimer ??= setInterval(() => void this.checkVideo(), SAMPLE_MS)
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
    if (!PeerCls) {
      void loadPeer().then(() => !this.closed && this.start())
      return
    }
    const peer = this.isHost ? new PeerCls(PREFIX + this.code, peerOptions()) : new PeerCls(peerOptions())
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
      if ((conn.metadata as SpecMeta | undefined)?.spectator) return this.attachSpectator(conn)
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
      // Só o convidado liga para o anfitrião; espectador nunca liga.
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
      } else if (type === 'peer-unavailable' && this.waitHost) {
        this.ev.onStatus('conectando', 'seu oponente ainda não chegou, a partida abre sozinha quando ele entrar…')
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
      this.tellVideo()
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
    this.lastRaw = null
    this.lastIn = null
    this.setStalled(false)
    call.on('stream', (s) => {
      this.ev.onRemoteStream(s)
      if (this.isHost && this.remote !== s) {
        this.remote = s
        // Vídeo novo do convidado: manda também para quem está assistindo.
        for (const c of this.specs) if (c.open) this.callSpec(c, 'guest', s)
      }
      void this.tuneVideo()
    })
    call.on('close', () => {
      if (this.call === call) {
        this.call = null
        this.ev.onRemoteStream(null)
      }
    })
  }

  /** Manda o vídeo na melhor resolução que a conexão aguenta agora (em videoHealth.ts). */
  private async tuneVideo() {
    const pc = this.call?.peerConnection
    if (pc) await tuneSenders(pc, this.health.level)
  }

  /** Há câmera de verdade no vídeo que mando? (sem câmera, vai uma imagem parada) */
  private get hasCamera() {
    const t = this.localStream.getVideoTracks()[0]
    return !!t && t.readyState === 'live' && !t.muted && !voiceOnlyStreams.has(this.localStream)
  }

  /** Conta ao oponente como está o meu vídeo. */
  private tellVideo() {
    if (!this.closed) this.send({ type: 'video', cam: !voiceOnlyStreams.has(this.localStream), slow: this.health.cause })
  }

  private async checkVideo() {
    const pc = this.call?.peerConnection
    if (!pc || !this.data?.open || pc.connectionState !== 'connected') {
      this.lastRaw = null
      this.lastIn = null
      return
    }
    let stats: RTCStatsReport
    try {
      stats = await pc.getStats()
    } catch {
      return // a chamada fechou no meio
    }
    if (this.closed || pc !== this.call?.peerConnection) return
    const list: Record<string, unknown>[] = []
    stats.forEach((st) => list.push(st))
    const at = performance.now()
    this.checkIncoming(list, at)
    // Aba escondida: o navegador atrasa tudo, e a medição não diz nada sobre a conexão.
    if (!this.hasCamera || document.visibilityState !== 'visible') {
      this.lastRaw = null
      return
    }
    const raw = readOutbound(list, at)
    const sample = sampleFrom(this.lastRaw, raw)
    this.lastRaw = raw
    if (!sample) return
    const { level, cause } = this.health
    this.health.push(sample)
    if (this.health.level !== level) void this.tuneVideo()
    if (this.health.cause !== cause) {
      this.ev.onMyVideo?.(this.health.cause)
      this.tellVideo()
    }
  }

  /** Vídeo recebido abaixo de 5 quadros por segundo durante 6 s: quase parou. */
  private checkIncoming(stats: Record<string, unknown>[], at: number) {
    const st = stats.find((s) => s.type === 'inbound-rtp' && s.kind === 'video')
    const frames = Number(st?.framesReceived ?? st?.framesDecoded ?? NaN)
    const last = this.lastIn
    this.lastIn = Number.isNaN(frames) ? null : { frames, at }
    if (!last || !this.lastIn || frames < last.frames) return
    this.slowIn = ((frames - last.frames) * 1000) / (at - last.at) < 5 ? this.slowIn + 1 : 0
    this.setStalled(this.slowIn >= 3)
  }
  private setStalled(on: boolean) {
    if (!on && this.lastIn === null) this.slowIn = 0
    if (on === this.stalled) return
    this.stalled = on
    this.ev.onVideoStall?.(on)
  }

  send(m: Msg) {
    this.relay('host', m)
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
    const changed = stream !== this.localStream
    this.localStream = stream
    if (changed) for (const c of this.specs) if (c.open) this.callSpec(c, 'host', stream)
    const pc = this.call?.peerConnection
    if (!pc) return
    for (const sender of pc.getSenders()) {
      const kind = sender.track?.kind
      if (!kind) continue
      const next = stream.getTracks().find((t) => t.kind === kind)
      if (next) await sender.replaceTrack(next)
    }
    // Câmera nova: as medições da antiga não valem.
    if (changed) {
      this.lastRaw = null
      this.health = new VideoHealth()
      this.ev.onMyVideo?.(null)
      this.tellVideo()
    }
    await this.tuneVideo()
  }

  close() {
    this.closed = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    if (this.restartTimer) clearTimeout(this.restartTimer)
    if (this.beat) clearInterval(this.beat)
    if (this.healthTimer) clearInterval(this.healthTimer)
    window.removeEventListener('online', this.onOnline)
    this.call?.close()
    this.data?.close()
    for (const c of this.specs) c.close()
    this.peer?.destroy()
  }
}

/** Espectador: conecta na sala do anfitrião só para assistir (tabuleiros, registro e vídeo dos dois). */
export class Spectator {
  readonly code: string
  private peer: Peer | null = null
  private conn: DataConnection | null = null
  private closed = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private ev: { onStatus: (s: RoomStatus, detail?: string) => void; onMessage: (m: SpecMsg) => void; onStream: (who: 'host' | 'guest', s: MediaStream) => void }
  private live: boolean
  /** `live`: tela de transmissão (os jogadores são avisados). */
  constructor(code: string, ev: Spectator['ev'], live = false) {
    this.live = live
    this.code = normalizeCode(code)
    this.ev = ev
  }
  start() {
    this.ev.onStatus('conectando')
    if (!PeerCls) {
      void loadPeer().then(() => this.start())
      return
    }
    const peer = new PeerCls(peerOptions())
    this.peer = peer
    peer.on('open', () => this.connect())
    peer.on('call', (call) => {
      const who = (call.metadata as { who?: 'host' | 'guest' } | undefined)?.who ?? 'host'
      call.answer()
      call.on('stream', (s) => this.ev.onStream(who, s))
    })
    peer.on('error', (err) => {
      const type = (err as { type?: string }).type
      if (type === 'peer-unavailable') this.ev.onStatus('reconectando', 'sala não encontrada ou o anfitrião saiu; tentando de novo…')
      else this.ev.onStatus('reconectando', 'sem conexão, tentando de novo…')
      this.retry()
    })
    peer.on('disconnected', () => !this.closed && peer.reconnect())
  }
  private connect() {
    if (this.closed || !this.peer || this.conn?.open) return
    const conn = this.peer.connect(PREFIX + this.code, { reliable: true, metadata: { spectator: true, live: this.live } satisfies SpecMeta })
    this.conn = conn
    let off = false
    conn.on('open', () => this.ev.onStatus('conectado'))
    conn.on('data', (d) => {
      if (d && typeof d === 'object' && (d as SpecMsg).t === 'spec') this.ev.onMessage(d as SpecMsg)
      else if (d && typeof d === 'object' && (d as { t?: string }).t === 'spec-off') off = true
    })
    conn.on('close', () => {
      if (this.closed) return
      this.ev.onStatus('reconectando', off ? 'quem criou a sala desligou a opção de deixar assistir' : 'a conexão caiu; tentando de novo…')
      this.retry()
    })
  }
  private retry() {
    if (this.closed || this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      if (this.closed) return
      if (!this.peer || this.peer.destroyed) this.start()
      else if (this.peer.disconnected) this.peer.reconnect()
      else this.connect()
    }, 3000)
  }
  close() {
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
    this.conn?.close()
    this.peer?.destroy()
  }
}

/** Vídeo em Full HD nítido, sem ajuste pela conexão (celular mandando a mesa para o PC, em geral no mesmo Wi-Fi). */
export async function tuneSenders(pc: RTCPeerConnection, level = 0) {
  for (const sender of pc.getSenders()) if (sender.track?.kind === 'video') await applyLevel(sender, level)
}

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
