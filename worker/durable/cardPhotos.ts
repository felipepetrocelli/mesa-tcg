import type { DOState } from '../core/env.ts'
import { cors, fail } from '../core/http.ts'

/** Limite de um valor guardado no objeto (2 MB), com folga. */
export const MAX_PHOTO = 1_900_000
/** Sem foto na fonte: só pergunta de novo depois disto. */
const RETRY = 86_400_000
/**
 * Ritmo, em ms. A fonte avisa que bloqueia quem baixa muitas fotos por segundo.
 * `gap`: intervalo entre dois pedidos. `pause`: espera depois de uma falha, que dobra a cada falha seguida até `most`.
 * `patience`: espera maior que esta, a resposta sai na hora, sem foto. `lease`: prazo de quem ficou de baixar.
 */
export const PACE = { gap: 120, pause: 3000, most: 60_000, patience: 25_000, lease: 15_000 }
const wait = (ms: number) => new Promise<void>((go) => setTimeout(go, ms))

type Photo = { type: string; data: ArrayBuffer }

/**
 * Cópia das fotos de Yu-Gi-Oh! (Durable Object único). O YGOPRODeck pede para baixar cada foto uma vez só, guardar e não usar o link
 * dele no site: a primeira pessoa que vê a carta faz a foto ser baixada e, daí em diante, ela sai daqui.
 *
 * Quem baixa é o Worker (routes/yugioh.ts), não este objeto: no plano gratuito cada execução só pode fazer 50 pedidos para fora, e aqui
 * uma tela cheia de cartas conta como uma execução só. O objeto guarda as fotos e dá a vez:
 * - GET: a foto, 404 (não existe), 503 (em pausa) ou 202 = "é a sua vez, baixe";
 * - PUT: a foto baixada; DELETE: a fonte não tem a foto; POST: a fonte falhou.
 * Chaves: `p:<código>` foto; `x:<código>` hora em que dá para perguntar de novo por uma que não existe.
 */
export class CardPhotos {
  state: DOState
  /** Fotos que alguém já está baixando: os outros pedidos da mesma foto esperam. */
  busy = new Map<string, { done: Promise<void>; end: () => void }>()
  nextAt = 0
  pausedUntil = 0
  /** Falhas seguidas. */
  fails = 0
  constructor(state: DOState) {
    this.state = state
  }

  async fetch(req: Request): Promise<Response> {
    const code = new URL(req.url).pathname.slice(1)
    if (req.method === 'GET') return this.get(code)
    if (req.method === 'PUT') {
      await this.state.storage.put(`p:${code}`, { type: req.headers.get('content-type') ?? 'image/jpeg', data: await req.arrayBuffer() } satisfies Photo)
      this.fails = 0
    } else if (req.method === 'DELETE') {
      await this.state.storage.put(`x:${code}`, Date.now() + RETRY)
      this.fails = 0
    }
    // Os pedidos que já estavam no ar caem juntos: contam como uma falha só.
    else if (this.pausedUntil <= Date.now()) this.pausedUntil = Date.now() + Math.min(PACE.most, PACE.pause * 2 ** this.fails++)
    this.busy.get(code)?.end()
    return new Response(null, { status: 204 })
  }

  async get(code: string): Promise<Response> {
    const until = Date.now() + PACE.patience
    for (;;) {
      const photo = await this.state.storage.get<Photo>(`p:${code}`)
      if (photo) return new Response(photo.data, { headers: { 'content-type': photo.type, 'cache-control': 'public, max-age=2592000, immutable', ...cors } })
      if (((await this.state.storage.get<number>(`x:${code}`)) ?? 0) > Date.now()) return fail('Foto não encontrada.', 404)
      const other = this.busy.get(code)
      if (!other) break
      await other.done
      if (Date.now() > until) return fail('Foto fora do ar.', 503)
    }
    let end = () => {}
    const done = new Promise<void>((go) => (end = go))
    const mine = { done, end: () => (this.busy.delete(code), end()) }
    this.busy.set(code, mine)
    for (;;) {
      const at = Math.max(this.nextAt + PACE.gap, this.pausedUntil, Date.now())
      if (at > until) {
        mine.end()
        return fail('Foto fora do ar. Tente de novo em alguns minutos.', 503)
      }
      this.nextAt = at
      await wait(at - Date.now())
      // A fonte falhou com outro pedido enquanto este esperava a vez?
      if (this.pausedUntil <= Date.now()) break
    }
    // Quem ficou de baixar pode sumir no meio: depois do prazo, a vez passa.
    setTimeout(() => this.busy.get(code) === mine && mine.end(), PACE.lease)
    return new Response(null, { status: 202 })
  }
}
