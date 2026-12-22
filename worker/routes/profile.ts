import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { LEADER_PREFIX_RE, normUser, USER_RE } from '../core/validate.ts'
import { getGoals } from '../db/goals.ts'
import { K } from '../db/keys.ts'
import { champions, emptyProfile, getProfile, getRanking, saveProfile, seasonOf, upsertRanking, type MatchRow } from '../db/profiles.ts'
import { areFriends } from '../db/social.ts'
import { addLoss } from '../db/versus.ts'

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
      const raw = await getRanking(env.DB, want === 'all' ? K.ranking : K.seasonRanking(want.replace(/[^0-9-]/g, '')))
      return json({ list: raw ? JSON.parse(raw) : [], season: want === 'all' ? 'all' : want, current: cur, champions: champs })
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

/** Fim de partida online: atualiza o perfil e, na partida rápida, o ranking (vitória +3, derrota −1, nunca abaixo de 0).
 * `vs` = conta do oponente: se for amigo, a derrota entra no placar da dupla. */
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
    turns: Math.max(0, Math.min(99, Number(b.turns) || 0)),
  }
  const prof = (await getProfile(env.DB, user)) ?? emptyProfile(user)
  if (row.won) prof.wins++
  else prof.losses++
  if (LEADER_PREFIX_RE.test(row.leader)) {
    prof.leaders = prof.leaders ?? {}
    const L = (prof.leaders[row.leader] = prof.leaders[row.leader] ?? { w: 0, l: 0 })
    if (row.won) L.w++
    else L.l++
  }
  const season = seasonOf(row.at)
  if (prof.season !== season) Object.assign(prof, { season, sPoints: 0, sWins: 0, sLosses: 0 })
  if (row.quick) {
    if (row.won) prof.rankedWins++
    else prof.rankedLosses++
    prof.points = Math.max(0, prof.points + (row.won ? 3 : -1))
    if (row.won) prof.sWins = (prof.sWins ?? 0) + 1
    else prof.sLosses = (prof.sLosses ?? 0) + 1
    prof.sPoints = Math.max(0, (prof.sPoints ?? 0) + (row.won ? 3 : -1))
  }
  prof.recent = [row, ...prof.recent].slice(0, 30)
  await saveProfile(env.DB, prof)
  const vs = normUser(b.vs)
  if (!row.won && vs !== user && USER_RE.test(vs) && (await areFriends(env.DB, user, vs)))
    await addLoss(env.DB, user, vs, { at: row.at, leader: row.leader, oppLeader: row.oppLeader, turns: row.turns })
  if (row.quick) {
    await upsertRanking(env.DB, K.ranking, { user, points: prof.points, wins: prof.rankedWins, losses: prof.rankedLosses })
    await upsertRanking(env.DB, K.seasonRanking(season), { user, points: prof.sPoints ?? 0, wins: prof.sWins ?? 0, losses: prof.sLosses ?? 0 })
  }
  return json(prof)
}

export const authRoutes: Route<AuthCtx>[] = [{ method: 'POST', path: '/api/result', handler: result }]
