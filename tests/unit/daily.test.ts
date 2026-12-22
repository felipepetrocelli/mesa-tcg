/** Desafio do dia: a lista publicada (cada mesa tem solução de verdade), o resolvedor e o progresso. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Card } from '../../src/features/decks/cards'
import { dailyNumber, dailyOf, dailyStart, failed, forDay, gaveUp, shareText, solved, type Daily, type DailyLog } from '../../src/features/game/daily'
import { Lethal } from '../../src/features/game/lethal'
import type { Cards, SimState } from '../../src/features/game/sim'

const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'))
const texts: Record<string, [string | null, string | null]> = read('../fixtures/effects.json')
const byId = new Map<string, Card>(Object.entries(read('../fixtures/deckCards.json') as Record<string, Card>).map(([id, c]) => [id, { ...c, id, baseId: id }]))
const effects = new Map<string, string | null>()
for (const id of byId.keys()) {
  effects.set(id, texts[id]?.[0] ?? null)
  if (texts[id]?.[1]) effects.set(`trigger:${id}`, texts[id][1])
}
const x: Cards = { byId, effects }
const list = read('../../src/data/dailyPuzzles.json') as Daily[]
const root = (d: Daily): SimState => ({ p: dailyStart(d), active: 0, turn: d.turn, winner: null, tried: [], battle: null })

test('a lista tem cartas conhecidas, mesas diferentes e lados completos', () => {
  assert.ok(list.length >= 60)
  assert.equal(new Set(list.map((d) => JSON.stringify([d.me, d.opp]))).size, list.length)
  for (const [i, d] of list.entries()) {
    assert.ok(d.turn > 2, `nº ${i + 1}: ninguém ataca no turno ${d.turn}`)
    for (const s of dailyStart(d)) {
      const all = [...s.hand, ...s.life, ...s.deck, ...s.trash, ...s.chars, ...(s.stage ? [s.stage] : [])]
      assert.equal(all.length, 50, `nº ${i + 1}: ${all.length} cartas`)
      assert.equal(new Set([...all, s.leader!].map((c) => c.uid)).size, 51)
      assert.deepEqual([...all, s.leader!].filter((c) => !byId.has(c.id)), [], `nº ${i + 1}: carta sem dados`)
      assert.ok(s.chars.length <= 5 && s.donDeck >= 0)
    }
  }
})

// Trava de segurança: mudou uma regra ou o texto de uma carta e um desafio deixou de ter solução? Aparece aqui.
test('todo desafio tem uma jogada que vence contra qualquer defesa', () => {
  const bad = list.flatMap((d, i) => (new Lethal(x, 0, { strict: true, nodes: 60000 }).solve(root(d)) ? [] : [i + 1]))
  assert.deepEqual(bad, [])
})

const bare = (over: { don: number; life?: string[]; hand?: string[]; chars?: string[]; oppChars?: string[] }): SimState =>
  root({ level: 1, turn: 5, me: { leader: 'OP13-001', chars: over.chars ?? [], hand: [], life: ['OP18-093'], deck: 'OP18-093x40', don: over.don }, opp: { leader: 'OP13-001', chars: over.oppChars ?? [], hand: over.hand ?? [], life: over.life ?? [], deck: 'OP18-093x40', don: 0 } })
test('resolvedor: empate acerta, counter segura, DON!! compensa e bloqueador atrapalha', () => {
  const counter = [...byId.values()].find((c) => c.category === 'Character' && c.counter === 2000 && !effects.get(c.id)?.includes('['))!
  const blocker = [...byId.values()].find((c) => /^\[Blocker\] \([^)]*\)$/.test((effects.get(c.id) ?? '').trim()))
  const wins = (o: Parameters<typeof bare>[0]) => new Lethal(x, 0).wins(bare(o))
  assert.equal(wins({ don: 0 }), true, '5000 contra 5000 sem vida')
  assert.equal(wins({ don: 0, life: [counter.id] }), false, 'um ataque só, com 1 vida')
  assert.equal(wins({ don: 1, hand: [counter.id] }), false, '6000 contra 5000 +2000')
  assert.equal(wins({ don: 2, hand: [counter.id] }), true, '7000 contra 7000')
  if (blocker) assert.equal(wins({ don: 9, oppChars: [blocker.id] }), false, 'bloqueador em pé')
  if (blocker) assert.equal(wins({ don: 0, oppChars: [`${blocker.id}*`] }), true, 'bloqueador descansado')
})

test('o desafio troca à meia-noite de Brasília e dá a volta no fim da lista', () => {
  assert.equal(dailyNumber(Date.parse('2026-12-22T12:00:00-03:00')), 1)
  assert.equal(dailyNumber(Date.parse('2026-12-22T23:59:00-03:00')), 1)
  assert.equal(dailyNumber(Date.parse('2026-12-23T00:01:00-03:00')), 2)
  assert.equal(dailyNumber(Date.parse('2027-03-01T12:00:00-03:00')), 70)
  assert.equal(dailyOf(list, list.length + 1), list[0])
})

test('sequência: soma em dias seguidos, zera ao pular, e ver a solução não conta', () => {
  let l: DailyLog = forDay({ n: 0, tries: 0, streak: 0, last: 0, total: 0 }, 5)
  l = solved(failed(l))
  assert.deepEqual([l.tries, l.streak, l.total, l.solved], [2, 1, 1, true])
  assert.equal(solved(l), l, 'jogar de novo não soma')
  assert.equal(failed(l), l)
  l = solved(forDay(l, 6))
  assert.equal(l.streak, 2)
  assert.match(shareText(l, 'https://x'), /nº 6[\s\S]*1 tentativa · 🔥 2 dias seguidos/)
  assert.equal(solved(gaveUp(forDay(l, 7))).streak, 2)
  assert.equal(forDay(l, 8).streak, 0, 'pulou o dia 7')
  assert.equal(solved(forDay(l, 8)).streak, 1)
})
