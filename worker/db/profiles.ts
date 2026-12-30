import { gameOfCard, gameTag, leaderCode, NO_RANKING, toGame, type GameId } from '../../shared/games.ts'
import type { MatchupRow } from '../../shared/matchups.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

export type MatchRow = { at: number; won: boolean; quick: boolean; opp: string; leader: string; oppLeader: string; deck: string; turns: number; /** Só quando não é One Piece. */ game?: GameId }
/** Totais em um jogo que não é One Piece. */
export type GameScore = { points: number; wins: number; losses: number; rankedWins: number; rankedLosses: number; season?: string; sPoints?: number; sWins?: number; sLosses?: number }
/** `wins` e `losses` contam todos os jogos; os pontos, a partida rápida e a temporada são do One Piece, e os dos outros ficam em `games`. */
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
  games?: Partial<Record<GameId, GameScore>>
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
/** Top 100 de um jogo numa temporada (ex.: 2026-12) ou geral (null). No KV antigo só existe One Piece. */
export async function getRanking(db: Db, season: string | null, game: GameId) {
  if (db.sql) return db.sql<RankRow[]>('ranking_get', { p_season: season, p_game: game })
  return game === 'onepiece' ? getJson<RankRow[]>(db, season === null ? K.ranking : K.seasonRanking(season), []) : []
}

/** Campeões: o top 3 de cada temporada que já acabou fica guardado. */
export async function champions(db: Db, now: number, game: GameId): Promise<Champ[]> {
  const cur = seasonOf(now)
  if (db.sql) return db.sql<Champ[]>('champions_get', { p_current: cur, p_game: game })
  if (game !== 'onepiece') return []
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

/** Vitórias e derrotas da conta por par de Líderes de um jogo (somadas em `match_record`). */
export const getMatchups = async (db: Db, user: string, game: GameId): Promise<MatchupRow[]> =>
  db.sql ? (await db.sql<MatchupRow[]>('matchups_get', { p_name: user })).filter(([mine]) => gameOfCard(mine) === game) : []

/** Soma uma partida no perfil e, se foi partida rápida, no ranking do jogo dela (vitória +3, derrota −1, nunca abaixo de 0). */
export async function recordMatch(db: Db, user: string, match: MatchRow): Promise<Profile> {
  const game = toGame(match.game)
  const free = NO_RANKING.includes(game)
  const row: MatchRow = { ...match, game: undefined, ...gameTag(game), quick: match.quick && !free }
  const track = !free && leaderCode(row.leader, game) !== null
  if (db.sql) return db.sql<Profile>('match_record', { p_name: user, p_season: seasonOf(row.at), p_match: row, p_track_leader: track })
  const prof = await profileOf(db, user)
  if (row.won) prof.wins++
  else prof.losses++
  if (track) {
    prof.leaders = prof.leaders ?? {}
    const L = (prof.leaders[row.leader] = prof.leaders[row.leader] ?? { w: 0, l: 0 })
    if (row.won) L.w++
    else L.l++
  }
  const season = seasonOf(row.at)
  // O KV antigo só tem ranking de One Piece.
  if (game !== 'onepiece') row.quick = false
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
