import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Card } from '../../src/features/decks/cards.ts'
import { validateDeck } from '../../src/features/game/rules.ts'
import { autoBuild, boosterSets, buildFoe, leadersFor, newRun, openPack, PACKS, poolOf, runDeck, toDeck } from '../../src/features/sealed/sealed.ts'

const card = (id: string, p: Partial<Card> = {}): Card => ({
  id, baseId: id.split('_')[0], name: id, category: 'Character', colors: ['Red'], cost: 3, power: 4000, counter: 1000, rarity: 'Common',
  types: ['Alabasta'], keywords: [], packId: '1', img: '', effect: null, trigger: null, ...p,
})
/** Coleção com as quantidades de uma OP de verdade. */
function fullSet(code: string, packId: string, extra: Partial<Card> = {}): Card[] {
  const out: Card[] = []
  const add = (rarity: string, n: number, p: (i: number) => Partial<Card> = () => ({})) => {
    for (let i = 0; i < n; i++) out.push(card(`${code}-${String(out.length + 1).padStart(3, '0')}`, { rarity, packId, cost: 1 + (i % 9), power: 2000 + 1000 * (i % 8), ...extra, ...p(i) }))
  }
  add('Leader', 6, () => ({ category: 'Leader', cost: 5, power: 5000, counter: null }))
  add('Common', 45, (i) => (i % 5 ? {} : { category: 'Event', power: null, counter: null }))
  if (code.startsWith('OP')) add('Uncommon', 30)
  add('Rare', 26)
  add('SuperRare', 10)
  add('SecretRare', 2)
  return out
}
const lcg = (seed: number) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296
const count = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

test('coleções: só boosters completos, OP antes de EB, mais nova primeiro, e as duas de um booster duplo juntas', () => {
  const all = [...fullSet('EB03', '9'), ...fullSet('OP09', '2'), ...fullSet('OP14', '3'), ...fullSet('EB04', '3').slice(0, 30), ...fullSet('OP19', '4').slice(0, 20), ...fullSet('ST30', '5'), card('OP09-010_p1', { packId: '7' })]
  assert.deepEqual(boosterSets(all).map((s) => s.label), ['OP-14 + EB-04', 'OP-09', 'EB-03'])
  assert.deepEqual(boosterSets(all)[1].alts.size, 0, 'arte de outro produto não sai neste booster')
})

test('booster: 12 cartas sem repetir, ao menos uma rara, e as médias por caixa', () => {
  const all = fullSet('OP09', '2')
  all.push(card(`${all[60].id}_p1`, { packId: '2' }))
  const byId = new Map(all.map((c) => [c.id, c]))
  const [set] = boosterSets(all)
  const rnd = lcg(7), seen: Record<string, number> = {}
  for (let i = 0; i < 2400; i++) {
    const ids = openPack(set, rnd)
    assert.equal(ids.length, 12)
    assert.equal(new Set(ids.map((x) => x.split('_')[0])).size, 12)
    const r = ids.map((x) => byId.get(x)!.rarity)
    assert.ok(r.includes('Rare'))
    for (const x of r) seen[x] = (seen[x] ?? 0) + 1
  }
  // 2400 boosters = 100 caixas: 8 super raras, 1 secreta e 12 Líderes por caixa.
  for (const [r, n] of [['SuperRare', 800], ['SecretRare', 100], ['Leader', 1200]] as const) assert.ok(Math.abs(seen[r] - n) < n * 0.25, `${r}: ${seen[r]}`)
  const eb = boosterSets(fullSet('EB03', '9'))[0]
  assert.equal(openPack(eb, rnd).length, 12, 'coleção sem incomuns')
})

test('montagem automática: 40 cartas do que saiu, dentro das regras, e o robô também', () => {
  const all = fullSet('OP09', '2')
  const byId = new Map(all.map((c) => [c.id, c]))
  for (let seed = 1; seed <= 40; seed++) {
    const run = newRun(boosterSets(all)[0], 1, lcg(seed))
    assert.equal(run.packs.length, PACKS)
    assert.equal(runDeck(run), null, 'sem deck montado não dá para jogar')
    const pool = poolOf(run.packs, byId)
    const [leader] = leadersFor(all, '2')
    const mine = { ...run, leader: leader.id, ...autoBuild(pool, leader, byId) }
    for (const [id, n] of Object.entries(mine.cards)) assert.ok(n <= (pool.get(id) ?? 0), 'carta que não saiu')
    assert.deepEqual(validateDeck(runDeck(mine)!, byId), [])
    const foe = buildFoe(run.foePacks, leadersFor(all, '2'), byId, lcg(seed))
    assert.deepEqual(validateDeck(toDeck(foe, 'Robô'), byId), [])
  }
})

test('regras do selado: qualquer cor e mais de 4 cópias valem; 50 cartas e limite do Líder não', () => {
  const leader = card('OP01-001', { category: 'Leader', colors: ['Green'] })
  const imu = card('OP13-079', { category: 'Leader' })
  const a = card('OP01-010'), ev = card('OP01-011', { category: 'Event', cost: 3 })
  const byId = new Map([leader, imu, a, ev].map((c) => [c.id, c]))
  const deck = (n: number, l = leader.id, extra = {}) => toDeck({ leader: l, cards: { [a.id]: n, ...extra } }, 'x')
  assert.deepEqual(validateDeck(deck(40), byId), [])
  assert.match(validateDeck(deck(50), byId)[0], /exatamente 40/)
  assert.equal(validateDeck({ ...deck(40), sealed: undefined }, byId).length, 3, 'deck comum continua com as regras de sempre')
  assert.match(validateDeck(deck(39, imu.id, { [ev.id]: 1 }), byId)[0], /com este Líder/)
  assert.equal(count(autoBuild(new Map([[a.id, 40], [ev.id, 9]]), imu, byId).cards), 40)
  assert.equal(autoBuild(new Map([[a.id, 40], [ev.id, 9]]), imu, byId).cards[ev.id], undefined, 'a montagem respeita o limite do Líder')
})
