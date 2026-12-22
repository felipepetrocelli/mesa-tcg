import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { normUser } from '../core/validate.ts'
import { getGoals } from '../db/goals.ts'
import { champions, getProfile, getRanking, recordMatch, seasonOf, type MatchRow } from '../db/profiles.ts'

/** Ranking da partida rápida e perfis (leitura pública). */
export const publicRoutes: Route<Ctx>[] = [
  {
    method: 'GET',
    path: '/api/ranking',
    handler: async ({ req, env }) => {
      const now = Date.now()
      const cur = seasonOf(now)
      const want = query(req, 'season') ?? cur
      const champs = await champions(env.DB, now)
      const list = await getRanking(env.DB, want === 'all' ? null : want.replace(/[^0-9-]/g, ''))
      return json({ list, season: want === 'all' ? 'all' : want, current: cur, champions: champs })
    },
  },
  {
    method: 'GET',
    path: '/api/profile',
    handler: async ({ req, env }) => {
      const u = normUser(query(req, 'u'))
      const prof = u ? await getProfile(env.DB, u) : null
      // As conquistas aparecem no perfil público; o resto do progresso só a própria conta vê.
      return prof ? json({ ...prof, medals: Object.keys((await getGoals(env.DB, u)).got) }) : fail('Perfil não encontrado.', 404)
    },
  },
]

/** Fim de partida online: confere os dados e atualiza perfil e ranking. */
async function result({ req, env, user }: AuthCtx) {
  const b = await body<MatchRow>(req)
  const row: MatchRow = {
    at: Date.now(),
    won: !!b.won,
    quick: !!b.quick,
    opp: String(b.opp ?? '').slice(0, 24),
    leader: String(b.leader ?? '').slice(0, 16),
    oppLeader: String(b.oppLeader ?? '').slice(0, 16),
    deck: String(b.deck ?? '').slice(0, 40),
    turns: Math.max(0, Math.min(99, Math.round(Number(b.turns)) || 0)),
  }
  return json(await recordMatch(env.DB, user, row))
}

export const authRoutes: Route<AuthCtx>[] = [{ method: 'POST', path: '/api/result', handler: result }]
