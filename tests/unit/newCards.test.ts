import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Card } from '../../src/features/decks/cards.ts'
import { applySwaps, cardSets, copyName, leaderCond, setLabel, suggestSwaps, unseenSets } from '../../src/features/decks/newCards.ts'

const card = (id: string, p: Partial<Card> = {}): Card => ({
  id, baseId: id.split('_')[0], name: id, category: 'Character', colors: ['Red'], cost: 3, power: 4000, counter: 1000, rarity: 'Common',
  types: ['Alabasta'], keywords: [], packId: id.split('-')[0], img: '', effect: null, trigger: null, ...p,
})
const leader = card('OP01-001', { name: 'Vivi', category: 'Leader', cost: 5, power: 5000, counter: null, effect: 'When your {Alabasta} type Character is K.O.\'d, draw 1 card.' })
const map = (...c: Card[]) => new Map(c.map((x) => [x.id, x]))
const weak = card('OP01-010', { types: ['Navy'], counter: null, power: 3000 })
const good = card('OP01-011', { counter: 2000 })
const deck = { leader: leader.id, cards: { [weak.id]: 4, [good.id]: 4 } }

test('coleções: promocional e arte alternativa ficam de fora, a mais nova vem primeiro', () => {
  const sets = cardSets([card('OP09-001'), card('OP19-001'), card('OP19-001_p1'), card('P-001'), card('EB06-001')])
  assert.deepEqual(sets.map((s) => [s.code, s.cards.length]), [['OP19', 1], ['OP09', 1], ['EB06', 1]])
  assert.equal(setLabel('OP19'), 'OP-19')
})

test('aviso: só coleção que saiu depois, uma vez, e de novo se ela crescer muito', () => {
  const many = (set: string, n: number) => Array.from({ length: n }, (_, i) => card(`${set}-${String(i + 1).padStart(3, '0')}`))
  const sets = cardSets([...many('OP18', 5), ...many('OP19', 30)])
  assert.deepEqual(unseenSets(sets, {}).map((s) => s.code), ['OP19'])
  assert.deepEqual(unseenSets(sets, { OP19: 30 }), [])
  assert.deepEqual(unseenSets(sets, { OP19: 10 }).map((s) => s.code), ['OP19'])
})

test('troca: sai a carta que menos combina e entra a do tipo do líder', () => {
  const fresh = card('OP19-002', { name: 'Koza' })
  const [s, ...rest] = suggestSwaps({ deck, fresh: [fresh], byId: map(leader, weak, good, fresh) })
  assert.equal(rest.length, 0)
  assert.deepEqual([s.out.id, s.in.id, s.n], [weak.id, fresh.id, 4])
  assert.ok(s.why.includes('+1000 de counter'))
  const after = applySwaps(deck.cards, [s])
  assert.deepEqual(after, { [good.id]: 4, [fresh.id]: 4 })
  assert.deepEqual(deck.cards, { [weak.id]: 4, [good.id]: 4 }, 'o deck original não muda')
})

test('troca: não sugere outra cor, líder errado, carta proibida nem a que já está no deck', () => {
  const blue = card('OP19-003', { colors: ['Blue'] })
  const other = card('OP19-004', { effect: 'If your Leader has the {Navy} type, draw 1 card.' })
  const banned = card('OP19-005')
  const have = card('OP19-006')
  const run = (f: Card, d = deck) => suggestSwaps({ deck: d, fresh: [f], byId: map(leader, weak, good, f), issue: (id) => (id === banned.id ? 'Proibida' : null) })
  for (const c of [blue, other, banned]) assert.deepEqual(run(c), [], c.id)
  assert.deepEqual(run(have, { ...deck, cards: { ...deck.cards, [have.id]: 1 } }), [])
  assert.equal(leaderCond(other.effect!, leader), false)
  assert.equal(leaderCond('If your Leader has the {Navy} or {Alabasta} type, draw 1 card.', leader), true)
  assert.equal(leaderCond('Your Leader gains +1000 power.', leader), null)
})

test('troca: carta do meta não sai para entrar carta fora do meta; só saem as cópias a mais', () => {
  const fresh = card('OP19-002')
  const byId = map(leader, weak, good, fresh)
  assert.deepEqual(suggestSwaps({ deck, fresh: [fresh], byId, meta: new Map([[weak.id, 4], [good.id, 4]]) }), [])
  const [s] = suggestSwaps({ deck, fresh: [fresh], byId, meta: new Map([[weak.id, 1], [good.id, 4], [fresh.id, 4]]) })
  assert.deepEqual([s.out.id, s.n], [weak.id, 3])
})

test('nome da cópia: cabe em 40 letras e nunca repete', () => {
  assert.equal(copyName('Vivi', 'OP-19', []), 'Vivi (OP-19)')
  assert.equal(copyName('Vivi', 'OP-19', [{ name: 'vivi (op-19)' }]), 'Vivi (OP-19 2)')
  const long = 'x'.repeat(40)
  assert.equal(copyName(long, 'OP-19', [{ name: long }]).length, 40)
})

test('outros jogos: coleção sem data conhecida nunca é novidade', () => {
  const now = Date.parse('2026-12-30')
  const s = (code: string, date: string) => ({ code, packId: code, cards: [], date })
  assert.deepEqual(unseenSets([s('NOVA', '2026-12-03'), s('ANTIGA', '2020-01-01'), s('SEMDATA', ''), s('FUTURA', '2027-03-19')], {}, now).map((x) => x.code), ['NOVA'])
})
