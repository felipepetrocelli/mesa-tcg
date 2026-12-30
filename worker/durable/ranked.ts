import { gameTag, toGame, type GameId } from '../../shared/games.ts'
import type { DOState, Env } from '../core/env.ts'
import { body, fail, json } from '../core/http.ts'
import { openDb, type Db } from '../db/open.ts'
import { getProfile, recordMatch, type MatchRow } from '../db/profiles.ts'
import { userExists } from '../db/users.ts'

/** O que cada jogador disse do fim da partida ('no' = respondeu que não perdeu). */
type Report = MatchRow | 'no'
/** open = falta resultado; counted = valeu pontos; void = os dois não concordaram ou ninguém confirmou a tempo. */
export type RankedState = 'open' | 'counted' | 'void'
type Match = {
  id: string
  code: string
  /** As duas contas que a fila juntou. */
  users: [string, string]
  /** Nome que cada um usou na mesa, na mesma ordem. */
  names: [string, string]
  /** Só quando não é One Piece. */
  game?: GameId
  at: number
  /** Quando olhar de novo: prazo de confirmação, nova tentativa de gravar ou hora de apagar. */
  due: number
  state: RankedState
  reports: Record<string, Report>
  /** O que falta gravar no perfil de cada conta (a tentativa que falhou no meio não grava duas vezes). */
  todo?: { user: string; row: MatchRow; tried?: boolean }[]
}
/** Partida que espera a resposta de quem perdeu. */
export type RankedAsk = { id: string; opp: string; at: number; game?: GameId }
export type RankedMine = { id: string; opp: string; at: number; state: RankedState; game?: GameId }

const HOUR = 3600_000
/** Ninguém mandou resultado: a partida foi abandonada. */
const NO_RESULT = 24 * HOUR
/** Só quem venceu mandou: prazo para o outro confirmar. */
export const CONFIRM = 7 * 24 * HOUR
/** Só quem perdeu mandou: espera um pouco o resultado do outro, que traz o nome do deck dele. */
const GRACE = 15_000
/** Depois de resolvida, fica guardada para reconhecer um resultado que chegou atrasado. */
const KEEP = 24 * HOUR
const RETRY = 60_000

const other = (m: Match, user: string) => m.users[m.users[0] === user ? 1 : 0]
const nameOf = (m: Match, user: string) => m.names[m.users.indexOf(user)]
/** A mesma partida vista pelo outro lado. */
const mirror = (m: Match, from: string, r: MatchRow): MatchRow => ({ ...r, won: !r.won, opp: nameOf(m, from), leader: r.oppLeader, oppLeader: r.leader, deck: '' })

/**
 * Partidas rápidas que valem ranking (Durable Object único). Quem cria a partida é o servidor, quando a fila junta
 * duas contas, e os pontos só entram quando os dois lados batem:
 *   - quem perdeu admite → vale (ninguém ganha nada mentindo que perdeu);
 *   - só quem venceu manda → espera quem perdeu confirmar por 7 dias; sem resposta, não vale ponto para ninguém;
 *   - os dois dizem que venceram → não vale ponto.
 * O que não vale ponto entra só no histórico de quem mandou.
 */
export class Ranked {
  state: DOState
  env: Env
  /** Um pedido por vez: dois resultados juntos não podem gravar a mesma partida duas vezes. */
  private last: Promise<unknown> = Promise.resolve()
  constructor(state: DOState, env: Env) {
    this.state = state
    this.env = env
  }
  private queue<T>(job: () => Promise<T>): Promise<T> {
    const p = this.last.then(job, job)
    this.last = p.catch(() => {})
    return p
  }
  fetch(req: Request): Promise<Response> {
    return this.queue(() => this.handle(req))
  }
  alarm(): Promise<void> {
    return this.queue(() => this.sweep(Date.now()))
  }

  private async handle(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname
    const b = await body<{ user: string; id: string; code: string; users: [string, string]; names: [string, string]; game: GameId; row: MatchRow; lost: boolean }>(req)
    const now = Date.now()
    if (path === '/open') {
      const m: Match = { id: crypto.randomUUID(), code: b.code!, users: b.users!, names: b.names!, ...gameTag(toGame(b.game)), at: now, due: now + NO_RESULT, state: 'open', reports: {} }
      await this.save(m)
      return json({ id: m.id })
    }
    const mine = (await this.all()).filter((m) => m.users.includes(b.user!)).sort((x, y) => y.at - x.at)
    if (path === '/report') {
      // Cada conta manda um resultado por partida: revanche na mesma sala não vale ranking.
      const m = mine.find((x) => x.code === b.code && !x.reports[b.user!])
      if (!m) return json({ state: null })
      const late = m.state !== 'open'
      // O jogo é o da fila, não o que o navegador diz.
      m.reports[b.user!] = { ...b.row!, game: m.game }
      if (late) await this.save(m)
      else await this.judge(m, now)
      return json({ state: m.state, id: m.id })
    }
    if (path === '/confirm') {
      const m = mine.find((x) => x.id === b.id)
      const theirs = m && m.reports[other(m, b.user!)]
      if (!m || m.state !== 'open' || m.reports[b.user!] || !theirs || theirs === 'no' || !theirs.won) return fail('Essa partida já foi resolvida.', 404)
      const winner = other(m, b.user!)
      const row = mirror(m, winner, theirs)
      m.reports[b.user!] = b.lost ? row : 'no'
      await this.judge(m, now)
      return json({ winner, row })
    }
    if (path === '/list') {
      const waitsMe = (m: Match) => m.state === 'open' && !m.reports[b.user!] && !!m.reports[other(m, b.user!)]
      return json({
        ask: mine.filter(waitsMe).map((m): RankedAsk => ({ id: m.id, opp: nameOf(m, other(m, b.user!)), at: (m.reports[other(m, b.user!)] as MatchRow).at, game: m.game })),
        mine: mine.filter((m) => m.reports[b.user!]).map((m): RankedMine => ({ id: m.id, opp: nameOf(m, other(m, b.user!)), at: m.at, state: m.state, game: m.game })),
      })
    }
    if (path === '/forget') {
      for (const m of mine) await this.state.storage.delete(`m:${m.id}`)
      return json({ ok: true })
    }
    return fail('Não encontrado.', 404)
  }

