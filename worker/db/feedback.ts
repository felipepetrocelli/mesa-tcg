import type { Reason, ReportedMessage } from '../../shared/reports.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'

export type Feedback = {
  id: string
  at: number
  kind: 'bug' | 'ideia' | 'denuncia'
  text: string
  contact: string
  info: string
  user: string | null
  done: boolean
  /** Denúncia: conta denunciada (se tiver) e o resto. `verified` = o servidor juntou os dois na partida rápida. */
  reported?: string | null
  report?: { reason: Reason; name: string; code: string; verified: boolean; /** Resumo do navegador do denunciado, para suspender também quem joga sem conta. */ browser?: string | null; /** Recado de grupo denunciado. */ message?: ReportedMessage } | null
}

export async function saveFeedback(db: Db, row: Feedback) {
  await (db.sql ? db.sql('feedback_add', { p_row: row }) : db.put(row.id, JSON.stringify(row)))
}
const listFeedbackKeys = async (db: Db) => (await db.list({ prefix: K.feedbackPrefix, limit: 300 })).keys
/** Hora em que a mensagem chegou (vem na própria chave). */
const feedbackTime = (key: string) => 9e15 - Number(key.split(':')[1])
export async function listFeedback(db: Db) {
  if (db.sql) return db.sql<Feedback[]>('feedback_list')
  const keys = await listFeedbackKeys(db)
  return (await Promise.all(keys.map((k) => db.get(k.name)))).filter((x): x is string => !!x).map((x) => JSON.parse(x) as Feedback)
}
/** Marca como resolvida (ou não). Devolve false se a mensagem não existe. */
export async function setFeedbackDone(db: Db, id: string, done: boolean) {
  if (db.sql) return db.sql<boolean>('feedback_set_done', { p_id: id, p_done: done })
  const raw = await db.get(id)
  if (!raw) return false
  await db.put(id, JSON.stringify({ ...JSON.parse(raw), done }))
  return true
}
export async function removeFeedback(db: Db, id: string) {
  await (db.sql ? db.sql('feedback_remove', { p_id: id }) : db.delete(id))
}
/** Quantas mensagens chegaram depois da última vez que o admin abriu "Recebidas". */
export async function unreadFeedback(db: Db, user: string) {
  if (db.sql) return db.sql<number>('feedback_unread', { p_name: user })
  const seen = Number((await db.get(K.feedbackSeen(user))) ?? 0)
  return (await listFeedbackKeys(db)).filter((k) => feedbackTime(k.name) > seen).length
}
export async function markFeedbackSeen(db: Db, user: string) {
  await (db.sql ? db.sql('feedback_mark_seen', { p_name: user }) : db.put(K.feedbackSeen(user), String(Date.now())))
}
