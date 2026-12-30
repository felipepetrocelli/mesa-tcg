import type { DOState, Env } from '../core/env.ts'
import { hashCode } from '../core/crypto.ts'
import { body, fail, json } from '../core/http.ts'
import { cleanCode, modeProblem } from '../core/validate.ts'
import { openDb } from '../db/open.ts'
import { getSuspension } from '../db/suspensions.ts'
import { NO_RANKING, toGame, type GameId } from '../../shared/games.ts'
import { playerKeys, suspendedText } from '../../shared/reports.ts'
import { OpenRooms } from './openRooms.ts'

/** Quem entrou na fila. `user` só vem do servidor (sessão conferida); `browser` é o resumo do número do navegador. */
export type Player = { id: string; name: string; user: string | null; browser: string | null }
/** Jogador com o que ele procura: jogo, modo, código da sala e quem ele não quer encontrar (`avoid`). */
export type Seat = Player & { game: GameId; mode: string; code: string; ts: number; avoid: string[]; /** Última vez que conferi se está suspenso. */ checked: number }
type Waiting = Seat & { matched?: { name: string; ranked: boolean } }
/** Só para a rota (não vai para o navegador): as duas contas de uma partida que vale ranking. */
export type Pair = { users: [string, string]; names: [string, string]; game: GameId }
type Match = { at: number; players: Player[] }

const stub = (env: Env) => env.MATCH.get(env.MATCH.idFromName('fila'))
/** Por quanto tempo dá para denunciar ou bloquear quem apareceu na partida rápida. */
const MATCH_MS = 24 * 3600_000
const MAX_AVOID = 500
/** De quanto em quanto tempo quem está esperando é conferido de novo na lista de suspensos. */
const CHECK_MS = 60_000

/** Pedido do jogador para a fila. A conta vai num cabeçalho que só o servidor escreve. */
export const queueFetch = async (env: Env, req: Request, user: string | null) =>
  stub(env).fetch(new Request(req.url, { method: req.method, body: req.method === 'POST' ? await req.text() : undefined, headers: user ? { 'x-user': user } : {} }))
/** Oponente de quem está pedindo, numa partida rápida recente. `id` é o número secreto que o próprio jogador usou na fila. */
export const matchedOpponent = async (env: Env, code: string, id: string) =>
  (await (await stub(env).fetch(new Request(`https://m/opp?code=${encodeURIComponent(code)}&id=${encodeURIComponent(id)}`))).json()) as Player | null
export const cleanMatches = (env: Env) => stub(env).fetch(new Request('https://m/clean'))

/** Lê e confere o pedido de quem quer jogar. `room` só vem de quem entra numa sala da lista. */
export async function readSeat(req: Request, now: number): Promise<{ seat: Seat; room: string }> {
  const b = await body<{ id: string; name: string; mode: string; code: string; cid: string; avoid: string[]; room: string; game: string }>(req)
  const game = toGame(b.game)
  const seat: Seat = {
    id: String(b.id ?? '').slice(0, 40),
    name: String(b.name ?? '').trim().slice(0, 24) || 'Jogador',
    user: req.headers.get('x-user'),
    browser: b.cid ? (await hashCode(String(b.cid).slice(0, 60))).slice(0, 24) : null,
    game,
    // Os outros jogos são só com cartas físicas.
    mode: b.mode === 'fisico' || game !== 'onepiece' ? 'fisico' : 'virtual',
    code: cleanCode(b.code, 8),
    ts: now,
    checked: 0,
    avoid: (Array.isArray(b.avoid) ? b.avoid : []).slice(0, MAX_AVOID).map((k) => String(k).slice(0, 40)),
  }
  return { seat, room: String(b.room ?? '') }
}

/** Fila de partidas rápidas (Durable Object único, em memória; quem não renova em 20 s sai da fila) e lista de salas abertas. */
export class Matchmaker {
  list = new Map<string, Waiting>()
  open = new OpenRooms((code, now, players) => this.met(code, now, players), (seat, before) => this.barred(seat, before), (mode) => modeProblem(this.env, mode))
  state: DOState
  env: Env
  constructor(state: DOState, env: Env) {
    this.state = state
    this.env = env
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
    if (req.method === 'GET') return json({ waiting: this.waiting(toGame(url.searchParams.get('game'))) })
    const { seat } = await readSeat(req, now)
    const { id, name, game, mode, code } = seat
    const gone = modeProblem(this.env, mode)
    if (gone) return fail(gone)
    if (!id || code.length < 4) return fail('Pedido inválido.')
    const before = this.list.get(id)
    // O app manda a sessão só de vez em quando; nas outras voltas vale a conta já conferida.
    seat.user ??= before?.user ?? null
    const no = await this.barred(seat, before)
    if (no) {
      this.list.delete(id)
      return no
    }
    const me = this.list.get(id)
    // Alguém me escolheu: eu crio a sala com o meu código.
    if (me?.matched) {
      this.list.delete(id)
      return json({ status: 'matched', role: 'host', code: me.code, opp: me.matched.name, ranked: me.matched.ranked })
    }
    const mine: Waiting = { ...seat, code: me?.code ?? code }
    // Tem alguém esperando no mesmo jogo e modo, sem bloqueio de nenhum dos lados: entro na sala dele.
    const other = [...this.list.values()].find((w) => w.id !== id && !w.matched && w.game === game && w.mode === mode && !blocked(w, mine) && !blocked(mine, w))
    if (other) {
      // Vale ranking quando os dois têm login (e não são a mesma conta em duas abas), se o jogo pode ter ranking.
      const pair: Pair | null = mine.user && other.user && mine.user !== other.user && !NO_RANKING.includes(game) ? { users: [other.user, mine.user], names: [other.name, name], game } : null
      other.matched = { name, ranked: !!pair }
      other.ts = now
      this.list.delete(id)
      await this.met(other.code, now, [other, mine])
      return json({ status: 'matched', role: 'guest', code: other.code, opp: other.name, ranked: !!pair, ...(pair ? { pair } : {}) })
    }
    this.list.set(id, mine)
    return json({ status: 'waiting', waiting: this.waiting(game) })
  }
  /** Suspenso? Devolve a recusa. Quem já estava aqui (`before`) só é conferido de novo a cada minuto ou se trocou de conta. */
  private async barred(seat: Seat, before?: Seat): Promise<Response | null> {
    if (before && before.user === seat.user && seat.ts - before.checked <= CHECK_MS) {
      seat.checked = before.checked
      return null
    }
    const s = await getSuspension(await openDb(this.env), seat.user, seat.browser)
    if (s) return fail(suspendedText(s), 403)
    seat.checked = seat.ts
    return null
  }
  private async met(code: string, now: number, players: Player[]) {
    await this.state.storage.put(`m:${code}`, { at: now, players: players.map(({ id, name, user, browser }) => ({ id, name, user, browser })) } satisfies Match)
  }
  private waiting(game: GameId) {
    return [...this.list.values()].filter((w) => !w.matched && w.game === game).length
  }
  private async clean(now: number) {
    for (const [k, m] of await this.state.storage.list<Match>({ prefix: 'm:' })) if (now - m.at >= MATCH_MS) await this.state.storage.delete(k)
    return true
  }
}

/** `by` bloqueou `who`? */
export const blocked = (by: Seat, who: Player) => playerKeys(who).some((k) => by.avoid.includes(k))
