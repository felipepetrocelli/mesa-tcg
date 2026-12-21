import type { KV } from '../core/env.ts'
import { K } from './keys.ts'
import { getJson, putJson } from './store.ts'

export const getFriends = (db: KV, user: string) => getJson<string[]>(db, K.friends(user), [])
export const saveFriends = (db: KV, user: string, list: string[]) => putJson(db, K.friends(user), list)
/** Amizade vale nos dois sentidos: basta um ter adicionado o outro. */
export async function areFriends(db: KV, a: string, b: string) {
  if ((await getFriends(db, a)).includes(b)) return true
  return (await getFriends(db, b)).includes(a)
}
