import { applyMatches, type GoalMatch } from '../../shared/goals.ts'
import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { CARD_RE } from '../core/validate.ts'
import { getGoals, saveGoals } from '../db/goals.ts'

const MAX_MATCHES = 500
const LEVELS = ['easy', 'normal', 'hard']

/** Limpa uma partida vinda do app; null se não der para usar. */
function cleanMatch(x: unknown, now: number): GoalMatch | null {
  const m = (x ?? {}) as Partial<GoalMatch>
  const at = Number(m.at)
  if (typeof m.id !== 'string' || !/^[\w-]{3,40}$/.test(m.id) || !(at > 0) || (m.kind !== 'online' && m.kind !== 'robo')) return null
  return {
    id: m.id,
    at: Math.min(at, now), // relógio do aparelho adiantado não abre a semana que vem
    kind: m.kind,
    won: m.won === true,
    leader: typeof m.leader === 'string' && CARD_RE.test(m.leader) ? m.leader : '',
    turns: Math.max(0, Math.min(99, Math.floor(Number(m.turns)) || 0)),
    ...(m.kind === 'robo' && LEVELS.includes(m.level ?? '') ? { level: m.level } : {}),
  }
}

/** Conquistas e missões semanais da conta. */
export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/goals', handler: async ({ env, user }) => json({ state: await getGoals(env.DB, user) }) },
  {
    // Partidas terminadas (uma, ou as que ficaram guardadas no navegador antes do login).
    method: 'POST',
    path: '/api/goals',
    handler: async ({ req, env, user }) => {
      const { matches } = await body<{ matches: unknown[] }>(req)
      if (!Array.isArray(matches)) return fail('Partidas inválidas.')
      if (matches.length > MAX_MATCHES) return fail('Partidas demais de uma vez.')
      const now = Date.now()
      const list = matches.map((m) => cleanMatch(m, now)).filter((m): m is GoalMatch => !!m)
      const before = await getGoals(env.DB, user)
      const r = applyMatches(before, list)
      if (list.some((m) => !before.seen.includes(m.id))) await saveGoals(env.DB, user, r.state)
      return json(r)
    },
  },
]
