/** Pensa a jogada do robô difícil fora da tela, para a partida não travar. */
import type { Card } from '../decks/cards'
import { searchDefense, searchMove } from './botSearch'
import type { Cards, SimState } from './sim'

export type ThinkMsg = { type: 'cards'; cards: [string, Card][]; effects: [string, string | null][] } | { type: 'move' | 'defense'; id: number; s: SimState; ms: number }

let x: Cards = { byId: new Map(), effects: new Map() }
self.onmessage = (e: MessageEvent<ThinkMsg>) => {
  const m = e.data
  if (m.type === 'cards') {
    x = { byId: new Map(m.cards), effects: new Map(m.effects) }
    return
  }
  let r = null
  try {
    r = m.type === 'move' ? searchMove(x, m.s, { ms: m.ms }) : searchDefense(x, m.s, { ms: m.ms })
  } catch (err) {
    // Sem resposta, a tela usa o robô de regras fixas. O erro aparece no console para os testes.
    console.error('robô difícil:', err)
  }
  self.postMessage({ id: m.id, r })
}
