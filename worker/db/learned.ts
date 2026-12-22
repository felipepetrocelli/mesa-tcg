import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

/** Correções do reconhecimento, compartilhadas por todos. `f` = características da imagem (base64); a mais nova vem primeiro. */
export type Learned = { id: string; f: string; at: number }

export const getLearned = (db: Db) => (db.sql2 ? db.sql2<Learned[]>('card_fixes_get') : getJson<Learned[]>(db, K.learned, []))

/** Até 4 exemplos por carta e 1000 no total (os mais novos ficam). */
export async function addLearned(db: Db, id: string, f: string) {
  if (db.sql2) return void (await db.sql2('card_fix_add', { p_card: id, p_feat: f }))
  const list = (await getLearned(db)).filter((r) => r.f !== f)
  const drop = new Set(list.filter((r) => r.id === id).slice(3).map((r) => r.f))
  await putJson(db, K.learned, [{ id, f, at: Date.now() }, ...list.filter((r) => !drop.has(r.f))].slice(0, 1000))
}
