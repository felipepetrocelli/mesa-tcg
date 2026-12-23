import type { ChatPage, Group, GroupInfo, GroupRole, GroupSummary } from '../../shared/group.ts'
import type { ReportedMessage } from '../../shared/reports.ts'
import type { Db } from './open.ts'
import type { LossRow } from './versus.ts'

/** Grupos e lojas. Como as ligas, só existem no Supabase. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('os grupos precisam do banco de dados novo.')
  return db.sql
}

/** null: criado; '': código já usado; senão, a mensagem para o jogador. */
export const createGroup = (db: Db, code: string, owner: string, info: GroupInfo) => sql(db)<string | null>('group_create', { p_code: code, p_owner: owner, p_info: info })
export const saveGroup = (db: Db, code: string, by: string, info: GroupInfo) => sql(db)<boolean>('group_save', { p_code: code, p_by: by, p_info: info })
/** null: entrou; senão, a mensagem para o jogador. */
export const joinGroup = (db: Db, code: string, user: string) => sql(db)<string | null>('group_join', { p_code: code, p_name: user })
/** null: não existe. Quem não é membro recebe só a apresentação (`inside` nulo). */
export const getGroup = (db: Db, code: string, user: string | null, season: string) => sql(db)<Group | null>('group_get', { p_code: code, p_name: user, p_season: season })
export const listGroups = (db: Db, user: string) => sql(db)<GroupSummary[]>('group_list', { p_name: user })
export const leaveGroup = (db: Db, code: string, user: string) => sql(db)<boolean>('group_leave', { p_code: code, p_name: user })
/** `role` nulo: deixa voltar quem estava fora. */
export const setGroupRole = (db: Db, code: string, by: string, user: string, role: Exclude<GroupRole, 'dono'> | null) =>
  sql(db)<boolean>('group_set_role', { p_code: code, p_by: by, p_name: user, p_role: role })
/** `by` nulo: quem cuida do app. */
export const deleteGroup = (db: Db, code: string, by: string | null) => sql(db)<boolean>('group_delete', { p_code: code, p_by: by })
export const removeGroupGame = (db: Db, code: string, by: string, id: number) => sql(db)<boolean>('group_game_remove', { p_code: code, p_by: by, p_id: id })
export const addGroupTourney = (db: Db, code: string, by: string, tourney: string, name: string, starts: number | null) =>
  sql(db)<boolean>('group_tourney_add', { p_code: code, p_by: by, p_tourney: tourney, p_name: name, p_starts: starts })
export const removeGroupTourney = (db: Db, code: string, by: string, tourney: string) => sql(db)<boolean>('group_tourney_remove', { p_code: code, p_by: by, p_tourney: tourney })

/** null: não é membro. Sem `before`, traz os últimos recados e marca todos como vistos. */
export const getChat = (db: Db, code: string, user: string, before: number | null) => sql(db)<ChatPage | null>('group_chat_get', { p_code: code, p_name: user, p_before: before })
/** null: enviado; senão, a mensagem para o jogador. */
export const sendChat = (db: Db, code: string, user: string, text: string) => sql(db)<string | null>('group_chat_send', { p_code: code, p_name: user, p_text: text })
/** `by` nulo: quem cuida do app. */
export const removeChat = (db: Db, code: string, by: string | null, id: number) => sql(db)<boolean>('group_chat_remove', { p_code: code, p_by: by, p_id: id })
/** Recado para denunciar, com o autor; null se já foi apagado ou se `user` não é membro. */
export const chatMessage = (db: Db, code: string, user: string, id: number) =>
  sql(db)<(ReportedMessage & { user: string }) | null>('group_chat_one', { p_code: code, p_name: user, p_id: id })

/** Derrota marcada na página do grupo por quem perdeu. false: não contou (limite da dupla no mês ou partida repetida). */
export const addManualGroupLoss = async (db: Db, code: string, loser: string, winner: string) =>
  (await sql(db)<string[]>('group_loss', { p_loser: loser, p_winner: winner, p_row: { at: Date.now() }, p_code: code })).length > 0

/** Fim de partida no app, contado por quem perdeu: entra em todos os grupos da dupla. Devolve os nomes deles.
 * Uma falha aqui não pode derrubar o perfil e o ranking, que já foram gravados. */
export async function addGroupLoss(db: Db, loser: string, winner: string, row: LossRow): Promise<string[]> {
  if (!db.sql) return []
  return db.sql<string[]>('group_loss', { p_loser: loser, p_winner: winner, p_row: row }).catch(() => [])
}
