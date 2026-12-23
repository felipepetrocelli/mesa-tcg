import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bestAndWorst, foesOf, myLeaders, type MatchupRow } from '../../shared/matchups.ts'

const rows: MatchupRow[] = [
  ['A', 'X', 4, 1],
  ['B', 'X', 0, 1],
  ['A', 'Y', 1, 3],
  ['A', 'Z', 2, 0], // poucas partidas
  ['B', 'W', 2, 2], // empate: nem ganha mais nem perde mais
  ['B', 'V', 3, 0],
]

test('histórico por Líder: soma os meus Líderes e filtra por um', () => {
  assert.deepEqual(myLeaders(rows), ['A', 'B'])
  assert.deepEqual(foesOf(rows).find((f) => f.id === 'X'), { id: 'X', wins: 4, losses: 2 })
  assert.deepEqual(foesOf(rows, 'B').map((f) => f.id), ['W', 'V', 'X'])
})

test('histórico por Líder: mais ganha e mais perde pedem 3 partidas', () => {
  const { best, worst } = bestAndWorst(foesOf(rows))
  assert.deepEqual(best.map((f) => f.id), ['V', 'X'])
  assert.deepEqual(worst.map((f) => f.id), ['Y'])
})
