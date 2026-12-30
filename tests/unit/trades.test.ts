import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sortFriends, toggleCard, tradeMessage } from '../../src/features/decks/trades.ts'

test('trocas: clicar soma até o que sobra e depois tira', () => {
  const c = { id: 'OP01-016', n: 2, need: 1 }
  let p = toggleCard({ 'P-001': 1 }, c)
  assert.deepEqual(p, { 'P-001': 1, 'OP01-016': 1 })
  p = toggleCard(p, c)
  assert.equal(p['OP01-016'], 2)
  assert.deepEqual(toggleCard(p, c), { 'P-001': 1 })
})

test('trocas: primeiro o amigo com carta para um deck seu, depois quem serve para os dois lados', () => {
  const card = (need: number) => ({ id: 'OP01-016', n: 1, need })
  const f = (user: string, get: number[], give: number[]) => ({ user, marked: true, get: get.map(card), give: give.map(card) })
  const l = [f('nada', [], []), f('so-dele', [0, 0, 0], []), f('dois', [0], [0]), f('deck', [1], [])]
  assert.deepEqual(sortFriends(l).map((x) => x.user), ['deck', 'dois', 'so-dele', 'nada'])
})

test('trocas: mensagem pronta', () => {
  const byId = new Map([['OP01-016', { name: 'Nami' }]])
  assert.equal(tradeMessage('beto', {}, {}, byId), '')
  const m = tradeMessage('beto', { 'OP01-016': 2 }, { 'P-001': 1 }, byId)
  assert.match(m, /beto/)
  assert.match(m, /2x Nami \(OP01-016\)/)
  assert.match(m, /1x \(P-001\)/)
})
