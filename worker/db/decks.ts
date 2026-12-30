import { gameTag, isCardId, toGame, type GameId } from '../../shared/games.ts'
import type { PlayerDeck } from '../../shared/player.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

export type DeckData = PlayerDeck
export type SharedDeck = { id: string; from: string; at: number; deck: DeckData }
const INBOX_TTL = 60 * 60 * 24 * 30
export const MAX_DECKS_BYTES = 800_000

const MAX_PARTS = 6
/** Só códigos de carta do jogo. One Piece: até 80 cartas diferentes e 50 cópias. Os outros têm energia ou terreno básico sem limite e decks maiores. */
function cleanCards(x: unknown, game: GameId): Record<string, number> {
  const [kinds, copies] = game === 'onepiece' ? [80, 50] : [250, 99]
  const cards: Record<string, number> = {}
  if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x as Record<string, unknown>).slice(0, kinds))
      if (isCardId(k, game) && Number.isInteger(v) && (v as number) > 0 && (v as number) <= copies) cards[k] = v as number
  return cards
}
/** Limpa um deck vindo de fora. `game` só sai quando não é One Piece; `parts`, só com as partes que têm carta. */
export function cleanDeck(d: unknown): DeckData {
  const x = (d ?? {}) as Partial<Record<keyof DeckData, unknown>>
  const game = toGame(x.game)
  const leader = isCardId(x.leader, game) ? x.leader : null
  const parts = Object.entries(x.parts && typeof x.parts === 'object' ? x.parts : {})
    .filter(([id]) => /^[a-z]{1,16}$/.test(id))
    .slice(0, MAX_PARTS)
    .map(([id, cards]) => [id, cleanCards(cards, game)] as const)
    .filter(([, cards]) => Object.keys(cards).length)
  return { name: String(x.name ?? 'Deck').slice(0, 60), leader, cards: cleanCards(x.cards, game), ...gameTag(game), ...(parts.length && { parts: Object.fromEntries(parts) }) }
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
