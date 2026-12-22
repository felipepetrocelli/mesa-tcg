import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copiesOf, drawOdds, drawsBy, mulliganOdds, pct } from '../../src/features/decks/handOdds.ts'

const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`)

test('mão inicial: 4 cópias em 50 cartas, sem e com mulligan', () => {
  const miss = (46 * 45 * 44 * 43 * 42) / (50 * 49 * 48 * 47 * 46)
  near(drawOdds(50, [4], 5, 'any'), 1 - miss)
  near(mulliganOdds(50, [4], 0, 'any'), 1 - miss * miss)
  assert.equal(pct(1 - miss), '35%')
  assert.equal(pct(1 - miss * miss), '58%')
})

test('mão inicial: duas cartas, uma delas ou as duas', () => {
  near(drawOdds(50, [4, 3], 5, 'any'), drawOdds(50, [7], 5, 'any'))
  // P(A e B) = P(A) + P(B) − P(A ou B)
  near(drawOdds(50, [4, 3], 5, 'all'), drawOdds(50, [4], 5, 'any') + drawOdds(50, [3], 5, 'any') - drawOdds(50, [7], 5, 'any'))
  near(drawOdds(50, [4, 4, 4, 4, 4, 4], 5, 'all'), 0)
})

test('mão inicial: a conta bate com 200 mil partidas sorteadas', () => {
  let seed = 7
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const deck = Array.from({ length: 50 }, (_, i) => (i < 4 ? 'A' : i < 8 ? 'B' : 'x'))
  const deal = (n: number) => {
    for (let i = 0; i < n; i++) {
      const j = i + Math.floor(rnd() * (50 - i))
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    return deck.slice(0, n)
  }
  const both = (h: string[]) => h.includes('A') && h.includes('B')
  let ok = 0
  const N = 200_000
  for (let i = 0; i < N; i++) if (both(deal(5)) || both(deal(8))) ok++
  near(ok / N, mulliganOdds(50, [4, 4], 3, 'all'), 0.005)
})

test('mão inicial: compras por turno, artes alternativas e limites', () => {
  assert.deepEqual([drawsBy(1, true), drawsBy(1, false), drawsBy(3, true)], [0, 1, 2])
  assert.deepEqual(copiesOf({ 'OP01-016': 2, 'OP01-016_p1': 2, 'OP01-017': 1 }), { 'OP01-016': 4, 'OP01-017': 1 })
  near(drawOdds(5, [1], 5, 'any'), 1)
  near(drawOdds(6, [6], 9, 'any'), 1)
  assert.equal(drawOdds(50, [], 5, 'any'), 0)
  assert.deepEqual([pct(0), pct(0.004), pct(0.995), pct(1)], ['0%', '<1%', '>99%', '100%'])
})
