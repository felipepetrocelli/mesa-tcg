import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leagueTable, pairGames } from '../../shared/league.ts'

const table = (members: string[], pairs: [string, string, number][]) => leagueTable({ members, pairs }).map((r) => [r.pos, r.user, r.points, r.wins, r.losses])

test('liga: vitória vale 3, derrota vale 1, quem não jogou fica com 0', () => {
  assert.deepEqual(table(['ana', 'beto', 'caio'], [['beto', 'ana', 2], ['ana', 'beto', 1]]), [[1, 'ana', 7, 2, 1], [2, 'beto', 5, 1, 2], [3, 'caio', 0, 0, 0]])
})

test('liga: mesma pontuação, mais vitórias na frente; depois, confronto direto', () => {
  // ana: 1 vitória (3); beto: 3 derrotas (3).
  assert.deepEqual(table(['beto', 'ana', 'caio'], [['caio', 'ana', 1], ['beto', 'caio', 3]]).map((r) => r.slice(0, 3)), [[1, 'caio', 10], [2, 'ana', 3], [3, 'beto', 3]])
  // caio e ana: 1 vitória e 1 derrota; caio venceu ana.
  assert.deepEqual(table(['ana', 'beto', 'caio', 'duda'], [['ana', 'caio', 1], ['duda', 'ana', 1], ['caio', 'beto', 1]]).map((r) => r.slice(0, 2)), [[1, 'caio'], [2, 'ana'], [3, 'beto'], [4, 'duda']])
})

test('liga: empate total divide a posição e a próxima pula', () => {
  assert.deepEqual(table(['caio', 'ana', 'beto'], [['ana', 'beto', 1], ['beto', 'ana', 1]]).map((r) => r.slice(0, 2)), [[1, 'ana'], [1, 'beto'], [3, 'caio']])
  assert.equal(pairGames({ pairs: [['a', 'b', 2], ['b', 'a', 1], ['a', 'c', 5]] }, 'b', 'a'), 3)
})
