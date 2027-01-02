import type { DOState } from '../core/env.ts'
import { cors, fail } from '../core/http.ts'

const SOURCE = 'https://images.ygoprodeck.com/images/cards/'
/** Tamanho exato da imagem que a fonte manda quando a carta ainda não tem foto (o verso). */
const NO_PHOTO = 328_690
/** Limite de um valor guardado no objeto (2 MB), com folga. */
const MAX = 1_900_000
/** Sem foto na fonte: só pergunta de novo depois disto. */
const RETRY = 86_400_000
/** Fonte com problema: para de pedir por este tempo. */
const PAUSE = 60_000
/** Pedidos à fonte ao mesmo tempo: ela bloqueia quem baixa muitas por segundo. */
const AT_ONCE = 4

type Photo = { type: string; data: ArrayBuffer }

/**
 * Cópia das fotos de Yu-Gi-Oh! (Durable Object único). O YGOPRODeck pede para baixar cada foto uma vez só, guardar e não usar o link
 * dele no site: a primeira pessoa que vê a carta faz a foto ser baixada e, daí em diante, ela sai daqui.
 * Chaves: `p:<código>` foto; `x:<código>` hora em que dá para perguntar de novo por uma que não existe.
 */
export class CardPhotos {
  state: DOState
  /** Downloads em andamento: dois pedidos da mesma foto viram um. */
  busy = new Map<string, Promise<Photo | null>>()
  running = 0
  waiting: (() => void)[] = []
  pausedUntil = 0
  constructor(state: DOState) {
    this.state = state
  }

  async fetch(req: Request): Promise<Response> {
    const code = new URL(req.url).pathname.slice(1)
    try {
      let p = this.busy.get(code)
      if (!p) {
        p = this.load(code).finally(() => this.busy.delete(code))
        this.busy.set(code, p)
      }
      const photo = await p
      if (!photo) return fail('Foto não encontrada.', 404)
      return new Response(photo.data, { headers: { 'content-type': photo.type, 'cache-control': 'public, max-age=2592000, immutable', ...cors } })
    } catch (e) {
      console.warn('foto', code, (e as Error).message)
      return fail('Foto fora do ar. Tente de novo em alguns minutos.', 502)
    }
  }

  async load(code: string): Promise<Photo | null> {
    const saved = await this.state.storage.get<Photo>(`p:${code}`)
    if (saved) return saved
    if (((await this.state.storage.get<number>(`x:${code}`)) ?? 0) > Date.now()) return null
    // A vaga passa direto de quem termina para o próximo da fila.
    if (this.running >= AT_ONCE) await new Promise<void>((go) => this.waiting.push(go))
    else this.running++
    try {
      return await this.download(code)
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.running--
    }
  }

  async download(code: string): Promise<Photo | null> {
    if (Date.now() < this.pausedUntil) throw new Error('em pausa')
    const none = async () => {
      await this.state.storage.put(`x:${code}`, Date.now() + RETRY)
      return null
    }
    let data: ArrayBuffer
    let type: string
    try {
      const r = await fetch(`${SOURCE}${code}.jpg`)
      if (r.status === 404) return await none()
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      type = r.headers.get('content-type') ?? ''
      data = await r.arrayBuffer()
    } catch (e) {
      this.pausedUntil = Date.now() + PAUSE
      throw e
    }
    if (!type.startsWith('image/') || data.byteLength === NO_PHOTO || data.byteLength > MAX) return none()
    const photo = { type, data }
    await this.state.storage.put(`p:${code}`, photo)
    return photo
  }
}
