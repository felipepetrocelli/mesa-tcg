import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Card } from '../../src/features/decks/cards'
import { analyze, winChance } from '../../src/features/game/analysis'
import type { Frame } from '../../src/features/game/frames'
import type { Match } from '../../src/features/game/history'
import type { PublicBoard } from '../../src/features/game/virtual'

const byId = new Map<string, Card>([
  ['Z', { id: 'Z', name: 'Zoro', category: 'Character', power: 6000 } as Card],
  ['N', { id: 'N', name: 'Nami', category: 'Character', power: 2000 } as Card],
])
const board = (o: Partial<PublicBoard> = {}): PublicBoard => ({ deckName: 'd', leader: null, chars: [], stage: null, trash: [], lifeCount: 5, handCount: 5, deckCount: 40, donDeck: 8, donActive: 0, donRested: 0, revealed: null, started: true, ...o })
const Z = { uid: 'z1', id: 'Z' }
const N = { uid: 'n1', id: 'N' }
const match = (frames: Frame[], o: Partial<Match> = {}): Match => ({ id: 'm', at: 0, upd: 0, kind: 'online', me: { name: 'Ana', deck: '' }, opp: { name: 'Beto', deck: '' }, result: null, turns: 9, frames, log: [], ...o })
const f = (t: number, a: Partial<PublicBoard>, b: Partial<PublicBoard>, w?: 'a' | 'b'): Frame => ({ t, a: board(a), b: board(b), h: [], n: 0, ...(w ? { w } : {}) })

/** Turno 4 (Beto) é o decisivo: derruba o Zoro e tira 3 vidas. */
const game = (w = true): Frame[] => {
  const o = (x: 'a' | 'b') => (w ? x : undefined)
  return [
    f(1, { donActive: 1, donDeck: 9 }, { donDeck: 10 }, o('a')),
    f(2, { donRested: 1, donDeck: 9 }, { donDeck: 8, deckCount: 39, chars: [N] }, o('b')),
    f(3, { donDeck: 7, deckCount: 39, chars: [Z] }, { donDeck: 8, deckCount: 39, chars: [N] }, o('a')),
    f(4, { donDeck: 7, deckCount: 39, chars: [Z] }, { donDeck: 6, deckCount: 38, chars: [N] }, o('b')),
    f(4, { donDeck: 7, deckCount: 39, chars: [], trash: [Z], lifeCount: 2, handCount: 2 }, { donDeck: 6, deckCount: 38, chars: [N], donActive: 3 }, o('b')),
    f(5, { donDeck: 5, deckCount: 38, trash: [Z], lifeCount: 2, handCount: 2 }, { donDeck: 6, deckCount: 38, chars: [N] }, o('a')),
  ]
}

test('chance de vitória sobe com mais vida, mão e campo, do começo ao fim da partida', () => {
  for (let t = 1; t <= 20; t++) {
    const base = winChance(board(), board(), t, byId)
    for (const better of [{ lifeCount: 6 }, { handCount: 6 }, { chars: [Z] }]) {
      assert.ok(winChance(board(better), board(), t, byId) > base, `turno ${t}`)
      assert.ok(winChance(board(), board(better), t, byId) < base, `turno ${t}`)
    }
  }
})

test('aponta o turno decisivo e explica o que aconteceu', () => {
  const r = analyze(match(game()), byId)!
  assert.deepEqual(r.turns.map((x) => x.who), ['a', 'b', 'a', 'b', 'a'])
  const big = [...r.key].sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before))[0]
  assert.equal(big.t, 4)
  assert.ok(big.after < big.before)
  assert.equal(big.from, 3)
  assert.equal(big.to, 4)
  assert.ok(big.facts.includes('Ana perdeu 3 vidas (de 5 para 2)'))
  assert.ok(big.facts.includes('Ana perdeu do campo: Zoro'))
  assert.ok(big.facts.includes('Beto terminou com 3 DON!! sem usar'))
})

test('partida antiga, sem a marca de quem joga: descobre pelo tabuleiro', () => {
  assert.deepEqual(analyze(match(game(false)), byId)!.turns, analyze(match(game()), byId)!.turns)
})

test('último turno termina em 100% ou 0% conforme o resultado', () => {
  const lost = analyze(match(game(), { result: 'loss' }), byId)!.turns.at(-1)!
  assert.equal(lost.after, 0)
  assert.equal(lost.title, 'Beto fechou a partida')
  assert.equal(analyze(match(game(), { result: 'win' }), byId)!.turns.at(-1)!.after, 1)
})

test('desfazer até um turno anterior descarta o caminho abandonado', () => {
  const g = game()
  const r = analyze(match([...g, f(3, { donDeck: 7, deckCount: 39 }, { donDeck: 8, deckCount: 39 }, 'a')]), byId)!
  assert.deepEqual(r.turns.map((x) => x.t), [1, 2, 3])
})

test('sem os dois tabuleiros digitais não há análise', () => {
  assert.equal(analyze(match(game().map((x) => ({ ...x, b: null }))), byId), null)
  assert.equal(analyze(match([]), byId), null)
})

test('guarda a situação no fim do turno para explicar a chance', () => {
  assert.deepEqual(analyze(match(game()), byId)!.turns[3].state, { life: [2, 5], hand: [2, 5], field: [0, 2] })
})
