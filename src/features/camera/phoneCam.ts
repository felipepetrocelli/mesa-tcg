/**
 * Celular como câmera do PC: o celular abre o link do QR code e manda só o vídeo, direto para o PC (WebRTC).
 * O PC usa essa imagem no lugar da webcam: prévia, leitura das cartas e sala funcionam igual.
 */
import type Peer from 'peerjs'
import type { DataConnection, MediaConnection } from 'peerjs'
import { SITE_URL } from '../../shared/brand'
import { hiBitrateSdp, loadPeer, newRoomCode, normalizeCode, peerOptions, tuneSenders } from '../online/room'

/**
 * Desligado no site desde 30/12/2026 (Felipe, por causa do custo): em algumas redes a ligação direta não abre
 * e faltaria um servidor pago para repassar o vídeo. Os testes no navegador ligam com VITE_PHONE_CAM=1.
 * Para trazer de volta, veja "Celular como câmera" em docs/ARCHITECTURE.md.
 */
export const PHONE_CAM_ON = import.meta.env?.VITE_PHONE_CAM === '1'

const PARAM = 'camera'
const PREFIX = 'mesatcg-cam-'
const KEY = 'mesa.phonecam'
/** Valor de "câmera escolhida" quando a imagem vem do celular. */
export const PHONE_CAM = 'celular'
const BEAT_MS = 3000
/** Sem sinal do outro lado por esse tempo: a ligação morreu. */
const DEAD_MS = 12000
/** Os dois se acharam, mas a ligação direta não abriu nesse tempo: a rede não deixa. */
const OPEN_MS = 15000
/** O celular desiste de procurar o PC depois disso, para não gastar a bateria a noite toda. */
const GIVE_UP_MS = 10 * 60_000

/** Quem tem o código consegue mandar imagem para o PC, então ele é bem maior que o da sala. */
export const newPhoneCode = () => newRoomCode(16)
export const isPhoneCamUrl = (search = location.search) => PHONE_CAM_ON && new URLSearchParams(search).has(PARAM)
export const phoneCamCode = (search = location.search) => normalizeCode(new URLSearchParams(search).get(PARAM) ?? '')
export function phoneCamUrl(code: string, lang: string): string {
  // No arquivo baixado não há endereço que o celular consiga abrir: usa o site.
  const base = location.protocol === 'file:' ? `${SITE_URL}/` : `${location.origin}${location.pathname}`
  return `${base}?${new URLSearchParams({ [PARAM]: code, lang })}`
}

/**
 * Código desta aba e a situação dele. O código é o mesmo até a aba fechar: fechar a janela do QR code, recarregar o PC
 * ou trocar de câmera e voltar não pode deixar o celular procurando um código que não existe mais.
 */
export type SavedPhone = { code: string; state: 'esperando' | 'ligado' | 'desligado' }
export function savedPhone(): SavedPhone | null {
  if (!PHONE_CAM_ON) return null
  try {
    const [code, state] = (sessionStorage.getItem(KEY) ?? '').split(':')
    return code ? { code, state: (state as SavedPhone['state']) || 'ligado' } : null
  } catch {
    return null
  }
}
export function savePhone(p: SavedPhone) {
  try {
    sessionStorage.setItem(KEY, `${p.code}:${p.state}`)
  } catch {
    /* sem armazenamento: só não volta sozinho ao recarregar */
  }
}

/** `bye`: o outro lado encerrou de propósito. `hidden`/`shown`: a página do celular saiu da frente ou voltou. */
type Wire = { t: 'ping' } | { t: 'bye' } | { t: 'hidden' } | { t: 'shown' }
const say = (c: DataConnection | null, m: Wire) => {
  if (c?.open) c.send(m)
}
const metaId = (c: DataConnection | MediaConnection) => (c.metadata as { id?: string } | undefined)?.id
/** Avisa e fecha: o aviso precisa sair antes de a conexão fechar. */
const farewell = (c: DataConnection | null, then: () => void) => {
  say(c, { t: 'bye' })
  setTimeout(then, 300)
}

/**
 * Registro no servidor que apresenta os aparelhos, refeito sozinho quando a internet cai.
 * O vídeo não passa por ele: com o celular ligado, uma queda aqui não derruba a imagem.
 */
class Link {
  peer: Peer | null = null
  closed = false
  private timer: ReturnType<typeof setTimeout> | null = null
  private wait = 2000
  private id: string | null
  private setup: (p: Peer) => void
  private live: () => boolean
  constructor(id: string | null, setup: (p: Peer) => void, live: () => boolean) {
    this.id = id
    this.setup = setup
    this.live = live
  }
  async start() {
    let Cls: typeof Peer
    try {
      Cls = await loadPeer()
    } catch {
      return this.again()
    }
    if (this.closed) return
    const peer = this.id ? new Cls(this.id, peerOptions()) : new Cls(peerOptions())
    this.peer = peer
    peer.on('open', () => (this.wait = 2000))
    peer.on('disconnected', () => peer === this.peer && this.again())
    // Código ainda preso no servidor (página recarregada), sem internet, servidor fora: tenta de novo. PC ausente é com quem procura.
    peer.on('error', (e) => (e as { type?: string }).type !== 'peer-unavailable' && peer === this.peer && this.again())
    this.setup(peer)
  }
  private again() {
    if (this.closed || this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      if (this.closed) return
      this.wait = Math.min(this.wait * 1.5, 15000)
      const p = this.peer
      if (p && !p.destroyed && !p.disconnected) return
      if (p && !p.destroyed && this.live()) {
        p.reconnect()
        return
      }
      p?.destroy()
      void this.start()
    }, this.wait)
  }
  close() {
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
    this.peer?.destroy()
  }
}

