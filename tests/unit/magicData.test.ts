import { test } from 'node:test'
import assert from 'node:assert/strict'
import magic, { readCatalog, toMagicDeck, type Raw } from '../../src/games/magic/data.ts'
import { photoUrl } from '../../src/games/magic/index.ts'
import { isCardId } from '../../shared/games.ts'

const sid = (c: string) => c.repeat(32)
const raw: Raw = {
  sets: [['aaa', 'Primeira', '2000-01-01'], ['bbb', 'Segunda', '2020-01-01']],
  rarities: ['common', 'rare'],
  types: ['Instant', 'Basic Land — Mountain', 'Legendary Creature — Goblin', 'Creature — Human // Creature — Horror'],
  cards: [
    ['Zap', '{R}', 1, 0, 'R', 'R', 'lnnllrl', '', 'aa1111111111', 'Raio', 0, 0, '', [[sid('1'), 0, '10', 0], [sid('2'), 1, '20', 0]]],
    ['Mountain', '', 0, 1, '', 'R', 'lllllll', '', 'bb1111111111', 0, 0, 0, '', [[sid('3'), 1, '99', 0]]],
    ['Boss', '{2}{R}', 3, 2, 'R', 'R', 'lllllln', '3/3', 'cc1111111111', 0, 0, 1, '', [[sid('4'), 1, '5', 1]]],
    ['Day // Night', '{U}', 1, 3, 'U', 'U', 'lllllll', '1/1', 'dd1111111111', 0, 0, 0, '', [[sid('5'), 1, '6', 1, 1]]],
  ],
}
const all = readCatalog(raw, true)
const byId = new Map(all.map((c) => [c.id, c]))
const id = (c: string) => `mtg:${sid(c)}`

test('catálogo: impressões por data, mesma carta com o mesmo `same`, código aceito pelo servidor', () => {
  assert.equal(all[0].id, id('1'))
  assert.equal(all.length, 5)
  assert.equal(byId.get(id('2'))!.same, id('1'))
  assert.equal(byId.get(id('2'))!.name, 'Raio')
  assert.equal(byId.get(id('2'))!.enName, 'Zap')
  assert.ok(all.every((c) => isCardId(c.id, 'magic')))
  assert.deepEqual(byId.get(id('3'))!.colors, ['C'])
})

test('foto: endereço montado pelo código', () => {
  assert.equal(photoUrl('mtg:6da045f862784c849d39025adf0789c1', 'back'), 'https://cards.scryfall.io/normal/back/6/d/6da045f8-6278-4c84-9d39-025adf0789c1.jpg')
})

test('limite de cópias junta impressões e reserva; restrita e Commander só 1; básico livre', () => {
  const zap = byId.get(id('1'))!
  const d = { leader: null, cards: { [id('1')]: 2 }, parts: { side: { [id('2')]: 1 } } }
  assert.equal(magic.room(d, zap, byId, 'modern'), 1)
  assert.equal(magic.room({ leader: null, cards: {} }, zap, byId, 'vintage'), 1)
  assert.equal(magic.room({ leader: null, cards: {} }, zap, byId, 'commander'), 1)
  assert.equal(magic.room({ leader: id('4'), cards: {} }, byId.get(id('3'))!, byId, 'commander'), 99)
  assert.equal(magic.cardIssue(zap, 'standard'), 'Não vale no Standard')
})

test('importa com impressão pedida, reserva e comandante, e exporta de volta', () => {
  const r = magic.parse('Commander\n1 Boss\n\nDeck\n98 Mountain\n1 Zap (AAA) 10\n1 Nada Disso', byId)
  assert.equal(r.deck.leader, id('4'))
  assert.deepEqual(r.deck.cards, { [id('3')]: 98, [id('1')]: 1 })
  assert.deepEqual(r.unknown, ['Nada Disso'])
  assert.deepEqual(magic.issues(r.deck, byId, 'commander'), [])
  assert.match(magic.toText(r.deck, byId), /Commander\n1 Boss\n\nDeck\n98 Mountain\n1 Zap/)
  const side = magic.parse('Deck\n60 Mountain\n\nSideboard\n1 Raio\n1 Zap', byId)
  assert.deepEqual(side.unknown, [])
  assert.deepEqual(side.deck.parts, { side: { [id('2')]: 2 } })
  assert.deepEqual(toMagicDeck(side.deck, byId, 'casual').side, { [id('1')]: 2 })
})

test('busca: uma linha por carta, em português ou inglês, e por coleção e número', () => {
  assert.deepEqual(magic.search(all, 'raio', 9).map((c) => c.id), [id('2')])
  assert.deepEqual(magic.search(all, 'zap', 9).map((c) => c.id), [id('2')])
  assert.deepEqual(magic.search(all, 'aaa 10', 9).map((c) => c.id), [id('1')])
})
