import type { Card } from './cards'
import { decodeDeckCode, encodeDeckCode } from './deckCode'

export type Deck = { name: string; leader: string | null; cards: Record<string, number>; updated: number; preset?: boolean }

const KEY = 'mesa.decks.v1'

export function loadDecks(): Deck[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}

export function saveDecks(decks: Deck[]) {
  localStorage.setItem(KEY, JSON.stringify(decks))
}

/**
 * Lê uma lista de deck nos formatos comuns:
 * "4xOP01-016", "4 x OP01-016", "4 OP01-016", "OP01-016 x4", "1xOP01-001" (líder).
 */
export function parseDeckList(text: string, byId: Map<string, Card>): { deck: Omit<Deck, 'name' | 'updated'>; unknown: string[] } {
  const cards: Record<string, number> = {}
  let leader: string | null = null
  const unknown: string[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const ID = '([A-Za-z]{1,5}\\d{0,2}-\\d{3}(?:_[a-z0-9]+)?)'
    let n = 1
    let id = ''
    const a = line.match(new RegExp('^(\\d+)\\s*x?\\s*' + ID, 'i'))
    const b = a ? null : line.match(new RegExp(ID + '(?:\\s*x\\s*(\\d+))?', 'i'))
    if (a) {
      n = Number(a[1])
      id = a[2]
    } else if (b) {
      id = b[1]
      n = Number(b[2] ?? 1)
    } else continue
    id = id.toUpperCase().replace(/_([A-Z0-9]+)$/, (_, s: string) => '_' + s.toLowerCase())
    const c = byId.get(id) ?? byId.get(id.split('_')[0])
    if (!c) {
      unknown.push(id)
      continue
    }
    if (c.category === 'Leader' && !leader) {
      leader = c.id
      if (n > 1) cards[c.id] = (cards[c.id] ?? 0) + n - 1
      continue
    }
    cards[c.id] = (cards[c.id] ?? 0) + n
  }
  return { deck: { leader, cards }, unknown }
}

export function deckToText(d: Deck): string {
  const lines = []
  if (d.leader) lines.push(`1x${d.leader}`)
  for (const [id, n] of Object.entries(d.cards)) lines.push(`${n}x${id}`)
  return lines.join('\n')
}

export const deckSize = (d: Pick<Deck, 'cards'>) => Object.values(d.cards).reduce((a, b) => a + b, 0)

const fixId = (id: string) => id.toUpperCase().replace(/_([A-Z0-9]+)$/, (_, x: string) => '_' + x.toLowerCase())

/** Importa um código de deck (ou link com ?d=) ou uma lista de texto. */
export function importDeck(text: string, byId: Map<string, Card>): { deck: Omit<Deck, 'name' | 'updated'>; unknown: string[]; fromCode: boolean } {
  const code = decodeDeckCode(text)
  if (!code) return { ...parseDeckList(text, byId), fromCode: false }
  const cards: Record<string, number> = {}
  const unknown: string[] = []
  const find = (id: string) => byId.get(fixId(id)) ?? byId.get(fixId(id).split('_')[0])
  let leader: string | null = null
  if (code.leader) {
    const c = find(code.leader)
    if (c) leader = c.id
    else unknown.push(code.leader)
  }
  for (const e of code.entries) {
    const c = find(e.code)
    if (!c) {
      unknown.push(e.code)
      continue
    }
    cards[c.id] = (cards[c.id] ?? 0) + e.qty
  }
  return { deck: { leader, cards }, unknown, fromCode: true }
}

export function deckToCode(d: Pick<Deck, 'leader' | 'cards'>): string {
  return encodeDeckCode({ leader: d.leader, entries: Object.entries(d.cards).map(([code, qty]) => ({ code, qty })) })
}