  /** Decide a partida com o que já chegou. */
  private async judge(m: Match, now: number) {
    const [a, b] = m.users
    const ra = m.reports[a], rb = m.reports[b]
    if (!ra || !rb) {
      const got = ra ?? rb
      if (!got) return
      m.due = now + (got !== 'no' && got.won ? CONFIRM : GRACE)
      return this.save(m)
    }
    if (ra !== 'no' && rb !== 'no' && ra.won !== rb.won) await this.settle(m, now, { [a]: ra, [b]: rb })
    else await this.settle(m, now, null)
  }
  /** `ranked` = as duas linhas que valem ponto; null = cada resultado entra só no histórico de quem mandou. */
  private async settle(m: Match, now: number, ranked: Record<string, MatchRow> | null) {
    m.state = ranked ? 'counted' : 'void'
    m.todo = m.users.flatMap((user) => {
      const r = ranked?.[user] ?? m.reports[user]
      return r && r !== 'no' ? [{ user, row: { ...r, quick: !!ranked } }] : []
    })
    m.due = now + RETRY
    // Guarda a decisão antes de gravar: se o banco falhar, o alarme tenta de novo.
    await this.save(m)
    await this.write(m, now)
  }
  private async write(m: Match, now: number) {
    const db: Db = await openDb(this.env)
    while (m.todo?.length) {
      const t = m.todo[0]
      // Na segunda tentativa, confere se a primeira chegou a gravar (o banco pode ter respondido tarde).
      const saved = t.tried && (await getProfile(db, t.user))?.recent.some((r) => r.at === t.row.at)
      if (!saved && (await userExists(db, t.user))) {
        t.tried = true
        await this.save(m)
        await recordMatch(db, t.user, t.row)
      }
      m.todo.shift()
      await this.save(m)
    }
    m.due = now + KEEP
    await this.save(m)
  }

  /** Alarme: resolve o que passou do prazo e apaga o que já não serve. */
  private async sweep(now: number) {
    for (const m of await this.all()) {
      if (m.due > now) continue
      try {
        if (m.state !== 'open') {
          if (m.todo?.length) await this.write(m, now)
          else await this.state.storage.delete(`m:${m.id}`)
          continue
        }
        const user = m.users.find((u) => m.reports[u])
        const r = user && m.reports[user]
        if (!user || !r) await this.state.storage.delete(`m:${m.id}`)
        else if (r !== 'no' && !r.won) await this.settle(m, now, { [user]: r, [other(m, user)]: mirror(m, user, r) })
        else await this.settle(m, now, null)
      } catch (e) {
        console.error(`Ranking: partida ${m.id}: ${(e as Error).message}`)
        m.due = now + RETRY
        await this.save(m)
      }
    }
    const next = Math.min(...(await this.all()).map((m) => m.due))
    if (Number.isFinite(next)) await this.state.storage.setAlarm(next)
  }
  private async all() {
    return [...(await this.state.storage.list<Match>({ prefix: 'm:' })).values()]
  }
  private async save(m: Match) {
    await this.state.storage.put(`m:${m.id}`, m)
    const cur = await this.state.storage.getAlarm()
    if (cur === null || cur > m.due) await this.state.storage.setAlarm(m.due)
  }
}

async function ask<T>(env: Env, path: string, data: unknown): Promise<T> {
  const r = await env.RANKED.get(env.RANKED.idFromName('ranking')).fetch(new Request(`https://r${path}`, { method: 'POST', body: JSON.stringify(data) }))
  if (!r.ok) throw new RankedError(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Não consegui falar com o ranking.', r.status)
  return (await r.json()) as T
}
export class RankedError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}
/** A fila juntou duas contas: a próxima partida delas nessa sala vale ranking. */
export const openRanked = (env: Env, code: string, users: [string, string], names: [string, string], game: GameId) => ask<{ id: string }>(env, '/open', { code, users, names, game })
/** Resultado de um dos lados. `state` nulo = essa sala não tem partida de ranking para a conta. */
export const reportRanked = (env: Env, user: string, code: string, row: MatchRow) => ask<{ state: RankedState | null; id?: string }>(env, '/report', { user, code, row })
/** Resposta de quem não mandou o resultado. Devolve quem venceu e a partida do ponto de vista de quem respondeu. */
export const confirmRanked = (env: Env, user: string, id: string, lost: boolean) => ask<{ winner: string; row: MatchRow }>(env, '/confirm', { user, id, lost })
export const listRanked = (env: Env, user: string) => ask<{ ask: RankedAsk[]; mine: RankedMine[] }>(env, '/list', { user })
/** Conta apagada: some das partidas que esperam confirmação. */
export const forgetRanked = (env: Env, user: string) => ask<{ ok: true }>(env, '/forget', { user })
