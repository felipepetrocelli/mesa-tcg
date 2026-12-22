import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeTrain, nextFirst, pct, rowsOf, setupMatchup, summarize, trainedMatchups } from '../../src/features/game/training.ts'
import type { StatRow } from '../../src/features/profile/stats.ts'

const row = (id: number, x: Partial<StatRow> = {}): StatRow => ({ id: `m${id}`, at: id, kind: 'robo', deck: 'Luffy', leader: 'ST01-001', oppDeck: 'Kaido', oppLeader: 'ST04-001', result: 'win', turns: 8, train: true, level: 'normal', first: true, ...x })
const deck = (name: string, leader: string) => ({ name, leader, cards: {}, updated: 0 })
const setup = { mine: deck('Luffy', 'ST01-001'), foe: deck('Kaido', 'ST04-001'), level: 'normal' as const }

test('taxa do confronto: só as partidas de treino, com os mesmos decks e nível', () => {
  const rows = [row(1), row(2, { result: 'loss', first: false, turns: 10 }), row(3), row(4, { train: undefined }), row(5, { level: 'hard' }), row(6, { oppDeck: 'Zoro' }), row(7, { deck: 'Kaido', leader: 'ST04-001', oppDeck: 'Luffy', oppLeader: 'ST01-001' })]
  const mine = rowsOf(rows, setupMatchup(setup))
  assert.deepEqual(mine.map((r) => r.id), ['m3', 'm2', 'm1'])
  const s = summarize(mine)
  assert.equal(pct(s), 67)
  assert.deepEqual([s.games, s.wins, s.first, s.second], [3, 2, { games: 2, wins: 2 }, { games: 1, wins: 0 }])
  assert.deepEqual(s.last, ['win', 'loss', 'win'])
  assert.equal(s.turns.toFixed(2), '8.67')
  assert.deepEqual(trainedMatchups(rows).map((m) => m.sum.games), [1, 1, 1, 3], 'do confronto mais recente para o mais antigo')
})

test('sem partidas: taxa zero, sem dividir por zero', () => {
  const s = summarize([])
  assert.deepEqual([s.games, pct(s), s.turns], [0, 0, 0])
})

test('quem começa: alterna com a última partida, sorteia ou fica fixo', () => {
  assert.equal(nextFirst('alt', []), 0)
  assert.equal(nextFirst('alt', [row(2), row(1, { first: false })]), 1)
  assert.equal(nextFirst('alt', [row(2, { first: false })]), 0)
  assert.equal(nextFirst('me', [row(1)]), 0)
  assert.equal(nextFirst('bot', []), 1)
  assert.deepEqual([nextFirst('draw', [], () => 0.2), nextFirst('draw', [], () => 0.8)], [0, 1])
})

test('treino na conta: junta aparelhos, respeita o que foi zerado e não mistura contas', () => {
  const g = (id: string, at: number) => ({ id, at, deck: 'A', oppDeck: 'B', result: 'win' as const, turns: 5, level: 'normal' as const, first: true })
  const row = (id: string, at: number, over = {}): StatRow => ({ ...g(id, at), kind: 'robo', train: true, ...over })
  const local = [row('nova', 9), row('subiu', 8, { acc: 'ana' }), row('zerada', 7, { acc: 'ana' }), row('do-beto', 6, { acc: 'beto' }), row('mandada', 5), { ...row('comum', 4), train: undefined }]
  const out = mergeTrain(local, [g('de-fora', 8.5), g('subiu', 8), g('mandada', 5)], 'ana', new Set(['mandada']))
  assert.deepEqual(out.map((r) => [r.id, !!r.train, r.acc]), [
    ['nova', true, undefined], // entrou enquanto o pedido ia: sobe no próximo
    ['de-fora', true, 'ana'],
    ['subiu', true, 'ana'],
    ['zerada', false, undefined],
    ['do-beto', true, 'beto'],
    ['mandada', true, 'ana'],
    ['comum', false, undefined],
  ])
})
