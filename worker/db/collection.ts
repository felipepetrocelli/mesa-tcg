import { baseCode } from '../../shared/games.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

/** `updated` identifica a versão: quem salvar em cima de uma versão antiga recebe a atual para juntar. */
export type Collection = { updated: number; cards: Record<string, number> }
export const MAX_COLLECTION_BYTES = 600_000
/** Mais do que cabe em `MAX_COLLECTION_BYTES`: quem passa do tamanho recebe um erro, em vez de perder cartas calado. */
const MAX_CARDS = 60_000
const MAX_OWNED = 99

/** Só o código base (OP01-016): arte alternativa conta como a mesma carta. */
export function cleanCollection(x: Record<string, unknown>): Collection['cards'] {
  const cards: Collection['cards'] = {}
  for (const [k, v] of Object.entries(x).slice(0, MAX_CARDS))
    if (baseCode(k) === k && Number.isInteger(v) && (v as number) > 0 && (v as number) <= MAX_OWNED) cards[k] = v as number
  return cards
}

export async function getCollection(db: Db, user: string): Promise<Collection> {
  const empty = { updated: 0, cards: {} }
  return db.sql2 ? ((await db.sql2<Collection | null>('collection_get', { p_name: user })) ?? empty) : getJson(db, K.collection(user), empty)
}
export const saveCollection = (db: Db, user: string, c: Collection): Promise<unknown> =>
  db.sql2 ? db.sql2('collection_save', { p_name: user, p_data: c }) : putJson(db, K.collection(user), c)
