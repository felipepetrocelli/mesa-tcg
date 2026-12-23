/** Pensa a jogada do robô difícil fora da tela, para a partida não travar. */
import type { Card } from '../decks/cards'
import { searchDefense, searchEffect, searchMove, searchTrigger } from './botSearch'
import { advise, type TipAsk } from './advise'
import { puzzleThink, type PuzzleAsk } from './lethal'
import { checkPuzzle } from './puzzleCheck'
import type { Daily } from './daily'
import type { Cards, FxAsk, FxPoint, SimState, TrigPoint } from './sim'

/** O que decidir: jogada do turno, defesa, escolha dentro de um efeito ou usar um [Trigger]. `tip`: a dica do treino, com o motivo. `check`: a mesa criada por um jogador tem solução? */
export type Think = { type: 'move' | 'defense' } | { type: 'effect'; pt: FxPoint; ask: FxAsk } | { type: 'trigger'; pt: TrigPoint } | { type: 'puzzle'; ask: PuzzleAsk } | { type: 'tip'; ask: TipAsk } | { type: 'check'; board: Daily }
export type ThinkMsg = { type: 'cards'; cards: [string, Card][]; effects: [string, string | null][] } | (Think & { id: number; /** null só em `check`, que monta a própria mesa. */ s: SimState | null; ms: number })

function think(m: Think & { s: SimState | null; ms: number }) {
  const o = { ms: m.ms }
  if (m.type === 'check') return checkPuzzle(x, m.board, m.ms)
  if (!m.s) return null
  if (m.type === 'puzzle') return puzzleThink(x, m.s, m.ask, m.ms)
  if (m.type === 'tip') return advise(x, m.s, m.ask, o)
  if (m.type === 'effect') return searchEffect(x, m.s, m.pt, m.ask, o)
  if (m.type === 'trigger') return searchTrigger(x, m.s, m.pt, o)
  return m.type === 'move' ? searchMove(x, m.s, o) : searchDefense(x, m.s, o)
}

let x: Cards = { byId: new Map(), effects: new Map() }
self.onmessage = (e: MessageEvent<ThinkMsg>) => {
  const m = e.data
  if (m.type === 'cards') {
    x = { byId: new Map(m.cards), effects: new Map(m.effects) }
    return
  }
  let r = null
  let fail: { name: string; message: string; stack?: string } | undefined
  try {
    r = think(m)
  } catch (err) {
    // Sem resposta, a tela usa o robô de regras fixas. O erro aparece no console para os testes.
    console.error('robô difícil:', err)
    const { name, message, stack } = err as Error
    fail = { name, message, stack }
  }
  self.postMessage({ id: m.id, r, fail })
}
