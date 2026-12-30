import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACHIEVEMENTS, applyMatches, emptyGoals, FIRST_WEEK, liveStreak, missionsOf, visibleAchievements, weekEnd, weekOf, weekState, type GoalMatch } from '../../shared/goals'

const DAY = 86400_000
const T0 = Date.parse(`${FIRST_WEEK}T15:00:00Z`) // segunda-feira, meio-dia em Brasília
let n = 0
const game = (day: number, extra: Partial<GoalMatch> = {}): GoalMatch => ({ id: `p${n++}`, at: T0 + day * DAY, kind: 'robo', won: true, leader: 'OP01-001', turns: 15, level: 'normal', ...extra })
/** Semana cheia: cumpre qualquer combinação de missões. */
const fullWeek = (w: number) =>
  Array.from({ length: 8 }, (_, i) => game(w * 7 + (i % 5), { kind: i % 2 ? 'online' : 'robo', level: i % 2 ? undefined : 'hard', leader: `OP01-00${(i % 3) + 1}` }))

test('a semana vira na segunda-feira à meia-noite de Brasília', () => {
  assert.equal(weekOf(Date.parse('2026-12-28T02:59:00Z')), '2026-12-21')
  assert.equal(weekOf(Date.parse('2026-12-28T03:00:00Z')), '2026-12-28')
  assert.equal(weekEnd('2026-12-21'), Date.parse('2026-12-28T03:00:00Z'))
})

test('ids de missões e conquistas não se repetem e toda semana tem 3 missões', () => {
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length)
  for (let w = 0; w < 60; w++) assert.equal(new Set(missionsOf(weekOf(T0 + w * 7 * DAY)).map((m) => m.id)).size, 3)
})

test('missões cumpridas somem do zero na semana seguinte e contam semanas seguidas', () => {
  let s = emptyGoals()
  for (let w = 0; w < 4; w++) {
    const r = applyMatches(s, fullWeek(w))
    assert.equal(r.news.weekDone, true, `semana ${w}`)
    assert.equal(r.news.missions.length, 3)
    s = r.state
  }
  assert.equal(s.weekStreak, 4)
  assert.ok(s.got.semana4)
  assert.equal(weekState(s, T0 + 28 * DAY).games, 0)
  assert.equal(liveStreak(s, T0 + 28 * DAY), 4)
  assert.equal(liveStreak(s, T0 + 35 * DAY), 0)
  // Pulou uma semana: recomeça do 1.
  s = applyMatches(s, fullWeek(5)).state
  assert.equal(s.weekStreak, 1)
  assert.equal(s.weeks, 5)
})

test('partida repetida, partida relâmpago contra o robô e semana antiga', () => {
  const g = game(8)
  const a = applyMatches(emptyGoals(), [g, g, game(8, { turns: 1 })]).state
  assert.equal(a.games, 1)
  const b = applyMatches(a, [game(0)]).state
  assert.equal(b.games, 2)
  assert.equal(b.week.id, a.week.id)
  assert.equal(b.week.games, 1)
})

test('partidas de antes do lançamento contam para conquistas, não para missões', () => {
  const s = applyMatches(emptyGoals(), Array.from({ length: 10 }, (_, i) => game(-10 - i))).state
  assert.ok(s.got.partida10)
  assert.equal(s.weeks, 0)
  assert.equal(s.week.games, 0)
})

test('sequência de vitórias zera na derrota; arte alternativa é o mesmo líder', () => {
  const s = applyMatches(emptyGoals(), [game(0), game(0, { leader: 'OP01-001_p1' }), game(1, { won: false }), game(2)]).state
  assert.equal(s.best, 2)
  assert.equal(s.streak, 1)
  assert.deepEqual(s.leaders, ['OP01-001'])
})

test('a missão do robô difícil virou vencer online, no mesmo lugar do rodízio', () => {
  assert.equal(missionsOf('2027-01-04')[2].id, 'vencerOnline1')
  const won = applyMatches(emptyGoals(), [game(14, { kind: 'online', level: undefined })]).state
  assert.ok(won.week.done.includes('vencerOnline1'))
})

test('conquista aposentada só aparece para quem já ganhou', () => {
  const none = visibleAchievements(() => false)
  assert.equal(none.length, ACHIEVEMENTS.length - 2)
  assert.ok(none.every((a) => !a.id.startsWith('dificil')))
  assert.ok(visibleAchievements((id) => id === 'dificil1').some((a) => a.id === 'dificil1'))
  assert.equal(visibleAchievements(() => false, true).length, ACHIEVEMENTS.length)
})