/** `esperando`: ainda sem imagem. `achou`: o celular chamou e está ligando. `rede`: chamou, mas a ligação direta não fechou. `pausado`: a página do celular está atrás de outra ou a tela apagou. `caiu`: já teve imagem e perdeu. */
export type PhoneStatus = 'esperando' | 'achou' | 'rede' | 'ligado' | 'pausado' | 'caiu'

/** Lado do PC: espera o celular e entrega a imagem dele. */
export class PhoneCamHost {
  private link: Link
  private conn: DataConnection | null = null
  private call: MediaConnection | null = null
  private track: MediaStreamTrack | null = null
  private heard = 0
  private beat: ReturnType<typeof setInterval>
  private ev: { onVideo: (t: MediaStreamTrack) => void; onStatus: (s: PhoneStatus) => void }

  constructor(code: string, ev: PhoneCamHost['ev']) {
    this.ev = ev
    this.link = new Link(PREFIX + code, (p) => this.listen(p), () => !!this.conn?.open)
    this.beat = setInterval(() => {
      if (!this.conn?.open) return
      say(this.conn, { t: 'ping' })
      if (Date.now() - this.heard > DEAD_MS) this.lost(this.conn)
    }, BEAT_MS)
    void this.link.start()
  }

  private listen(peer: Peer) {
    peer.on('connection', (conn) => {
      const old = this.conn
      this.conn = conn
      this.heard = Date.now()
      // Outro celular leu o código: vale o último. O mesmo, voltando de uma queda, só troca a conexão.
      if (old && metaId(old) !== metaId(conn)) farewell(old, () => old.close())
      else old?.close()
      if (!this.track) this.ev.onStatus('achou')
      const slow = setTimeout(() => {
        if (conn !== this.conn || conn.open || this.track) return
        this.lost(conn)
        this.ev.onStatus('rede')
      }, OPEN_MS)
      conn.on('open', () => clearTimeout(slow))
      conn.on('data', (d) => {
        if (conn !== this.conn) return
        this.heard = Date.now()
        const t = (d as Wire | null)?.t
        if (t === 'hidden') this.ev.onStatus('pausado')
        else if (t === 'shown' && this.track) this.ev.onStatus('ligado')
        else if (t === 'bye') this.lost(conn)
      })
      conn.on('close', () => this.lost(conn))
    })
    peer.on('call', (call) => {
      const old = this.call
      this.call = call
      old?.close()
      call.answer()
      call.on('stream', (s) => {
        const t = s.getVideoTracks()[0]
        // O PeerJS avisa uma vez por faixa e pode repetir a mesma.
        if (call !== this.call || !t || t === this.track) return
        this.track = t
        this.ev.onVideo(t)
        this.ev.onStatus('ligado')
      })
    })
  }

  private lost(conn: DataConnection) {
    if (conn !== this.conn || this.link.closed) return
    this.conn = null
    conn.close()
    this.call?.close()
    this.call = null
    this.ev.onStatus(this.track ? 'caiu' : 'esperando')
    this.track = null
  }

  close() {
    clearInterval(this.beat)
    this.link.closed = true
    this.track?.stop()
    farewell(this.conn, () => {
      this.call?.close()
      this.conn?.close()
      this.link.close()
    })
  }
}

/** `procurando`: tentando achar o PC. `encerrado`: o PC trocou de câmera ou de celular. `parado`: procurou por muito tempo. */
export type SenderStatus = 'procurando' | 'ligado' | 'encerrado' | 'parado'

/** Por que ainda não ligou. `sem-pc`: ninguém esperando com esse código. `rede`: o PC existe, mas a ligação direta não abre. */
export type SenderWhy = '' | 'sem-pc' | 'rede'

/** Lado do celular: procura o PC e manda a imagem; se a ligação cair, procura de novo. */
export class PhoneCamSender {
  private link: Link
  private code: string
  private id = Math.random().toString(36).slice(2, 12)
  private conn: DataConnection | null = null
  private call: MediaConnection | null = null
  private stream: MediaStream
  private onStatus: (s: SenderStatus, why: SenderWhy) => void
  private why: SenderWhy = ''
  private heard = 0
  private since = Date.now()
  private tries = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private beat: ReturnType<typeof setInterval>
  private vis = () => {
    say(this.conn, { t: document.visibilityState === 'visible' ? 'shown' : 'hidden' })
  }

