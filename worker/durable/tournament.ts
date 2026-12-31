import { gameTag, toGame } from '../../shared/games.ts'
import type { DOState } from '../core/env.ts'
import { fail, json } from '../core/http.ts'

export const MAX_TOURNEY = 64_000
const TCODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** Código de 5 letras do torneio. Sem "L" no começo: esses são torneios locais (arquivo). */
export function tourneyCode() {
  const b = crypto.getRandomValues(new Uint8Array(5))
  let s = Array.from(b, (x) => TCODE[x % TCODE.length]).join('')
  if (s[0] === 'L') s = 'K' + s.slice(1)
  return s
}

/** Um torneio (um Durable Object por código): guarda { v, data } e só aceita mudança feita sobre a versão atual. O jogo (`data.game`, só quando não é One Piece) é o da criação. */
export class Tournament {
  state: DOState
  constructor(state: DOState) {
    this.state = state
  }
  async fetch(req: Request): Promise<Response> {
    const cur = await this.state.storage.get<{ v: number; data: unknown }>('t')
    if (req.method === 'GET') return cur ? json(cur) : fail('Torneio não encontrado. Confira o código.', 404)
    if (req.method !== 'PUT') return fail('Método inválido.', 405)
    const text = await req.text()
    if (text.length > MAX_TOURNEY) return fail('Torneio grande demais.')
    const b = JSON.parse(text) as { v?: number; data?: unknown }
    const create = new URL(req.url).searchParams.has('create')
    if (create ? !!cur : !cur) return fail(create ? 'Código em uso.' : 'Torneio não encontrado.', create ? 409 : 404)
    if (cur && b.v !== cur.v) return json(cur, 409)
    if (!b.data || typeof b.data !== 'object') return fail('Torneio inválido.')
    const next = { v: (cur?.v ?? 0) + 1, data: { ...b.data, game: undefined, ...gameTag(toGame(((cur?.data ?? b.data) as { game?: unknown }).game)) } }
    await this.state.storage.put('t', next)
    return json(next)
  }
}
