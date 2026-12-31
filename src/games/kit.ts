/** Peças que os jogos usam para montar o `GameData` deles. */
import type { Card } from '../features/decks/cards'
import { SITE_URL } from '../shared/brand'

/** Arquivo de `public/`. Aberto como arquivo no PC, o app busca no site publicado (public/_headers libera). */
export const assetUrl = (path: string) => (globalThis.location?.protocol === 'file:' ? SITE_URL + path : path)

/** Nome sem acento, espaço nem pontuação, para comparar. Os sinais ♀ e ♂ ficam (Nidoran). */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/♀/g, 'f')
    .replace(/♂/g, 'm')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/**
 * Impressão que representa a carta quando as reimpressões ficam escondidas: a comum mais nova. `list`: impressões da mesma
 * carta, da mais antiga para a mais nova. O jogo marca as artes especiais e promocionais com `more.alt`.
 */
export function mainPrint(list: Card[]): Card {
  const plain = list.filter((c) => !c.more?.alt)
  const from = plain.length ? plain : list
  return from.find((c) => c.packId === from[from.length - 1].packId)!
}

const PT = new Map<string, string>()
/** Texto oficial em português de uma carta, achado pelo texto em inglês (as bandeiras da janela da carta trocam entre os dois). */
export const setCardPt = (en: string, pt: string) => void PT.set(en, pt)
export const cardPt = (en: string) => PT.get(en)
