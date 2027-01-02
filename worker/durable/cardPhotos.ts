import type { DOState } from '../core/env.ts'
import { cors, fail } from '../core/http.ts'

const SOURCE = 'https://images.ygoprodeck.com/images/cards/'
/** Tamanho exato da imagem que a fonte manda quando a carta ainda não tem foto (o verso). */
const NO_PHOTO = 328_690
/** Limite de um valor guardado no objeto (2 MB), com folga. */
const MAX = 1_900_000
/** Sem foto na fonte: só pergunta de novo depois disto. */
const RETRY = 86_400_000
/** Pedidos à fonte ao mesmo tempo. */
const AT_ONCE = 4
/**
 * Ritmo, em ms. A fonte avisa que bloqueia quem baixa muitas por segundo; em 02/01/2027, sem intervalo, os pedidos passaram a falhar depois de umas 160 seguidas.
 * `gap`: intervalo entre dois pedidos. `pause`: espera depois de uma recusa, que dobra a cada recusa seguida até `most`.
 * `patience`: se a pausa vai passar disto, a resposta sai na hora, sem foto.
 */
export const PACE = { gap: 120, pause: 3000, most: 60_000, patience: 15_000 }
const wait = (ms: number) => new Promise<void>((go) => setTimeout(go, ms))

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
  /** Recusas seguidas. */
  fails = 0
  nextAt = 0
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
    const none = async () => {
      await this.state.storage.put(`x:${code}`, Date.now() + RETRY)
      return null
    }
    const r = await this.ask(code)
    if (!r) return none()
    const { type, data } = r
    if (!type.startsWith('image/') || data.byteLength === NO_PHOTO || data.byteLength > MAX) return none()
    const photo = { type, data }
    await this.state.storage.put(`p:${code}`, photo)
    return photo
  }

  /** Pede a foto à fonte, no ritmo dela. null = ela não tem essa foto. */
  async ask(code: string): Promise<Photo | null> {
    for (;;) {
      const rest = this.pausedUntil - Date.now()
      if (rest > PACE.patience) throw new Error('em pausa')
      const at = (this.nextAt = Math.max(this.nextAt + PACE.gap, this.pausedUntil, Date.now()))
      await wait(at - Date.now())
      // Outro pedido foi recusado enquanto este esperava a vez.
      if (this.pausedUntil > Date.now()) continue
      try {
        const r = await fetch(`${SOURCE}${code}.jpg`)
        if (r.status !== 404 && !r.ok) throw new Error(`HTTP ${r.status}`)
        const photo = r.ok ? { type: r.headers.get('content-type') ?? '', data: await r.arrayBuffer() } : null
        this.fails = 0
        return photo
      } catch (e) {
        console.warn('fonte das fotos', code, (e as Error).message)
        // Os pedidos que já estavam no ar caem juntos: contam como uma recusa só.
        if (this.pausedUntil <= Date.now()) this.pausedUntil = Date.now() + Math.min(PACE.most, PACE.pause * 2 ** this.fails++)
      }
    }
  }
}
