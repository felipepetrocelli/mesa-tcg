import { gameOfCard, type GameId } from '../../shared/games.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

/** Correções do reconhecimento, compartilhadas por todos. `f` = características da imagem (base64); a mais nova vem primeiro. */
export type Learned = { id: string; f: string; at: number }

const inKv = (db: Db) => getJson<Learned[]>(db, K.learned, [])
export const getLearned = async (db: Db, game: GameId) =>
  db.sql2 ? db.sql2<Learned[]>('card_fixes_get', { p_game: game }) : (await inKv(db)).filter((r) => gameOfCard(r.id) === game)

/** Até 4 exemplos por carta e 1000 por jogo, ou no total no KV antigo (os mais novos ficam). */
export async function addLearned(db: Db, id: string, f: string) {
  if (db.sql2) return void (await db.sql2('card_fix_add', { p_card: id, p_feat: f }))
  const list = (await inKv(db)).filter((r) => r.f !== f)
  const drop = new Set(list.filter((r) => r.id === id).slice(3).map((r) => r.f))
  await putJson(db, K.learned, [{ id, f, at: Date.now() }, ...list.filter((r) => !drop.has(r.f))].slice(0, 1000))
}
