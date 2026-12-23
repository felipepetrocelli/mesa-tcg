import { ERROR_ID, errorKey, type ErrorReport, type ErrorRow } from '../../shared/errors.ts'
import { hashCode } from '../core/crypto.ts'
import type { Db } from './open.ts'

/** Erros avisados sozinhos pelo app. Nasceram depois da mudança para o Supabase: sem ele, não são guardados. */
export async function addError(db: Db, r: ErrorReport) {
  if (!db.sql) return
  const id = ERROR_ID + (await hashCode(errorKey(r.message, r.stack))).replace(/[^A-Za-z0-9]/g, '').slice(0, 20)
  await db.sql('error_add', { p_row: { ...r, id } })
}
export const listErrors = async (db: Db) => (db.sql ? db.sql<ErrorRow[]>('error_list') : [])
export const setErrorDone = async (db: Db, id: string, done: boolean) => (db.sql ? db.sql<boolean>('error_set_done', { p_id: id, p_done: done }) : false)
export const removeError = async (db: Db, id: string) => void (await db.sql?.('error_remove', { p_id: id }))
/** Erros novos (ou que voltaram) desde a última vez que o admin abriu "Recebidas". */
export const unreadErrors = async (db: Db, user: string) => (db.sql ? db.sql<number>('error_unread', { p_name: user }) : 0)
