import { body, fail, json } from '../core/http.ts'
import { cleanCode } from '../core/validate.ts'

type Waiting = { id: string; name: string; mode: string; code: string; ts: number; /** Conta logada, conferida pela rota. */ user: string; matched?: { name: string; ranked: boolean } }
/** Só para a rota (não vai para o navegador): as duas contas de uma partida que vale ranking. */
export type Pair = { users: [string, string]; names: [string, string] }

/** Fila de partidas rápidas (Durable Object único, em memória; quem não renova em 20 s sai da fila). */
export class Matchmaker {
  list = new Map<string, Waiting>()
  async fetch(req: Request): Promise<Response> {
    const now = Date.now()
    for (const [k, w] of this.list) if (now - w.ts > 20_000) this.list.delete(k)
    const url = new URL(req.url)
    if (req.method === 'DELETE') {
      this.list.delete(url.searchParams.get('id') ?? '')
      return json({ ok: true })
    }
    if (req.method === 'GET') return json({ waiting: this.waiting() })
    const b = await body<Waiting>(req)
    const id = String(b.id ?? '').slice(0, 40)
    const name = String(b.name ?? 'Jogador').slice(0, 24)
    const mode = b.mode === 'fisico' ? 'fisico' : 'virtual'
    const code = cleanCode(b.code, 8)
    const user = req.headers.get('x-user') ?? ''
    if (!id || code.length < 4) return fail('Pedido inválido.')
    const me = this.list.get(id)
    // Alguém me escolheu: eu crio a sala com o meu código.
    if (me?.matched) {
      this.list.delete(id)
      return json({ status: 'matched', role: 'host', code: me.code, opp: me.matched.name, ranked: me.matched.ranked })
    }
    // Tem alguém esperando no mesmo modo: entro na sala dele.
    const other = [...this.list.values()].find((w) => w.id !== id && !w.matched && w.mode === mode)
    if (other) {
      // Vale ranking quando os dois têm login (e não são a mesma conta em duas abas).
      const ranked = !!user && !!other.user && user !== other.user
      other.matched = { name, ranked }
      other.ts = now
      this.list.delete(id)
      return json({ status: 'matched', role: 'guest', code: other.code, opp: other.name, ranked, ...(ranked ? { pair: { users: [other.user, user], names: [other.name, name] } satisfies Pair } : {}) })
    }
    this.list.set(id, { id, name, mode, code: me?.code ?? code, ts: now, user })
    return json({ status: 'waiting', waiting: this.waiting() })
  }
  private waiting() {
    return [...this.list.values()].filter((w) => !w.matched).length
  }
}
