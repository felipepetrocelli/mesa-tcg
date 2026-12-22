import type { Highlight, HighlightPending } from '../../shared/highlights.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'

/** Partidas em destaque: o resumo fica no Supabase (não têm caminho no KV antigo) e o replay, que é grande, no KV. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('os destaques precisam do banco de dados novo.')
  return db.sql
}
const DAY = 86400
/** Um dia além do prazo de 7 dias do pedido. */
const PENDING_TTL = 8 * DAY
const SHOWN_TTL = 180 * DAY

export type NewHighlight = Pick<Highlight, 'id' | 'player' | 'opponent' | 'leader' | 'oppLeader' | 'at' | 'turns' | 'low' | 'swings'> & { room: string; won: boolean }

export const addHighlight = (db: Db, row: NewHighlight) => sql(db)<{ id: string; state: 'pending' | 'shown'; error?: undefined } | { error: string }>('highlight_add', { p_row: row })
export const answerHighlight = (db: Db, id: string, user: string, ok: boolean) => sql(db)<boolean>('highlight_answer', { p_id: id, p_name: user, p_ok: ok })
export const listHighlights = async (db: Db, user: string | null) => (db.sql ? db.sql<Highlight[]>('highlight_list', { p_name: user }) : [])
export const pendingHighlights = async (db: Db, user: string): Promise<HighlightPending> => (db.sql ? db.sql<HighlightPending>('highlight_pending', { p_name: user }) : { ask: [], sent: [] })
export const canWatch = async (db: Db, id: string, user: string | null) => (db.sql ? db.sql<boolean>('highlight_can_watch', { p_id: id, p_name: user }) : false)
export const likeHighlight = (db: Db, id: string, user: string, on: boolean) => sql(db)<number | null>('highlight_like', { p_id: id, p_name: user, p_on: on })
export const removeHighlight = (db: Db, id: string, user: string, admin: boolean) => sql(db)<boolean>('highlight_remove', { p_id: id, p_name: user, p_admin: admin })

export const getReplay = (db: Db, id: string) => db.get(K.highlight(id))
export const putReplay = (db: Db, id: string, raw: string, shown: boolean) => db.put(K.highlight(id), raw, { expirationTtl: shown ? SHOWN_TTL : PENDING_TTL })
export const dropReplay = (db: Db, id: string) => db.delete(K.highlight(id))

/** Conta apagada: as partidas saem da lista com ela (cascade); aqui vão os replays. */
export async function forgetHighlights(db: Db, user: string) {
  if (!db.sql) return
  for (const id of await db.sql<string[]>('highlight_ids', { p_name: user })) await dropReplay(db, id)
}
