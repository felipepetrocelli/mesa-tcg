import Peer, { type DataConnection, type MediaConnection } from 'peerjs'
import type { Msg } from './types'

const PREFIX = 'mesatcg-'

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

export type RoomStatus = 'conectando' | 'aguardando' | 'conectado' | 'desconectado' | 'erro'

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

  constructor(opts: { isHost: boolean; code: string; localStream: MediaStream; events: RoomEvents }) {
    this.isHost = opts.isHost
    this.code = normalizeCode(opts.code)
    this.localStream = opts.localStream
    this.ev = opts.events
  }

  start() {
    this.ev.onStatus('conectando')
    const peer = this.isHost ? new Peer(PREFIX + this.code, peerOptions()) : new Peer(peerOptions())
    this.peer = peer

    peer.on('open', () => {
      if (this.isHost) {
        this.ev.onStatus('aguardando')
      } else {
        const target = PREFIX + this.code
        this.attachData(peer.connect(target, { reliable: true }))
        this.attachCall(peer.call(target, this.localStream))
      }
    })

    peer.on('connection', (conn) => {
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
      if (this.call && this.call.open) {
        call.close()
        return
      }
      call.answer(this.localStream)
      this.attachCall(call)
    })

    peer.on('disconnected', () => {
      if (!this.closed) peer.reconnect()
    })

    peer.on('error', (err) => {
      const type = (err as { type?: string }).type
      if (type === 'unavailable-id') {
        this.ev.onStatus('erro', 'Esse código de sala já está em uso. Crie outra sala.')
      } else if (type === 'peer-unavailable') {
        this.ev.onStatus('erro', 'Sala não encontrada. Confira o código ou peça um link novo.')
      } else if (type === 'browser-incompatible') {
        this.ev.onStatus('erro', 'Este navegador não suporta WebRTC.')
      } else if (type === 'network' || type === 'server-error' || type === 'socket-error') {
        this.ev.onStatus('erro', 'Falha de rede ao falar com o servidor de salas.')
      } else {
        this.ev.onStatus('erro', String(err))
      }
    })
  }

  private attachData(conn: DataConnection) {
    this.data = conn
    conn.on('open', () => this.ev.onStatus('conectado'))
    conn.on('data', (d) => this.ev.onMessage(d as Msg))
    conn.on('close', () => {
      if (this.data === conn) {
        this.data = null
        if (!this.closed) this.ev.onStatus(this.isHost ? 'aguardando' : 'desconectado')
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
      params.encodings[0].maxBitrate = 4_000_000
      try {
        await sender.setParameters(params)
      } catch {
        /* navegador sem suporte: segue com o padrão */
      }
    }
  }

  send(m: Msg) {
    if (this.data?.open) this.data.send(m)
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
    this.call?.close()
    this.data?.close()
    this.peer?.destroy()
  }
}
