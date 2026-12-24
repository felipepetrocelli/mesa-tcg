/** Aulas por líder: os textos nas duas línguas e as situações (scripts/lesson-boards.ts). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import en from '../../src/data/lessons/en'
import pt from '../../src/data/lessons/pt'
import { PRESET_DECKS } from '../../src/data/presetDecks'
import type { Drills } from '../../src/data/lessons/types'
import type { Card } from '../../src/features/decks/cards'
import { dailyStart, type Daily } from '../../src/features/game/daily'
import { Lethal } from '../../src/features/game/lethal'
import { rootOf } from '../../src/features/game/puzzleCheck'
import type { Cards } from '../../src/features/game/sim'
import { DRILLS, mergeDone, nextDrill, withDone } from '../../src/features/lessons/lessons'

const read = (p: string) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'))
const texts: Record<string, [string | null, string | null]> = read('../fixtures/effects.json')
const byId = new Map<string, Card>(Object.entries(read('../fixtures/deckCards.json') as Record<string, Card>).map(([id, c]) => [id, { ...c, id, baseId: id }]))
const effects = new Map<string, string | null>()
for (const id of byId.keys()) {
  effects.set(id, texts[id]?.[0] ?? null)
  if (texts[id]?.[1]) effects.set(`trigger:${id}`, texts[id][1])
}
const x: Cards = { byId, effects }
const decks = PRESET_DECKS
const drills = read('../../src/data/lessonDrills.json') as Record<string, Drills>
const leaders = decks.map((d) => d.leader).sort()

test('uma aula para cada Líder dos decks prontos, em português e inglês', () => {
  for (const o of [pt, en, drills]) assert.deepEqual(Object.keys(o).sort(), leaders)
  for (const l of leaders) {
    const [a, b] = [pt[l], en[l]]
    assert.equal(a.hard, b.hard, l)
    assert.deepEqual(a.keys.map(([id]) => id), b.keys.map(([id]) => id), l)
    assert.equal(a.care.length, b.care.length, l)
    const deck = decks.find((d) => d.leader === l)!
    for (const [id] of a.keys) assert.ok(deck.cards[id], `${l}: ${id} não está no deck pronto`)
    for (const t of [a, b]) for (const s of [t.style, t.idea, ...t.plan, ...t.keys.map((k) => k[1]), ...t.care, t.why.hand, t.why.turn, ...t.why.win]) assert.ok(s.length > 5, `${l}: texto vazio`)
  }
})

test('as situações usam o deck pronto, mesas completas e uma resposta clara', () => {
  for (const l of leaders) {
    const { hand, turn, win } = drills[l]
    const deck = decks.find((d) => d.leader === l)!
    assert.equal(hand.cards.length, 5, l)
    for (const id of hand.cards) assert.ok(hand.cards.filter((c) => c === id).length <= (deck.cards[id] ?? 0), `${l}: ${id} na mão`)
    assert.ok(Math.abs(hand.keep - hand.swap) >= 0.04, `${l}: mão sem resposta clara`)
    // O texto começa pela resposta, e a resposta é a das partidas simuladas.
    assert.equal(pt[l].why.hand.startsWith('Fique'), hand.keep > hand.swap, l)
    assert.equal(en[l].why.hand.startsWith('Keep'), hand.keep > hand.swap, l)
    assert.equal(turn.opts.length, 3, l)
    const [best, second] = turn.opts.map((o) => o.win).sort((a, b) => b - a)
    assert.ok(best - second >= 0.05, `${l}: jogada sem resposta clara`)
    for (const b of [turn.board, ...win] as Daily[]) {
      assert.equal(b.me.leader.replace('*', ''), l)
      for (const s of dailyStart(b)) {
        const all = [...s.hand, ...s.life, ...s.deck, ...s.trash, ...s.chars, ...(s.stage ? [s.stage] : [])]
        assert.equal(all.length, 50, l)
        assert.deepEqual([...all, s.leader!].filter((c) => !byId.has(c.id)), [], `${l}: carta sem dados`)
      }
    }
  }
})

// Mudou uma regra e uma mesa de aula deixou de ter solução? Aparece aqui.
test('toda mesa de "vença neste turno" tem uma jogada que vence contra qualquer defesa', () => {
  const bad = leaders.flatMap((l) => drills[l].win.flatMap((b, i) => (new Lethal(x, 0, { strict: true, nodes: 60000 }).solve(rootOf(b as Daily)) ? [] : [`${l} ${i + 1}`])))
  assert.deepEqual(bad, [])
})

test('progresso: cada situação conta uma vez, e a próxima é a primeira que falta', () => {
  let l = withDone({}, 'OP01-001', 'hand')
  l = withDone(l, 'OP01-001', 'hand')
  assert.deepEqual(l, { 'OP01-001': ['hand'] })
  assert.deepEqual(mergeDone(l, { 'OP01-001': ['win0', 'hand'], 'OP01-002': ['turn'] }), { 'OP01-001': ['hand', 'win0'], 'OP01-002': ['turn'] })
  assert.equal(nextDrill(['hand'], 'hand'), 'turn')
  assert.equal(nextDrill(['turn', 'win0', 'win1'], 'win1'), 'hand')
  assert.equal(nextDrill([...DRILLS], 'win1'), null)
})
