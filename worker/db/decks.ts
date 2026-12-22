import { CARD_RE } from '../core/validate.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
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

export const getDecks = (db: Db, user: string) =>
  db.sql ? db.sql<{ public?: boolean }[]>('decks_get', { p_name: user }) : getJson<{ public?: boolean }[]>(db, K.decks(user), [])
export async function saveDecks(db: Db, user: string, decks: unknown[]) {
  await (db.sql ? db.sql('decks_save', { p_name: user, p_decks: decks }) : putJson(db, K.decks(user), decks))
}

/** Decks recebidos de amigos: os 30 mais novos, por até 30 dias. */
export const getInbox = (db: Db, user: string) => (db.sql ? db.sql<SharedDeck[]>('inbox_get', { p_name: user }) : getJson<SharedDeck[]>(db, K.deckInbox(user), []))
export async function addToInbox(db: Db, user: string, item: SharedDeck) {
  await (db.sql ? db.sql('inbox_add', { p_name: user, p_item: item }) : putJson(db, K.deckInbox(user), [item, ...(await getInbox(db, user))].slice(0, 30), INBOX_TTL))
}
export async function removeFromInbox(db: Db, user: string, id: string) {
  if (db.sql) return void (await db.sql('inbox_remove', { p_name: user, p_id: id }))
  await putJson(db, K.deckInbox(user), (await getInbox(db, user)).filter((x) => x.id !== id), INBOX_TTL)
}
