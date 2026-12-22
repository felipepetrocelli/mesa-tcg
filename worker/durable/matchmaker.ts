import type { DOState, Env } from '../core/env.ts'
import { hashCode } from '../core/crypto.ts'
import { body, fail, json } from '../core/http.ts'
import { cleanCode } from '../core/validate.ts'
import { playerKeys } from '../../shared/reports.ts'
import { OpenRooms } from './openRooms.ts'

/** Quem entrou na fila. `user` só vem do servidor (sessão conferida); `browser` é o resumo do número do navegador. */
export type Player = { id: string; name: string; user: string | null; browser: string | null }
/** Jogador com o que ele procura: modo, código da sala e quem ele não quer encontrar (`avoid`). */
export type Seat = Player & { mode: string; code: string; ts: number; avoid: string[] }
type Waiting = Seat & { matched?: { name: string; ranked: boolean } }
/** Só para a rota (não vai para o navegador): as duas contas de uma partida que vale ranking. */
export type Pair = { users: [string, string]; names: [string, string] }
type Match = { at: number; players: Player[] }

const stub = (env: Env) => env.MATCH.get(env.MATCH.idFromName('fila'))
/** Por quanto tempo dá para denunciar ou bloquear quem apareceu na partida rápida. */
const MATCH_MS = 24 * 3600_000
const MAX_AVOID = 500

/** Pedido do jogador para a fila. A conta vai num cabeçalho que só o servidor escreve. */
export const queueFetch = async (env: Env, req: Request, user: string | null) =>
  stub(env).fetch(new Request(req.url, { method: req.method, body: req.method === 'POST' ? await req.text() : undefined, headers: user ? { 'x-user': user } : {} }))
/** Oponente de quem está pedindo, numa partida rápida recente. `id` é o número secreto que o próprio jogador usou na fila. */
export const matchedOpponent = async (env: Env, code: string, id: string) =>
  (await (await stub(env).fetch(new Request(`https://m/opp?code=${encodeURIComponent(code)}&id=${encodeURIComponent(id)}`))).json()) as Player | null
export const cleanMatches = (env: Env) => stub(env).fetch(new Request('https://m/clean'))

/** Lê e confere o pedido de quem quer jogar. `room` só vem de quem entra numa sala da lista. */
export async function readSeat(req: Request, now: number): Promise<{ seat: Seat; room: string }> {
  const b = await body<{ id: string; name: string; mode: string; code: string; cid: string; avoid: string[]; room: string }>(req)
  const seat: Seat = {
    id: String(b.id ?? '').slice(0, 40),
    name: String(b.name ?? '').trim().slice(0, 24) || 'Jogador',
    user: req.headers.get('x-user'),
    browser: b.cid ? (await hashCode(String(b.cid).slice(0, 60))).slice(0, 24) : null,
    mode: b.mode === 'fisico' ? 'fisico' : 'virtual',
    code: cleanCode(b.code, 8),
    ts: now,
    avoid: (Array.isArray(b.avoid) ? b.avoid : []).slice(0, MAX_AVOID).map((k) => String(k).slice(0, 40)),
  }
  return { seat, room: String(b.room ?? '') }
}

/** Fila de partidas rápidas (Durable Object único, em memória; quem não renova em 20 s sai da fila) e lista de salas abertas. */
export class Matchmaker {
  list = new Map<string, Waiting>()
  open = new OpenRooms((code, now, players) => this.met(code, now, players))
  state: DOState
  constructor(state: DOState) {
    this.state = state
  }
  async fetch(req: Request): Promise<Response> {
    const now = Date.now()
    for (const [k, w] of this.list) if (now - w.ts > 20_000) this.list.delete(k)
    const url = new URL(req.url)
    if (url.pathname === '/clean') return json({ ok: await this.clean(now) })
    if (url.pathname === '/opp') {
      const m = await this.state.storage.get<Match>(`m:${url.searchParams.get('code')}`)
      const id = url.searchParams.get('id')
      const ok = m && now - m.at < MATCH_MS && m.players.some((p) => p.id === id)
      return json((ok && m.players.find((p) => p.id !== id)) || null)
    }
    if (url.pathname.startsWith('/api/rooms')) return this.open.fetch(req, url.pathname, now)
    if (req.method === 'DELETE') {
      this.list.delete(url.searchParams.get('id') ?? '')
      return json({ ok: true })
    }
    if (req.method === 'GET') return json({ waiting: this.waiting() })
    const { seat } = await readSeat(req, now)
    const { id, name, mode, code } = seat
    if (!id || code.length < 4) return fail('Pedido inválido.')
    const me = this.list.get(id)
    // Alguém me escolheu: eu crio a sala com o meu código.
    if (me?.matched) {
      this.list.delete(id)
      return json({ status: 'matched', role: 'host', code: me.code, opp: me.matched.name, ranked: me.matched.ranked })
    }
    // O app manda a sessão só de vez em quando; nas outras voltas vale a conta já conferida.
    const user = seat.user ?? me?.user ?? null
    const mine: Waiting = { ...seat, user, code: me?.code ?? code }
    // Tem alguém esperando no mesmo modo, sem bloqueio de nenhum dos lados: entro na sala dele.
    const other = [...this.list.values()].find((w) => w.id !== id && !w.matched && w.mode === mode && !blocked(w, mine) && !blocked(mine, w))
    if (other) {
      // Vale ranking quando os dois têm login (e não são a mesma conta em duas abas).
      const pair: Pair | null = user && other.user && user !== other.user ? { users: [other.user, user], names: [other.name, name] } : null
      other.matched = { name, ranked: !!pair }
      other.ts = now
      this.list.delete(id)
      await this.met(other.code, now, [other, mine])
      return json({ status: 'matched', role: 'guest', code: other.code, opp: other.name, ranked: !!pair, ...(pair ? { pair } : {}) })
    }
    this.list.set(id, mine)
    return json({ status: 'waiting', waiting: this.waiting() })
  }
  private async met(code: string, now: number, players: Player[]) {
    await this.state.storage.put(`m:${code}`, { at: now, players: players.map(({ id, name, user, browser }) => ({ id, name, user, browser })) } satisfies Match)
  }
  private waiting() {
    return [...this.list.values()].filter((w) => !w.matched).length
  }
  private async clean(now: number) {
    for (const [k, m] of await this.state.storage.list<Match>({ prefix: 'm:' })) if (now - m.at >= MATCH_MS) await this.state.storage.delete(k)
    return true
  }
}

/** `by` bloqueou `who`? */
export const blocked = (by: Seat, who: Player) => playerKeys(who).some((k) => by.avoid.includes(k))
