import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Deck } from '../../src/features/decks/decks.ts'
import { addResult, bestVersion, diffLists, joinVersions, keepVersions, listId, MAX_VERSIONS, score, trackVersion, type Played } from '../../src/features/decks/versions.ts'

/** Deck de 50 cartas em que a primeira tem `n` cópias. */
const deck = (n: number, updated = n, more: Partial<Deck> = {}): Deck => ({ name: 'A', leader: 'OP01-001', cards: { 'OP01-016': n, 'OP01-017': 50 - n }, updated, ...more })
const edit = (d: Deck, n: number, updated: number) => trackVersion({ ...d, ...deck(n, updated) })
const win = (d: Deck, more: Partial<Played> = {}): Played => ({ list: listId(d), kind: 'online', won: true, n: 1, ...more })

test('a mesma lista tem o mesmo id em outra ordem e com outra arte', () => {
  const a = listId({ leader: 'OP01-001', cards: { 'OP01-016': 4, 'OP01-017': 2 } })
  assert.equal(listId({ leader: 'OP01-001_p1', cards: { 'OP01-017': 2, 'OP01-016_p1': 1, 'OP01-016': 3 } }), a)
  assert.notEqual(listId({ leader: 'OP01-001', cards: { 'OP01-016': 3, 'OP01-017': 2 } }), a)
  assert.notEqual(listId({ leader: 'OP01-002', cards: { 'OP01-016': 4, 'OP01-017': 2 } }), a)
})

test('cada mudança vira uma versão; voltar para uma antiga não repete', () => {
  let d = edit(edit(trackVersion(deck(1)), 2, 2), 3, 3)
  assert.equal(d.versions!.length, 3)
  d = edit(d, 1, 4)
  assert.deepEqual(d.versions!.map((v) => v.at), [1, 2, 3])
  assert.deepEqual(trackVersion(d), d)
  assert.equal(trackVersion(deck(1, 1, { preset: true })).versions, undefined)
})

test('deck salvo pela metade some das versões, a não ser que tenha partida', () => {
  const half: Deck = { name: 'A', leader: 'OP01-001', cards: { 'OP01-016': 4 }, updated: 1 }
  assert.equal(edit(trackVersion(half), 2, 2).versions!.length, 1)
  const [played] = addResult([trackVersion(half)], win(half), 'x')
  assert.equal(edit(played, 2, 2).versions!.length, 2)
})

test('placar: soma por aparelho, separa online do robô e desfaz', () => {
  let ds = [trackVersion(deck(1))]
  ds = addResult(ds, win(ds[0]), 'x')
  ds = addResult(ds, win(ds[0], { kind: 'robo', won: false }), 'x')
  const v = () => ds[0].versions![0]
  assert.deepEqual(score(v()), { wins: 1, losses: 1, games: 2 })
  assert.deepEqual(score(v(), 'online'), { wins: 1, losses: 0, games: 1 })
  ds = addResult(ds, win(ds[0], { n: -1 }), 'x')
  assert.equal(score(v(), 'online').games, 0)
  assert.equal(addResult(ds, win(deck(9)), 'x'), ds)
})

test('dois aparelhos: junta versões e placares sem perder nem contar duas vezes', () => {
  const base = trackVersion(deck(1))
  const [a] = addResult(addResult([base], win(base), 'x'), win(base), 'x')
  const [b0] = addResult([base], win(base, { won: false }), 'y')
  const b = edit(b0, 2, 2)
  const j = joinVersions(b, a)
  assert.equal(j.cards['OP01-016'], 2)
  assert.equal(j.versions!.length, 2)
  assert.deepEqual(score(j.versions![0]), { wins: 2, losses: 1, games: 3 })
  assert.deepEqual(joinVersions(j, a), j)
  assert.deepEqual(joinVersions(j, j), j)
})

test('limites: por deck sai a mais antiga sem partida, e o total cabe na conta', () => {
  let [d] = addResult([trackVersion(deck(1))], win(deck(1)), 'x')
  for (let i = 2; i <= MAX_VERSIONS + 1; i++) d = edit(d, i, i)
  assert.equal(d.versions!.length, MAX_VERSIONS)
  assert.deepEqual(d.versions!.slice(0, 2).map((v) => v.at), [1, 3])
  const many = Array.from({ length: 10 }, (_, i) => ({ ...d, name: `D${i}` }))
  const fit = keepVersions(many, 15_000)
  assert.ok(JSON.stringify(fit).length <= 15_000)
  assert.deepEqual(fit.map((x) => x.cards), many.map((x) => x.cards))
  assert.ok(fit.every((x) => x.versions?.some((v) => v.id === listId(x))))
  assert.equal(keepVersions(many, 100)[0].versions, undefined)
})

test('diferença entre listas ignora a arte', () => {
  const d = diffLists({ leader: 'OP01-001', cards: { 'OP01-016': 4, 'OP01-017': 2 } }, { leader: 'OP01-001_p1', cards: { 'OP01-016_p1': 4, 'OP01-018': 3, 'OP01-017': 1 } })
  assert.deepEqual(d, { leader: false, added: [{ id: 'OP01-018', n: 3 }], removed: [{ id: 'OP01-017', n: 1 }] })
})

test('qual ganha mais: só com 5 partidas em duas versões; empate é empate', () => {
  const v = (id: string, w: number, l: number) => ({ id, at: 1, leader: null, cards: {}, res: { x: [w, l, 0, 0] as [number, number, number, number] } })
  assert.equal(bestVersion([v('a', 9, 1), v('b', 4, 0)], 'all').state, 'few')
  assert.deepEqual(bestVersion([v('a', 6, 4), v('b', 9, 1), v('c', 2, 0)], 'all'), { state: 'best', ids: ['b'], shaky: false })
  assert.deepEqual(bestVersion([v('a', 3, 3), v('b', 5, 5)], 'all'), { state: 'tie', ids: ['a', 'b'], shaky: true })
  assert.equal(bestVersion([v('a', 6, 4), v('b', 9, 1)], 'robo').state, 'few')
})
