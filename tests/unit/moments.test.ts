import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addLife, bestShot, duration, myShots, trim, type Moment } from '../../src/features/summary/moments.ts'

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

test('stories: só fotos da minha mesa; sugere o último golpe no oponente e, sem ele, o fim', () => {
  const pic = new Blob(['x'])
  const at = (n: number, m: Partial<Moment>): Moment => ({ at: n, turn: n, kind: 'turn', mine: pic, opp: pic, ...m })
  const hit = at(2, { kind: 'life', life: [{ who: 'opp', from: 2, to: 1 }] })
  const list = [at(1, { kind: 'start' }), hit, at(3, { kind: 'life', life: [{ who: 'me', from: 2, to: 1 }] }), at(4, { mine: undefined }), at(5, { kind: 'end' })]
  const mine = myShots(list)
  assert.deepEqual(mine.map((m) => m.at), [1, 2, 3, 5])
  assert.ok(mine.every((m) => !m.opp), 'a mesa do oponente foi junto')
  assert.equal(bestShot(mine)?.at, 2)
  assert.equal(bestShot(mine.filter((m) => m.at !== 2))?.at, 5)
  assert.equal(bestShot([]), undefined)
})

test('prêmios e pontos: o golpe é de quem mexe no próprio contador', () => {
  const took = addLife([], { who: 'me', from: 4, to: 2 }, 0, 5).list
  assert.equal(took.length, 1)
  assert.equal(bestShot([...took, { at: 9, turn: 6, kind: 'end' }], 'me')?.at, 0)
  assert.equal(bestShot([...took, { at: 9, turn: 6, kind: 'end' }])?.at, 9)
  // Pontos sobem; tirar um ponto na hora desfaz o momento.
  const one = addLife([], { who: 'me', from: 0, to: 1 }, 0, 2, true).list
  assert.equal(one.length, 1)
  assert.deepEqual(addLife(one, { who: 'me', from: 1, to: 0 }, 1000, 2, true).list, [])
  assert.deepEqual(addLife([], { who: 'me', from: 3, to: 2 }, 0, 2, true).list, [])
})
