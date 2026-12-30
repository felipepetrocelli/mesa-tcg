import { gameOfCard, leaderCode, NO_RANKING, toGame, type GameId } from '../../shared/games.ts'
import type { MetaRow } from '../../shared/meta.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { rateLimit } from './store.ts'
import type { LossRow } from './versus.ts'

/** Dia em Brasília (ex.: 2026-12-23). */
const dayOf = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10)
/** Derrotas da mesma conta que contam por hora: ninguém termina mais que isso jogando de verdade. */
const PER_HOUR = 6

/** Soma a derrota no meta do app, sem guardar quem jogou. Uma falha aqui não pode derrubar o resultado, que já foi gravado. */
export async function addMeta(db: Db, loser: string, winner: string, row: LossRow) {
  const game = toGame(row.game)
  const [lost, won] = [row.leader, row.oppLeader].map((id) => leaderCode(id, game))
  // Desistência no primeiro turno não diz nada sobre os Líderes (0 = o app não contou os turnos, com cartas físicas).
  if (!db.sql || !lost || !won || NO_RANKING.includes(game) || row.turns === 1) return
  try {
    if (await rateLimit(db, K.rate('mtrate', loser), PER_HOUR)) await db.sql('meta_add', { p_rival: winner, p_day: dayOf(row.at), p_winner: won, p_loser: lost })
  } catch (e) {
    console.error('meta', e)
  }
}

/** Partidas de um jogo somadas por par de Líderes nos últimos `days` dias (null: desde o começo). */
export const getMeta = async (db: Db, days: number | null, game: GameId, now = Date.now()): Promise<MetaRow[]> =>
  db.sql ? (await db.sql<MetaRow[]>('meta_get', { p_since: days === null ? null : dayOf(now - (days - 1) * 86400_000) })).filter(([winner]) => gameOfCard(winner) === game) : []
