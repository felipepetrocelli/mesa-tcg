import { body, fail, json, query } from '../core/http.ts'
import type { Env } from '../core/env.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { normUser, USER_RE } from '../core/validate.ts'
import { getGoals } from '../db/goals.ts'
import { addLeagueLoss } from '../db/leagues.ts'
import { champions, getProfile, getRanking, recordMatch, seasonOf, type MatchRow } from '../db/profiles.ts'
import { areFriends } from '../db/social.ts'
import { addLoss, type LossRow } from '../db/versus.ts'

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

/** Quem perdeu admitiu a derrota: ela vale nas ligas da dupla e, se forem amigos, no placar entre os dois.
 * Devolve os nomes das ligas em que contou. */
async function onLoss(env: Env, loser: string, winner: string, row: LossRow): Promise<string[]> {
  if (await areFriends(env.DB, loser, winner)) await addLoss(env.DB, loser, winner, row)
  return addLeagueLoss(env.DB, loser, winner, row)
}

/** Fim de partida online: confere os dados e atualiza perfil e ranking.
 * `vs` = conta do oponente, para o placar entre amigos e as ligas. */
async function result({ req, env, user }: AuthCtx) {
  const b = await body<MatchRow & { vs: string }>(req)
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
  const prof = await recordMatch(env.DB, user, row)
  const vs = normUser(b.vs)
  if (row.won || vs === user || !USER_RE.test(vs)) return json(prof)
  return json({ ...prof, leagues: await onLoss(env, user, vs, { at: row.at, leader: row.leader, oppLeader: row.oppLeader, turns: row.turns }) })
}

export const authRoutes: Route<AuthCtx>[] = [{ method: 'POST', path: '/api/result', handler: result }]
