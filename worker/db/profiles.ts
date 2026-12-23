import { LEADER_PREFIX_RE } from '../core/validate.ts'
import type { MatchupRow } from '../../shared/matchups.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

export type MatchRow = { at: number; won: boolean; quick: boolean; opp: string; leader: string; oppLeader: string; deck: string; turns: number }
export type Profile = {
  user: string
  points: number
  wins: number
  losses: number
  rankedWins: number
  rankedLosses: number
  recent: MatchRow[]
  season?: string
  sPoints?: number
  sWins?: number
  sLosses?: number
  leaders?: Record<string, { w: number; l: number }>
}
export type RankRow = { user: string; points: number; wins: number; losses: number }
export type Champ = { season: string; top: RankRow[] }

/** Temporada do ranking: o mês em Brasília (ex.: 2026-12). */
export const seasonOf = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 7)

export const getProfile = (db: Db, user: string) => db.sql ? db.sql<Profile | null>('profile_get', { p_name: user }) : getJson<Profile | null>(db, K.profile(user), null)
const emptyProfile = (user: string): Profile => ({ user, points: 0, wins: 0, losses: 0, rankedWins: 0, rankedLosses: 0, recent: [] })
const saveProfile = (db: Db, p: Profile) => putJson(db, K.profile(p.user), p)

const sortRank = (l: RankRow[]) => l.sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses).slice(0, 100)
/** Coloca (ou atualiza) a linha da conta numa lista de ranking (top 100). */
async function upsertRanking(db: Db, key: string, row: RankRow) {
  const list = await getJson<RankRow[]>(db, key, [])
  await putJson(db, key, sortRank([row, ...list.filter((x) => x.user !== row.user)]))
}
/** Top 100 de uma temporada (ex.: 2026-12) ou geral (null). */
export const getRanking = (db: Db, season: string | null) =>
  db.sql ? db.sql<RankRow[]>('ranking_get', { p_season: season }) : getJson<RankRow[]>(db, season === null ? K.ranking : K.seasonRanking(season), [])

/** Campeões: o top 3 de cada temporada que já acabou fica guardado. */
export async function champions(db: Db, now: number) {
  const cur = seasonOf(now)
  if (db.sql) return db.sql<Champ[]>('champions_get', { p_current: cur })
  const champs = await getJson<Champ[]>(db, K.champions, [])
  const prev = seasonOf(new Date(`${cur}-01T12:00:00Z`).getTime() - 5 * 86400_000)
  if (!champs.some((c) => c.season === prev)) {
    const pl = await getJson<RankRow[]>(db, K.seasonRanking(prev), [])
    if (pl.length) {
      champs.unshift({ season: prev, top: pl.slice(0, 3) })
      await putJson(db, K.champions, champs.slice(0, 36))
    }
  }
  return champs
}

/** Perfil da conta, zerado se ela ainda não tem partida. */
export const profileOf = async (db: Db, user: string) => (await getProfile(db, user)) ?? emptyProfile(user)

/** Vitórias e derrotas da conta por par de Líderes (somadas em `match_record`). */
export const getMatchups = async (db: Db, user: string): Promise<MatchupRow[]> => (db.sql ? db.sql<MatchupRow[]>('matchups_get', { p_name: user }) : [])

/** Soma uma partida no perfil e, se foi partida rápida, no ranking (vitória +3, derrota −1, nunca abaixo de 0). */
export async function recordMatch(db: Db, user: string, row: MatchRow): Promise<Profile> {
  if (db.sql) return db.sql<Profile>('match_record', { p_name: user, p_season: seasonOf(row.at), p_match: row, p_track_leader: LEADER_PREFIX_RE.test(row.leader) })
  const prof = await profileOf(db, user)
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
  await saveProfile(db, prof)
  if (row.quick) {
    await upsertRanking(db, K.ranking, { user, points: prof.points, wins: prof.rankedWins, losses: prof.rankedLosses })
    await upsertRanking(db, K.seasonRanking(season), { user, points: prof.sPoints ?? 0, wins: prof.sWins ?? 0, losses: prof.sLosses ?? 0 })
  }
  return prof
}
