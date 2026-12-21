import type { KV } from '../core/env.ts'
import { K } from './keys.ts'

export type Feedback = { id: string; at: number; kind: 'bug' | 'ideia'; text: string; contact: string; info: string; user: string | null; done: boolean }

export const saveFeedback = (db: KV, row: Feedback) => db.put(row.id, JSON.stringify(row))
export const listFeedbackKeys = async (db: KV) => (await db.list({ prefix: K.feedbackPrefix, limit: 300 })).keys
/** Hora em que a mensagem chegou (vem na própria chave). */
export const feedbackTime = (key: string) => 9e15 - Number(key.split(':')[1])
export async function listFeedback(db: KV) {
  const keys = await listFeedbackKeys(db)
  return (await Promise.all(keys.map((k) => db.get(k.name)))).filter((x): x is string => !!x).map((x) => JSON.parse(x) as Feedback)
}
