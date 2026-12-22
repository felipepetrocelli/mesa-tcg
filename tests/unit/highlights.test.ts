import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Match } from '../../src/features/game/history'
import { canNominate, drama, publicMatch } from '../../src/features/highlights/candidate'

const board = (life: number, hand = 5) => ({ leader: null, chars: [], stage: null, trash: [], lifeCount: life, handCount: hand, deckCount: 30, donDeck: 5, donActive: 0, donRested: 0 })
/** Uma partida em que as vidas (minhas, do oponente) no fim de cada turno são as da lista. */
const match = (lives: [number, number][], result: 'win' | 'loss' = 'win') =>
  ({
    id: 'SALA1-abc', at: 1, upd: 1, kind: 'online', result, turns: lives.length, accs: ['ana', 'beto'],
    me: { name: 'Ana', deck: '' }, opp: { name: 'Beto', deck: '' }, log: [],
    frames: lives.map(([a, b], i) => ({ t: i + 1, a: board(a), h: [], b: board(b), n: 0, w: i % 2 ? 'b' : 'a' })),
  }) as unknown as Match

test('destaques: só partida online, terminada, longa e entre duas contas', () => {
  const m = match([[5, 5], [5, 5], [5, 4], [4, 4], [4, 0]])
  assert.equal(canNominate(m, 'ana'), true)
  for (const [bad, user] of [[m, undefined], [m, 'caio'], [{ ...m, kind: 'robo' }, 'ana'], [{ ...m, result: null }, 'ana'], [{ ...m, turns: 4 }, 'ana'], [{ ...m, accs: undefined }, 'ana'], [{ ...m, accs: ['ana', 'ana'] }, 'ana'], [{ ...m, frames: m.frames.map((f) => ({ ...f, b: null })) }, 'ana']] as [Match, string][])
    assert.equal(canNominate(bad, user), false)
})

test('destaques: virada e trocas de vantagem', () => {
  const none = new Map()
  const back: [number, number][] = [[5, 5], [5, 5], [5, 5], [3, 5], [2, 5], [1, 5], [1, 5], [1, 5], [5, 1], [5, 1], [5, 1], [5, 0]]
  const win = drama(match(back), none)
  assert.ok(win.low < 30, `menor chance ${win.low}`)
  assert.ok(win.swings >= 1)
  // Quem perdeu a mesma partida: o vencedor é o outro, que ficou na frente quase o tempo todo.
  assert.ok(drama(match(back, 'loss'), none).low < 30)
  const flat = drama(match([[5, 5], [5, 4], [5, 3], [5, 2], [5, 1], [5, 0]]), none)
  assert.ok(flat.low > win.low)
  // Ninguém fez nada: só a vez trocou de lado.
  const still = drama(match(Array.from({ length: 12 }, () => [5, 5])), none)
  assert.equal(still.swings, 0)
  assert.ok(still.low > 40, `parada ${still.low}`)
  assert.deepEqual(drama({ ...match([]), frames: [] }, none), { low: 50, swings: 0 })
})

test('destaques: o chat e os apelidos não vão junto e os quadros seguem o registro', () => {
  const m = { ...match([[5, 5], [5, 4]]), opp: { name: 'Zé (SP)', deck: '' }, log: [{ from: 'sistema', text: 'Dados: Ana 1 × 3 Zé (SP).' }, { from: 'eu', text: 'oi', said: true }, { from: 'oponente', text: 'Anabela atacou Ana' }] } as Match
  m.frames[0].n = 2
  m.frames[1].n = 3
  const out = publicMatch(m)
  assert.deepEqual([out.log.map((l) => l.text), out.frames.map((f) => f.n)], [['Dados: ana 1 × 3 beto.', 'Anabela atacou ana'], [1, 2]])
  assert.deepEqual([out.me.name, out.opp.name, 'accs' in out, m.log.length], ['ana', 'beto', false, 3])
})
