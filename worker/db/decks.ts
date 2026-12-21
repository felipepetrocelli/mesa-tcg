import type { KV } from '../core/env.ts'
import { CARD_RE } from '../core/validate.ts'
import { K } from './keys.ts'
import { getJson, putJson } from './store.ts'

export type DeckData = { name: string; leader: string | null; cards: Record<string, number> }
export type SharedDeck = { id: string; from: string; at: number; deck: DeckData }
const INBOX_TTL = 60 * 60 * 24 * 30
export const MAX_DECKS_BYTES = 400_000

/** Limpa um deck vindo de fora: só códigos de carta válidos e quantidades de 1 a 50. */
export function cleanDeck(d: unknown): DeckData {
  const x = (d ?? {}) as { name?: unknown; leader?: unknown; cards?: unknown }
  const cards: Record<string, number> = {}
  if (x.cards && typeof x.cards === 'object')
    for (const [k, v] of Object.entries(x.cards as Record<string, unknown>).slice(0, 80))
      if (CARD_RE.test(k) && Number.isInteger(v) && (v as number) > 0 && (v as number) <= 50) cards[k] = v as number
  const leader = typeof x.leader === 'string' && CARD_RE.test(x.leader) ? x.leader : null
  return { name: String(x.name ?? 'Deck').slice(0, 60), leader, cards }
}

export const getDecksRaw = (db: KV, user: string) => db.get(K.decks(user))
export const getDecks = (db: KV, user: string) => getJson<{ public?: boolean }[]>(db, K.decks(user), [])
export const saveDecks = (db: KV, user: string, decks: unknown[]) => putJson(db, K.decks(user), decks)

export const getInbox = (db: KV, user: string) => getJson<SharedDeck[]>(db, K.deckInbox(user), [])
export const saveInbox = (db: KV, user: string, box: SharedDeck[]) => putJson(db, K.deckInbox(user), box, INBOX_TTL)
