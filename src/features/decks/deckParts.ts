/**
 * Partes do deck e jogo de cada deck, sem tela. A parte principal fica em `Deck.cards` e as outras em `Deck.parts[id]`.
 * Os decks de todos os jogos moram na mesma lista (navegador e conta): `decksOf` separa e `mergeDecks` devolve.
 */
import { gameOfCard, toGame, type GameId } from '../../../shared/games'
import { GAMES } from '../../games'
import type { GameDef } from '../../games/types'
import type { Deck } from './decks'

type List = Pick<Deck, 'leader' | 'cards' | 'parts'>

const sum = (cards: Record<string, number>) => Object.values(cards).reduce((a, b) => a + b, 0)

/** Jogo do deck: o gravado nele ou, sem isso, o do código das cartas. */
export const gameOfDeck = (d: Partial<Pick<Deck, 'game'>> & List): GameId => {
  if (d.game) return toGame(d.game)
  const id = d.leader ?? Object.keys(d.cards)[0] ?? Object.keys(Object.values(d.parts ?? {})[0] ?? {})[0]
  return (id && gameOfCard(id)) || 'onepiece'
}
/** Definição do jogo do deck (jogo que este app ainda não conhece: One Piece). */
export const defOfDeck = (d: Partial<Pick<Deck, 'game'>> & List): GameDef => GAMES[gameOfDeck(d)] ?? GAMES.onepiece

/** Só os decks de um jogo, na ordem da lista. */
export const decksOf = (all: Deck[], game: GameId): Deck[] => all.filter((d) => gameOfDeck(d) === game)
/** Troca os decks de um jogo por `list` e mantém os dos outros jogos (que vão para o fim). */
export const mergeDecks = (all: Deck[], game: GameId, list: Deck[]): Deck[] => [...list, ...all.filter((d) => gameOfDeck(d) !== game)]

/** Cartas de uma parte (id de `GameDef.parts`; a primeira é a principal). */
export const partCards = (d: List, id: string, def: GameDef): Record<string, number> => (id === def.parts[0].id ? d.cards : (d.parts?.[id] ?? {}))
export const partSize = (d: List, id: string, def: GameDef) => sum(partCards(d, id, def))
/** O mesmo deck com outra lista em uma parte. */
export function withPart<D extends List>(d: D, id: string, cards: Record<string, number>, def: GameDef): D {
  if (id === def.parts[0].id) return { ...d, cards }
  const parts = { ...d.parts, [id]: cards }
  if (!Object.keys(cards).length) delete parts[id]
  const { parts: _, ...rest } = d
  return (Object.keys(parts).length ? { ...rest, parts } : rest) as D
}
/** Cartas de todas as partes, somadas. */
export function allCards(d: List): Record<string, number> {
  const out = { ...d.cards }
  for (const p of Object.values(d.parts ?? {})) for (const [id, n] of Object.entries(p)) out[id] = (out[id] ?? 0) + n
  return out
}
/** Cada parte tem o tamanho que o jogo pede, com a carta que representa o deck quando ela é obrigatória. */
export function isFull(d: List, def: GameDef = defOfDeck(d)): boolean {
  return (!def.lead.required || !!d.leader) && def.parts.every((p) => {
    const n = partSize(d, p.id, def)
    return n >= p.min && n <= p.max
  })
}
