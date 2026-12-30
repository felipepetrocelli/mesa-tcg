import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addLife, duration, trim, type Moment } from '../../src/features/summary/moments.ts'

const S = 1000
test('dano: cliques seguidos viram um momento, e clique desfeito não conta', () => {
  const one = addLife([], { who: 'opp', from: 5, to: 4 }, 100 * S, 3)
  assert.ok(one.add)
  const two = addLife(one.list, { who: 'opp', from: 4, to: 3 }, 102 * S, 3)
  assert.equal(two.add, null)
  assert.deepEqual(two.list[0].life, [{ who: 'opp', from: 5, to: 3 }])
  assert.deepEqual(addLife(one.list, { who: 'opp', from: 4, to: 5 }, 101 * S, 3).list, [])
  // Outro golpe, mais tarde ou em outro turno.
  assert.equal(addLife(one.list, { who: 'opp', from: 4, to: 3 }, 120 * S, 3).list.length, 2)
  assert.equal(addLife(one.list, { who: 'opp', from: 4, to: 3 }, 101 * S, 4).list.length, 2)
  // Ganhar Vida não é momento.
  assert.equal(addLife([], { who: 'me', from: 3, to: 4 }, 0, 5).list.length, 0)
})

test('limite de fotos: ficam o começo, o fim e os danos; as viradas de turno saem primeiro', () => {
  const m = (at: number, kind: Moment['kind'], drop = 1): Moment => ({ at: at * S, turn: at, kind, ...(kind === 'life' && { life: [{ who: 'me', from: 5, to: 5 - drop }] }) })
  const list = [m(1, 'start'), m(2, 'turn'), m(3, 'life'), m(4, 'turn'), m(9, 'life', 2), m(12, 'turn'), m(20, 'end')]
  assert.deepEqual(trim(list, 4).map((x) => x.kind), ['start', 'life', 'life', 'end'])
  assert.deepEqual(trim(list, 3).map((x) => x.at / S), [1, 9, 20])
  assert.equal(trim(list, 7), list)
  assert.equal(trim([m(1, 'start'), m(20, 'end')], 1).length, 2)
})

test('duração', () => {
  assert.deepEqual([20 * S, 48 * 60 * S, 65 * 60 * S].map(duration), ['menos de 1 min', '48 min', '1 h 05 min'])
})
