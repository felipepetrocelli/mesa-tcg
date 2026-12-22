/** Casos que o Felipe relatou na revisão dos efeitos (22/12). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { computeCont } from '../../src/lib/contFx'
import type { Card } from '../../src/lib/cards'
import type { VState } from '../../src/lib/virtual'

const cards: Record<string, [string | null, string | null]> = JSON.parse(fs.readFileSync(new URL('../fixtures/effects.json', import.meta.url), 'utf8'))
const effects = new Map(Object.entries(cards).map(([id, [e]]) => [id, e]))
const card = (id: string, extra: Partial<Card> = {}) => ({ id, name: id, category: 'Character', colors: ['Black'], cost: 6, power: 8000, types: [], ...extra }) as unknown as Card
const state = (ids: string[]): VState => ({ deckName: '', leader: null, chars: ids.map((id, i) => ({ uid: `u${i}`, id })), stage: null, life: [], hand: [], deck: [], trash: [], donDeck: 0, donActive: 0, donRested: 0, mulliganUsed: false, started: true, lastTurnDone: 0 })

test('Loki OP17-119: +12 de custo sempre e +3000 de poder só no turno do oponente', () => {
  const byId = new Map([['OP17-119', card('OP17-119')]])
  const s = state(['OP17-119'])
  const mine = computeCont({ s, opp: null, myTurn: true, byId, effects }).mine.get('u0')
  const opp = computeCont({ s, opp: null, myTurn: false, byId, effects }).mine.get('u0')
  assert.deepEqual([mine?.cost, mine?.power], [12, 0])
  assert.deepEqual([opp?.cost, opp?.power], [12, 3000])
})

test('Desvirar (Líder Nico Robin): só aparecem as cartas viradas que servem', async () => {
  const { canTarget } = await import('../../src/lib/targets')
  const { parseEffect } = await import('../../src/lib/effects')
  const robin = Object.keys(cards).find((id) => /Set up to 1 of your Characters with the <Wisdom> attribute and 6000 power or less as active/.test(cards[id][0] ?? ''))!
  const a = parseEffect(cards[robin][0]).flatMap((g) => g.actions).find((x) => x.kind === 'target' && x.op === 'active')
  assert.ok(a && a.kind === 'target')
  const wis = (id: string, power: number) => card(id, { attributes: ['Wisdom'], power } as Partial<Card>)
  const byId = new Map([['A', wis('A', 5000)], ['B', wis('B', 5000)], ['C', wis('C', 7000)], ['D', card('D', { attributes: ['Strike'], power: 5000 } as Partial<Card>)]])
  const s = state(['A', 'B', 'C', 'D'])
  s.chars = s.chars.map((c) => (c.id === 'A' ? c : { ...c, rested: true }))
  const c = { s, opp: null, myTurn: true, byId, effects }
  const ok = s.chars.filter((v) => canTarget(a, v, true, { uid: 'L', id: robin }, c)).map((v) => v.id)
  assert.deepEqual(ok, ['B'])
})
