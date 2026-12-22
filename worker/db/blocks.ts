import type { Block } from '../../shared/reports.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { removeFriend } from './social.ts'
import { getJson, putJson } from './store.ts'

export const MAX_BLOCKS = 200

export const getBlocks = (db: Db, user: string) => (db.sql ? db.sql<Block[]>('blocks_get', { p_name: user }) : getJson<Block[]>(db, K.blocks(user), []))

/** Bloqueia e desfaz a amizade nos dois sentidos: sem ela não chegam convites, avisos nem decks. */
export async function addBlock(db: Db, user: string, row: Block) {
  if (db.sql) return void (await db.sql('block_add', { p_name: user, p_row: row }))
  const same = (b: Block) => (row.user ? b.user === row.user : !b.user && b.browser === row.browser)
  await putJson(db, K.blocks(user), [row, ...(await getBlocks(db, user)).filter((b) => !same(b))])
  if (!row.user) return
  await removeFriend(db, user, row.user)
  await removeFriend(db, row.user, user)
}
export async function removeBlock(db: Db, user: string, id: string) {
  await (db.sql ? db.sql('block_remove', { p_name: user, p_id: id }) : putJson(db, K.blocks(user), (await getBlocks(db, user)).filter((b) => b.id !== id)))
}
/** `user` bloqueou `other`? */
export const hasBlocked = async (db: Db, user: string, other: string) =>
  db.sql ? db.sql<boolean>('has_blocked', { p_name: user, p_other: other }) : (await getBlocks(db, user)).some((b) => b.user === other)
