import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flipLife, moveTo, newGame, setLifeUp, takeLife, toPublic, type VState } from '../../src/features/game/virtual'
import { parseEffect } from '../../src/features/game/effects'
import { versionNote } from '../../src/features/online/version'

const withLife = (): VState => {
  const s = newGame({ name: 't', leader: 'OP01-001', cards: { 'OP01-006': 4 } } as never) as VState
  return { ...s, life: [{ uid: 'a', id: 'X1' }, { uid: 'b', id: 'X2' }, { uid: 'c', id: 'X3' }], hand: [{ uid: 'h', id: 'H1' }] }
}

test('vida virada para cima: vira de cima para baixo e o oponente vê', () => {
  const [s1, k] = flipLife(withLife(), true, 1)
  assert.equal(k, 1)
  assert.deepEqual(toPublic(s1).lifeUp, [null, null, 'X3'])
  const [s2] = flipLife(s1, true, 1)
  assert.deepEqual(toPublic(s2).lifeUp, [null, 'X2', 'X3'])
  const [s3, k3] = flipLife(s2, false, 'all')
  assert.equal(k3, 2)
  assert.equal(toPublic(s3).lifeUp, undefined)
})

test('carta da vida para cima perde a marca ao sair da vida', () => {
  const s = setLifeUp(withLife(), 'c', true)
  const h = takeLife(s)
  assert.equal(h.hand.at(-1)?.up, undefined)
  const t = moveTo(setLifeUp(withLife(), 'a', true), 'a', 'trash')
  assert.equal(t.trash.at(-1)?.up, undefined)
})

test('efeitos: virar vida como custo, mão → vida para cima, virar todas para baixo', () => {
  const a = parseEffect('[Activate: Main] [Once Per Turn] You may turn 1 card from the top of your Life cards face-up: K.O. up to 1 of your opponent\'s Characters with a cost of 3 or less.')[0].actions
  assert.deepEqual(a[0], { kind: 'lifeFlip', up: true, n: 1, pay: true })
  const b = parseEffect('[On Play] Add up to 1 {Revolutionary Army} type Character card from your hand to the top of your Life cards face-up.')[0].actions
  assert.equal(b[0].kind === 'handToLife' && b[0].up, true)
  const c = parseEffect('[On Play] Turn all of your Life cards face-down.')[0].actions
  assert.deepEqual(c[0], { kind: 'lifeFlip', up: false, all: true })
  // "instead" (substituição) não vira custo de vida.
  const d = parseEffect('If this Character would be removed from the field by your opponent\'s effect, you may turn 1 card from the top of your Life cards face-up instead.')
  assert.ok(!JSON.stringify(d).includes('lifeFlip'))
})

test('versões diferentes do app entre os jogadores', () => {
  assert.equal(versionNote('200', '200', 'Ana'), null)
  assert.match(versionNote('200', undefined, 'Ana') ?? '', /Ana.*mais antiga/)
  assert.match(versionNote('200', '300', 'Ana') ?? '', /^Seu app/)
})
