import { DAILY_EVENTS, dailyNumber, type DailyEvent, type DailyPlay } from '../../shared/daily.ts'
import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { dailyEvent, dailyRank, syncDaily } from '../db/daily.ts'
import { sessionUser } from '../db/users.ts'

const MAX_TRIES = 999
const tries = (x: unknown) => Math.max(0, Math.min(MAX_TRIES, Math.floor(Number(x)) || 0))
const puzzle = (x: unknown, today: number) => (Number.isInteger(x) && (x as number) >= 1 && (x as number) <= today ? (x as number) : null)

export const publicRoutes: Route<Ctx>[] = [
  {
    // ?n= número do desafio (sem ele, o de hoje); ?friends=1 só amigos (pede login).
    method: 'GET',
    path: '/api/daily/rank',
    handler: async ({ req, env }) => {
      const today = dailyNumber(Date.now())
      const n = puzzle(Number(query(req, 'n') ?? today), today)
      if (!n) return fail('Desafio inválido.')
      const [user, friends] = [await sessionUser(env, req), query(req, 'friends') === '1']
      if (friends && !user) return fail('Sessão expirada. Entre de novo.', 401)
      return json(await dailyRank(env.DB, n, user, friends))
    },
  },
]

/**
 * Progresso do desafio do dia na conta. O jogo acontece no navegador; o servidor conta as tentativas:
 * cada uma é avisada quando começa, a conta nunca diminui e a primeira vitória é definitiva.
 */
export const authRoutes: Route<AuthCtx>[] = [
  {
    method: 'POST',
    path: '/api/daily',
    handler: async ({ req, env, user }) => {
      const b = await body<{ n: number; play: Partial<DailyPlay>; days: unknown[] }>(req)
      const today = dailyNumber(Date.now())
      const n = puzzle(b.n, today)
      if (!n) return fail('Desafio inválido.')
      const days = [...new Set(Array.isArray(b.days) ? b.days.filter((d): d is number => puzzle(d, today) !== null) : [])]
      const p = b.play
      const play = p && typeof p === 'object' && (tries(p.tries) || p.hint || p.seen) ? { tries: tries(p.tries), hint: p.hint === true, seen: p.seen === true } : null
      return json(await syncDaily(env.DB, user, n, play, days))
    },
  },
  {
    method: 'POST',
    path: '/api/daily/event',
    handler: async ({ req, env, user }) => {
      const b = await body<{ n: number; kind: DailyEvent; tries: number }>(req)
      const today = dailyNumber(Date.now())
      // O de ontem ainda vale para quem virou a meia-noite jogando, mas não para começar outra tentativa.
      if (!puzzle(b.n, today) || b.n! < today - (b.kind === 'start' ? 0 : 1)) return fail('Esse desafio já terminou.', 409)
      if (!DAILY_EVENTS.includes(b.kind!)) return fail('Formato inválido.')
      return json(await dailyEvent(env.DB, user, b.n!, b.kind!, tries(b.tries)))
    },
  },
]
