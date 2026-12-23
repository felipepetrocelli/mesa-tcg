/** Desafios entre amigos: a conferência da mesa e a montagem a partir do que o jogador pôs na tela. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import type { Card } from '../../src/features/decks/cards'
import type { Daily, DailySide } from '../../src/features/game/daily'
import { checkPuzzle } from '../../src/features/game/puzzleCheck'
import type { Cards } from '../../src/features/game/sim'
import { cleanBoard } from '../../shared/challenge'
import { boardOf, EMPTY_DRAFT, FILLER, missing, type Draft } from '../../src/features/challenges/draft'

const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'))
const texts: Record<string, [string | null, string | null]> = read('../fixtures/effects.json')
const byId = new Map<string, Card>(Object.entries(read('../fixtures/deckCards.json') as Record<string, Card>).map(([id, c]) => [id, { ...c, id, baseId: id }]))
const effects = new Map<string, string | null>()
for (const id of byId.keys()) {
  effects.set(id, texts[id]?.[0] ?? null)
  if (texts[id]?.[1]) effects.set(`trigger:${id}`, texts[id][1])
}
const x: Cards = { byId, effects }
/** Líder de 5000 sem nada que atrapalhe a defesa. */
const PLAIN = [...byId.values()].find((c) => c.category === 'Leader' && c.power === 5000 && !/instead|Opponent's Turn|Opponent's Attack|Blocker/.test(effects.get(c.id) ?? ''))!.id
const board = (don: number, opp: Partial<DailySide> = {}): Daily => ({ level: 1, turn: 5, me: { leader: 'OP13-001', hand: [], life: [], deck: `${FILLER}x20`, don }, opp: { leader: PLAIN, hand: [], life: [], deck: `${FILLER}x20`, don: 0, ...opp } })

test('conferir a mesa: com solução, sem solução e carta que não serve', () => {
  assert.equal(checkPuzzle(x, board(0), 5000).kind, 'ok')
  assert.deepEqual(checkPuzzle(x, board(0, { life: [FILLER] }), 5000), { kind: 'none' })
  const tricky = [...byId.keys()].find((id) => byId.get(id)!.category === 'Character' && effects.get(id)?.includes("[On Your Opponent's Attack]"))!
  assert.deepEqual(checkPuzzle(x, board(5, { chars: [tricky] }), 5000), { kind: 'tricky', ids: [tricky] })
})

test('todos os desafios do dia passam na conferência usada nos desafios dos amigos', () => {
  const list = read('../../src/data/dailyPuzzles.json') as Daily[]
  // Amostra: a lista inteira já é conferida em daily.test.ts.
  const bad = list.flatMap((d, i) => (i % 10 === 0 && checkPuzzle(x, d, 60_000).kind !== 'ok' ? [i + 1] : []))
  assert.deepEqual(bad, [])
})

test('rascunho: diz o que falta e vira uma mesa que o servidor aceita', () => {
  assert.match(missing(EMPTY_DRAFT, byId)!, /seu Líder/)
  const d: Draft = { ...EMPTY_DRAFT, title: 'x', me: { ...EMPTY_DRAFT.me, leader: ['OP13-001'], chars: [`${FILLER}*`], don: 1, lifeN: 2 }, opp: { ...EMPTY_DRAFT.opp, leader: ['OP13-001'], trash: [FILLER, FILLER] } }
  assert.equal(missing(d, byId), null)
  const b = boardOf(d)
  assert.deepEqual(b, { level: 1, turn: 3, me: { leader: 'OP13-001', chars: [`${FILLER}*`], hand: [], life: [FILLER, FILLER], deck: `${FILLER}x20`, don: 1 }, opp: { leader: 'OP13-001', hand: [], life: [], trash: `${FILLER}x2`, deck: `${FILLER}x20`, don: 0 } })
  assert.deepEqual(cleanBoard(JSON.parse(JSON.stringify(b))), b)
})