  constructor(code: string, stream: MediaStream, onStatus: PhoneCamSender['onStatus']) {
    this.code = code
    this.stream = stream
    this.onStatus = onStatus
    this.link = new Link(null, (p) => {
      p.on('open', () => this.find())
      p.on('error', (e) => {
        if ((e as { type?: string }).type !== 'peer-unavailable') return
        this.why = 'sem-pc'
        this.lost(this.conn)
      })
    }, () => !!this.conn?.open)
    this.beat = setInterval(() => {
      if (!this.conn?.open) return
      say(this.conn, { t: 'ping' })
      if (Date.now() - this.heard > DEAD_MS) this.lost(this.conn)
    }, BEAT_MS)
    document.addEventListener('visibilitychange', this.vis)
    onStatus('procurando', '')
    void this.link.start()
  }

  private find() {
    const peer = this.link.peer
    if (this.link.closed || this.conn || !peer || peer.destroyed || peer.disconnected) return
    const metadata = { id: this.id }
    const conn = peer.connect(PREFIX + this.code, { reliable: true, metadata })
    this.conn = conn
    // Nem abriu nem deu erro (rede que bloqueia a ligação direta): tenta outra vez.
    const slow = setTimeout(() => {
      if (conn.open) return
      if (conn === this.conn) this.why = 'rede'
      this.lost(conn)
    }, OPEN_MS)
    let opened = false
    conn.on('open', () => {
      clearTimeout(slow)
      opened = true
      if (conn !== this.conn) return
      this.heard = Date.now()
      this.tries = 0
      const call = peer.call(PREFIX + this.code, this.stream, { metadata, sdpTransform: hiBitrateSdp })
      this.call = call
      const pc = call.peerConnection
      const up = () => {
        if (call !== this.call || pc.connectionState !== 'connected') return
        this.why = ''
        this.onStatus('ligado', '')
        void tuneSenders(pc)
        this.vis()
      }
      pc.addEventListener('connectionstatechange', up)
      up()
      // A imagem parou de chegar mesmo com o PC respondendo: liga de novo.
      call.on('close', () => call === this.call && this.lost(conn))
    })
    conn.on('data', (d) => {
      if (conn !== this.conn) return
      this.heard = Date.now()
      if ((d as Wire | null)?.t === 'bye') {
        this.shut()
        this.onStatus('encerrado', '')
      }
    })
    conn.on('close', () => {
      clearTimeout(slow)
      if (!opened && conn === this.conn) this.why = 'rede'
      this.lost(conn)
    })
  }

  private lost(conn: DataConnection | null) {
    if (this.link.closed || conn !== this.conn) return
    // Acabou de cair: começa a contar o tempo de procura agora.
    if (conn?.open || this.call) this.since = Date.now()
    this.conn = null
    const call = this.call
    this.call = null
    call?.close()
    conn?.close()
    if (Date.now() - this.since > GIVE_UP_MS) {
      this.shut()
      return this.onStatus('parado', this.why)
    }
    this.onStatus('procurando', this.why)
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => this.find(), Math.min(1500 * 1.4 ** this.tries++, 8000))
  }

  /** Outra lente ou imagem girada: troca sem refazer a ligação. */
  setStream(stream: MediaStream) {
    this.stream = stream
    const pc = this.call?.peerConnection
    const next = stream.getVideoTracks()[0]
    const sender = pc?.getSenders().find((s) => s.track?.kind === 'video')
    if (pc && sender && next && sender.track !== next) void sender.replaceTrack(next).then(() => tuneSenders(pc))
  }

  private shut() {
    clearInterval(this.beat)
    if (this.timer) clearTimeout(this.timer)
    document.removeEventListener('visibilitychange', this.vis)
    this.link.close()
  }
  close() {
    this.shut()
  }
}

/** Imagem girada (0, 90, 180 ou 270 graus), para o celular preso em cima da mesa em qualquer posição. */
export function turned(stream: MediaStream, deg: number): { stream: MediaStream; stop: () => void } {
  if (!deg) return { stream, stop: () => {} }
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.srcObject = stream
  const cv = document.createElement('canvas')
  // Tamanho provisório: a gravação do canvas precisa de um, e o certo vem no primeiro quadro.
  cv.width = 1280
  cv.height = 720
  const g = cv.getContext('2d', { alpha: false })!
  let on = true
  const side = deg % 180 !== 0
  const paint = () => {
    if (!on) return
    const [w, h] = [v.videoWidth, v.videoHeight]
    if (w) {
      const [W, H] = side ? [h, w] : [w, h]
      if (cv.width !== W || cv.height !== H) {
        cv.width = W
        cv.height = H
      }
      g.setTransform(1, 0, 0, 1, W / 2, H / 2)
      g.rotate((deg * Math.PI) / 180)
      g.drawImage(v, -w / 2, -h / 2)
    }
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(paint)
    else setTimeout(paint, 33)
  }
  const play = () => {
    if (on && v.paused && document.visibilityState === 'visible') void v.play().catch(() => {})
  }
  play()
  document.addEventListener('visibilitychange', play)
  paint()
  const out = cv.captureStream(30)
  return {
    stream: out,
    stop: () => {
      on = false
      document.removeEventListener('visibilitychange', play)
      v.srcObject = null
      out.getTracks().forEach((t) => t.stop())
    },
  }
}
