import { test } from 'node:test'
import assert from 'node:assert/strict'
import { priceUrl } from '../../src/features/decks/shop.ts'
import { money, parsePrice, shoppingTotal } from '../../src/features/decks/shopping.ts'
import { adopt, collectionLines, deckProgress, emptyCollection, markSent, mergeCloud, ownDeck, setOwned } from '../../src/features/decks/collection.ts'

test('o que falta no deck: conta o líder e soma artes da mesma carta', () => {
  const deck = { leader: 'OP01-001_p1', cards: { 'OP01-016': 2, 'OP01-016_p1': 2, 'OP01-017': 4 } }
  const p = deckProgress(deck, { 'OP01-001': 1, 'OP01-016': 3, 'OP01-017': 9 })
  assert.deepEqual(p, { total: 9, have: 8, missing: [{ id: 'OP01-016', need: 4, have: 3, n: 1 }] })
  const all = ownDeck(deck, { 'OP01-017': 9 })
  assert.deepEqual(all, { 'OP01-001': 1, 'OP01-016': 4, 'OP01-017': 9 })
  assert.equal(deckProgress(deck, all).missing.length, 0)
})

test('marcar cartas: limita a quantidade e guarda o que falta enviar', () => {
  let s = setOwned(emptyCollection(), { 'OP01-016_p1': 2, 'OP01-017': 500 })
  assert.deepEqual(s.cards, { 'OP01-016': 2, 'OP01-017': 99 })
  s = setOwned(s, { 'OP01-016': -1 })
  assert.deepEqual(s.cards, { 'OP01-017': 99 })
  assert.deepEqual(s.pending, { 'OP01-016': 0, 'OP01-017': 99 })
})

test('entrar na conta junta o que foi marcado sem login', () => {
  const s = mergeCloud(setOwned(emptyCollection(), { A: 1, B: 4 }), 'ana', { updated: 10, cards: { A: 3, C: 1 } })
  assert.deepEqual(s, { user: 'ana', updated: 10, cards: { A: 3, B: 4, C: 1 }, pending: { B: 4 } })
})

test('outro aparelho mudou a coleção: a carta tirada aqui não volta', () => {
  const synced = { user: 'ana', updated: 10, cards: { A: 1, B: 1 }, pending: {} }
  const s = mergeCloud(setOwned(synced, { A: 0 }), 'ana', { updated: 20, cards: { A: 1, B: 2 } })
  assert.deepEqual(s, { user: 'ana', updated: 20, cards: { B: 2 }, pending: { A: 0 } })
  // Leitura atrasada do servidor não desfaz o que já foi salvo.
  assert.equal(mergeCloud(s, 'ana', { updated: 10, cards: { A: 1 } }), s)
})

test('contas diferentes no mesmo navegador não se misturam', () => {
  const ana = { user: 'ana', updated: 10, cards: { A: 1 }, pending: { A: 1 } }
  assert.deepEqual(adopt(ana, 'beto'), emptyCollection('beto'))
  assert.deepEqual(mergeCloud(ana, 'beto', { updated: 0, cards: {} }).cards, {})
})

test('mudança feita durante o envio continua na fila', () => {
  const sent = { A: 1, B: 2 }
  const s = markSent({ user: 'ana', updated: 1, cards: { A: 3, B: 2 }, pending: { A: 3, B: 2 } }, sent, 5)
  assert.deepEqual(s.pending, { A: 3 })
  assert.equal(s.updated, 5)
})

test('link de preço: busca só pelo código da carta, sem a arte alternativa (23/12)', () => {
  const u = new URL(priceUrl('EB05-016_p1'))
  assert.equal(u.hostname, 'www.ligaonepiece.com.br')
  assert.deepEqual(Object.fromEntries(u.searchParams), { view: 'cards/search', card: 'EB05-016', tipo: '1' })
})

test('coleção em texto: Liga One Piece, só nome, nome e código, só código', () => {
  const all = { 'OP01-016': 'Nami', 'OP01-016_p1': 'Nami', 'OP02-036': 'Nami', 'OP05-060': 'Monkey.D.Luffy', 'OP05-119': 'Monkey.D.Luffy', 'OP06-007': 'Shanks', 'OP02-096': 'Kuzan', 'OP02-121': 'Kuzan', 'P-018': 'Bartolomeo', 'P-029': 'Bartolomeo' }
  const byId = new Map(Object.entries(all).map(([id, name]) => [id, { name }]))
  const owned = { 'OP02-036': 1, 'OP05-060': 2, 'OP01-016': 3, 'OP99-001': 1 }
  // O número só entra quando a mesma coleção tem outra carta com o mesmo nome (arte alternativa não conta).
  assert.deepEqual(collectionLines(owned, byId, 'liga'), ['4 Nami', '2 Monkey.D.Luffy (060)', '1 OP99-001'])
  // Coleções antigas e promos: a Liga recusa o número.
  assert.deepEqual(collectionLines({ 'OP02-096': 1, 'P-018': 1 }, byId, 'liga'), ['1 Kuzan', '1 Bartolomeo'])
  assert.deepEqual(collectionLines(owned, byId, 'name'), ['4 Nami', '2 Monkey.D.Luffy', '1 OP99-001'])
  assert.deepEqual(collectionLines(owned, byId, 'both'), ['3 Nami (OP01-016)', '1 Nami (OP02-036)', '2 Monkey.D.Luffy (OP05-060)', '1 OP99-001'])
  assert.deepEqual(collectionLines(owned, byId, 'code'), ['3 OP01-016', '1 OP02-036', '2 OP05-060', '1 OP99-001'])
})

test('lista de compras: lê o preço digitado e soma só o que falta (30/12)', () => {
  const cases: [string, number | null][] = [['12,50', 1250], ['R$ 1.234,56', 123456], ['12.5', 1250], ['1.500', 150000], ['3', 300], ['3,', 300], ['0,07', 7], ['', null], ['abc', null], ['-2', null], ['1,234', null]]
  for (const [text, cents] of cases) assert.equal(parsePrice(text), cents, text)
  assert.equal(money(123456), '1.234,56')
  assert.equal(parsePrice(money(123456)), 123456)
  const { missing } = deckProgress({ leader: 'OP01-001', cards: { 'OP01-016': 4, 'OP01-017': 4 } }, { 'OP01-001': 1, 'OP01-016': 1 })
  const prices = { 'OP01-016': { c: 1250, at: 1 }, 'OP01-001': { c: 9900, at: 1 } }
  assert.deepEqual(shoppingTotal(missing, prices), { cents: 3750, unpriced: 1 })
})
