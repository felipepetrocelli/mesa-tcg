import { test } from 'node:test'
import assert from 'node:assert/strict'
import { awaitsNext, gameEnded, mergeSeries, newSeries, nextGame, picksFirst, readSeries, recordGame, seriesDone, seriesFrom, seriesWinner, SINGLE, toBest3 } from '../../shared/series.ts'
import { addBot, botOf, createTourney, reportGames, setResult, standings, type Tourney } from '../../src/features/tourney/tourney.ts'

test('melhor de 3: 2 × 1, com o perdedor escolhendo quem começa', () => {
  let s = newSeries(SINGLE, 3)
  assert.equal(picksFirst(s), null)
  s = recordGame(s, 0)
  assert.deepEqual([s.w, gameEnded(s), awaitsNext(s), seriesDone(s)], [[1, 0], true, true, false])
  // O mesmo fim de jogo avisado duas vezes não conta de novo.
  assert.equal(recordGame(s, 0), s)
  s = nextGame(s)
  assert.deepEqual([s.game, picksFirst(s)], [2, 1])
  s = nextGame(recordGame(s, 1))
  assert.deepEqual([s.w, s.game, picksFirst(s)], [[1, 1], 3, 0])
  s = recordGame(s, 1)
  assert.deepEqual([seriesDone(s), seriesWinner(s), awaitsNext(s), nextGame(s) === s], [true, 1, false, true])
})

test('melhor de 3: 2 × 0 acaba sem o jogo 3', () => {
  const s = recordGame(nextGame(recordGame(newSeries(SINGLE, 3), 1)), 1)
  assert.deepEqual([seriesWinner(s), s.w], [1, [0, 2]])
})

test('partida única que vira melhor de 3 vale como jogo 1; série que acabou recomeça do zero', () => {
  const one = recordGame(SINGLE, 0)
  assert.equal(seriesDone(one), true)
  const three = toBest3(one)
  assert.deepEqual([three.best, three.w, awaitsNext(three)], [3, [1, 0], true])
  const over = recordGame(nextGame(three), 0)
  assert.deepEqual([toBest3(over).w, toBest3(over).game], [[0, 0], 1])
})

test('reconexão: os dois lados chegam à mesma série', () => {
  const a = newSeries(SINGLE, 3), b = recordGame(a, 0), c = nextGame(b)
  for (const [x, y, want] of [[a, b, b], [b, c, c], [SINGLE, c, c], [c, newSeries(c, 1), newSeries(c, 1)]] as const) {
    assert.deepEqual(mergeSeries(x, y, true), want)
    assert.deepEqual(mergeSeries(y, x, false), want)
  }
  const h = recordGame(a, 0), g = recordGame(a, 1)
  assert.deepEqual([mergeSeries(h, g, true), mergeSeries(g, h, false)], [h, h])
})

test('mensagem estranha é ignorada', () => {
  const s = recordGame(newSeries(SINGLE, 3), 0)
  assert.deepEqual(readSeries(JSON.parse(JSON.stringify(s))), s)
  for (const bad of [null, {}, { ...s, best: 5 }, { ...s, w: [3, 0] }, { ...s, w: [1] }, { ...s, game: 4 }, { ...s, w: [0, 0], game: 3 }]) assert.equal(readSeries(bad), null)
})

const four = (): Tourney => ({ ...createTourney('T', ['A', 'B', 'C', 'D'], 'ko'), best: 3 })

test('torneio melhor de 3: o jogo entra no placar e a rodada só anda com a série decidida', () => {
  let t = four()
  const { a, b } = t.rounds[0][0]
  t = reportGames(t, 0, 0, [1, 0])
  assert.deepEqual([t.rounds[0][0].g, t.rounds[0][0].w], [[1, 0], null])
  assert.deepEqual(seriesFrom(t.rounds[0][0].g!), { n: 1, best: 3, w: [1, 0], last: 0, game: 2 })
  // Os dois apps mandam o mesmo jogo, e um pode chegar atrasado.
  t = reportGames(reportGames(t, 0, 0, [1, 1]), 0, 0, [1, 0])
  assert.deepEqual(t.rounds[0][0].g, [1, 1])
  t = reportGames(t, 0, 0, [1, 2])
  assert.equal(t.rounds[0][0].w, b)
  assert.equal(reportGames(t, 0, 0, [2, 1]).rounds[0][0].w, b)
  assert.equal(t.rounds.length, 1)
  t = reportGames(t, 0, 1, [2, 0])
  assert.equal(t.rounds.length, 2)
  assert.deepEqual(standings(t).find((x) => x.i === a)?.games, [1, 2])
})

test('torneio melhor de 3: desfazer apaga os jogos; robô contra robô termina com placar válido', () => {
  let t = reportGames(four(), 0, 0, [2, 1])
  t = setResult(t, 0, 0, null)
  assert.deepEqual([t.rounds[0][0].w, t.rounds[0][0].g], [null, undefined])
  let l: Tourney = { name: 'R', format: 'rr', players: [], pids: [], rounds: [], maxRounds: 0, created: 0, status: 'lobby', best: 3 }
  for (let i = 0; i < 4; i++) l = addBot(l, null, 'normal')
  const made = { ...createTourney('R', l.players, 'rr'), pids: l.pids, bots: l.bots, best: 3 as const }
  assert.ok(botOf(made, 0))
  const done = setResult(made, 0, 0, null)
  for (const m of done.rounds.flat()) if (m.b !== null) assert.equal(Math.max(...m.g!), 2), assert.equal(m.g![0] === 2 ? m.a : m.b, m.w)
})
