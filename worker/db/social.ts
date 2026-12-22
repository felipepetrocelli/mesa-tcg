import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

export const getFriends = (db: Db, user: string) => (db.sql ? db.sql<string[]>('friends_get', { p_name: user }) : getJson<string[]>(db, K.friends(user), []))
export async function addFriend(db: Db, user: string, name: string) {
  await (db.sql ? db.sql('friend_add', { p_name: user, p_friend: name }) : putJson(db, K.friends(user), [...(await getFriends(db, user)).filter((x) => x !== name), name]))
}
export async function removeFriend(db: Db, user: string, name: string) {
  await (db.sql ? db.sql('friend_remove', { p_name: user, p_friend: name }) : putJson(db, K.friends(user), (await getFriends(db, user)).filter((x) => x !== name)))
}
/** Amizade vale nos dois sentidos: basta um ter adicionado o outro. */
export async function areFriends(db: Db, a: string, b: string) {
  if (db.sql) return db.sql<boolean>('are_friends', { p_a: a, p_b: b })
  if ((await getFriends(db, a)).includes(b)) return true
  return (await getFriends(db, b)).includes(a)
}
