import type { DOState, Env } from '../core/env.ts'
import { hashCode } from '../core/crypto.ts'
import { body, fail, json } from '../core/http.ts'
import { cleanCode } from '../core/validate.ts'
import { openDb } from '../db/open.ts'
import { getSuspension } from '../db/suspensions.ts'
import { playerKeys, suspendedText } from '../../shared/reports.ts'

/** Quem entrou na fila. `user` só vem do servidor (sessão conferida); `browser` é o resumo do número do navegador. */
export type Player = { id: string; name: string; user: string | null; browser: string | null }
type Waiting = Player & { mode: string; code: string; ts: number; /** Última vez que conferi se está suspenso. */ checked: number; avoid: string[]; matched?: { name: string; ranked: boolean } }
/** Só para a rota (não vai para o navegador): as duas contas de uma partida que vale ranking. */
export type Pair = { users: [string, string]; names: [string, string] }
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

/** Fila de partidas rápidas (Durable Object único, em memória; quem não renova em 20 s sai da fila). */
export class Matchmaker {
  list = new Map<string, Waiting>()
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
    if (req.method === 'DELETE') {
      this.list.delete(url.searchParams.get('id') ?? '')
      return json({ ok: true })
    }
    if (req.method === 'GET') return json({ waiting: this.waiting() })
    const b = await body<{ id: string; name: string; mode: string; code: string; cid: string; avoid: string[] }>(req)
    const id = String(b.id ?? '').slice(0, 40)
    const name = String(b.name ?? 'Jogador').slice(0, 24)
    const mode = b.mode === 'fisico' ? 'fisico' : 'virtual'
    const code = cleanCode(b.code, 8)
    if (!id || code.length < 4) return fail('Pedido inválido.')
    const browser = b.cid ? (await hashCode(String(b.cid).slice(0, 60))).slice(0, 24) : null
    // O app manda a sessão só de vez em quando; nas outras voltas vale a conta já conferida.
    const user = req.headers.get('x-user') ?? this.list.get(id)?.user ?? null
    const last = this.list.get(id)
    let checked = last?.checked ?? 0
    if (now - checked > CHECK_MS || user !== last?.user) {
      const s = await getSuspension(await openDb(this.env), user, browser)
      if (s) {
        this.list.delete(id)
        return fail(suspendedText(s), 403)
      }
      checked = now
    }
    const me = this.list.get(id)
    // Alguém me escolheu: eu crio a sala com o meu código.
    if (me?.matched) {
      this.list.delete(id)
      return json({ status: 'matched', role: 'host', code: me.code, opp: me.matched.name, ranked: me.matched.ranked })
    }
    const avoid = (Array.isArray(b.avoid) ? b.avoid : []).slice(0, MAX_AVOID).map((k) => String(k).slice(0, 40))
    const mine: Waiting = { id, name, user, browser, mode, code: me?.code ?? code, ts: now, checked, avoid }
    // Tem alguém esperando no mesmo modo, sem bloqueio de nenhum dos lados: entro na sala dele.
    const other = [...this.list.values()].find((w) => w.id !== id && !w.matched && w.mode === mode && !blocked(w, mine) && !blocked(mine, w))
    if (other) {
      // Vale ranking quando os dois têm login (e não são a mesma conta em duas abas).
      const pair: Pair | null = user && other.user && user !== other.user ? { users: [other.user, user], names: [other.name, name] } : null
      other.matched = { name, ranked: !!pair }
      other.ts = now
      this.list.delete(id)
      const player = (w: Waiting): Player => ({ id: w.id, name: w.name, user: w.user, browser: w.browser })
      await this.state.storage.put(`m:${other.code}`, { at: now, players: [player(other), player(mine)] } satisfies Match)
      return json({ status: 'matched', role: 'guest', code: other.code, opp: other.name, ranked: !!pair, ...(pair ? { pair } : {}) })
    }
    this.list.set(id, mine)
    return json({ status: 'waiting', waiting: this.waiting() })
  }
  private waiting() {
    return [...this.list.values()].filter((w) => !w.matched).length
  }
  private async clean(now: number) {
    for (const [k, m] of await this.state.storage.list<Match>({ prefix: 'm:' })) if (now - m.at >= MATCH_MS) await this.state.storage.delete(k)
    return true
  }
}

const blocked = (by: Waiting, who: Waiting) => playerKeys(who).some((k) => by.avoid.includes(k))
