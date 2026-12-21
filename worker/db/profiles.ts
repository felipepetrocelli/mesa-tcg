import type { KV } from '../core/env.ts'
import { K } from './keys.ts'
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

export const getProfile = (db: KV, user: string) => getJson<Profile | null>(db, K.profile(user), null)
export const emptyProfile = (user: string): Profile => ({ user, points: 0, wins: 0, losses: 0, rankedWins: 0, rankedLosses: 0, recent: [] })
export const saveProfile = (db: KV, p: Profile) => putJson(db, K.profile(p.user), p)

const sortRank = (l: RankRow[]) => l.sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses).slice(0, 100)
/** Coloca (ou atualiza) a linha da conta numa lista de ranking (top 100). */
export async function upsertRanking(db: KV, key: string, row: RankRow) {
  const list = await getJson<RankRow[]>(db, key, [])
  await putJson(db, key, sortRank([row, ...list.filter((x) => x.user !== row.user)]))
}
export const getRanking = (db: KV, key: string) => db.get(key)

/** Campeões: o top 3 de cada temporada que já acabou fica guardado. */
export async function champions(db: KV, now: number) {
  const cur = seasonOf(now)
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
