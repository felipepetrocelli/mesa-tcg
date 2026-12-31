import type { GameId } from '../../shared/games.ts'
import type { League, LeagueSummary } from '../../shared/league.ts'
import type { Db } from './open.ts'
import type { LossRow } from './versus.ts'

/** Ligas entre amigos. Nasceram depois da mudança para o Supabase, então não têm caminho no KV. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('as ligas precisam do banco de dados novo.')
  return db.sql
}

/** null: criada; '': código já usado; senão, a mensagem para o jogador. */
export const createLeague = (db: Db, code: string, owner: string, name: string, weeks: number, perPair: number, bestOf: 1 | 3, game: GameId) =>
  sql(db)<string | null>('league_create', { p_code: code, p_owner: owner, p_name: name, p_weeks: weeks, p_per_pair: perPair, p_best_of: bestOf, p_game: game })
/** null: entrou; senão, a mensagem para o jogador. */
export const joinLeague = (db: Db, code: string, user: string) => sql(db)<string | null>('league_join', { p_code: code, p_name: user })
/** null: a liga não existe ou a conta não participa. */
export const getLeague = (db: Db, code: string, user: string) => sql(db)<League | null>('league_get', { p_code: code, p_name: user })
export const listLeagues = (db: Db, user: string) => sql(db)<LeagueSummary[]>('league_list', { p_name: user })
export const leaveLeague = (db: Db, code: string, by: string, user: string) => sql(db)<boolean>('league_leave', { p_code: code, p_by: by, p_name: user })
export const deleteLeague = (db: Db, code: string, by: string) => sql(db)<boolean>('league_delete', { p_code: code, p_by: by })
export const removeLeagueGame = (db: Db, code: string, by: string, id: number) => sql(db)<boolean>('league_game_remove', { p_code: code, p_by: by, p_id: id })

/** Derrota marcada na tela da liga por quem perdeu. false: não contou (limite da dupla ou partida repetida). */
export const addManualLoss = async (db: Db, code: string, loser: string, winner: string, bo3?: 0 | 1) =>
  (await sql(db)<string[]>('league_loss', { p_loser: loser, p_winner: winner, p_row: { at: Date.now(), bo3 }, p_code: code })).length > 0

/** Fim de partida no app, contado por quem perdeu: entra em todas as ligas da dupla nesse jogo. Devolve os nomes delas.
 * Uma falha aqui não pode derrubar o perfil e o ranking, que já foram gravados. */
export async function addLeagueLoss(db: Db, loser: string, winner: string, row: LossRow): Promise<string[]> {
  if (!db.sql) return []
  return db.sql<string[]>('league_loss', { p_loser: loser, p_winner: winner, p_row: row }).catch(() => [])
}
