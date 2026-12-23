import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rankMeta, rateOf, summarizeMeta, worstFoes, type MetaRow } from '../../shared/meta.ts'

const rows: MetaRow[] = [['A', 'B', 8], ['B', 'A', 2], ['C', 'A', 4], ['A', 'C', 1], ['A', 'A', 5], ['D', 'A', 1]]

test('meta: soma os dois lados e deixa o confronto espelho fora da taxa', () => {
  const by = Object.fromEntries(summarizeMeta(rows).map((l) => [l.id, l]))
  assert.deepEqual([by.A.wins, by.A.losses, by.A.mirror], [9, 7, 5])
  assert.deepEqual([by.B.wins, by.B.losses], [2, 8])
  assert.deepEqual(by.A.foes[0], { id: 'B', wins: 8, losses: 2 })
  assert.equal(rateOf(by.B), 0.2)
})

test('meta: ordena pela taxa, separa quem tem poucas partidas e acha contra quem perde', () => {
  const list = summarizeMeta(rows)
  const { ranked, few } = rankMeta(list)
  assert.deepEqual([ranked.map((l) => l.id), few.map((l) => l.id)], [['A', 'B'], ['C', 'D']])
  // D venceu A só uma vez: pouco para dizer que A perde dele.
  assert.deepEqual(worstFoes(ranked[0]).map((f) => f.id), ['C'])
})
