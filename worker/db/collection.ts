import type { KV } from '../core/env.ts'
import { K } from './keys.ts'
import { getJson, putJson } from './store.ts'

/** `updated` identifica a versão: quem salvar em cima de uma versão antiga recebe a atual para juntar. */
export type Collection = { updated: number; cards: Record<string, number> }
export const MAX_COLLECTION_BYTES = 200_000
const MAX_CARDS = 8000
const MAX_OWNED = 99
/** Só o código base (OP01-016): arte alternativa conta como a mesma carta. */
const BASE_RE = /^[A-Z0-9]{1,6}-\d{3}$/

export function cleanCollection(x: Record<string, unknown>): Collection['cards'] {
  const cards: Collection['cards'] = {}
  for (const [k, v] of Object.entries(x).slice(0, MAX_CARDS))
    if (BASE_RE.test(k) && Number.isInteger(v) && (v as number) > 0 && (v as number) <= MAX_OWNED) cards[k] = v as number
  return cards
}

export const getCollection = (db: KV, user: string) => getJson<Collection>(db, K.collection(user), { updated: 0, cards: {} })
export const saveCollection = (db: KV, user: string, c: Collection) => putJson(db, K.collection(user), c)
