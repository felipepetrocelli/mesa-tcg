import assert from 'node:assert/strict'
import { test } from 'node:test'
import { errorKey, isNoise, isOldChunk } from '../../shared/errors.ts'

const SITE = 'https://app.test'
const stack = (file: string, pos = '1:2') => `TypeError: x\n    at a (${SITE}/assets/${file}.js:${pos})`

test('o mesmo defeito em versões diferentes do app é um só', () => {
  assert.equal(errorKey('carta 12 sumiu', stack('SoloPractice-Bx12_a-9')), errorKey('carta 7 sumiu', stack('SoloPractice-Zz98yy77', '3:99')))
  assert.notEqual(errorKey('x', stack('SoloPractice-Bx12_a-9')), errorKey('x', stack('DeckBuilder-Bx12_a-9')))
  assert.notEqual(errorKey('x', stack('index-Bx12_a-9')), errorKey('y', stack('index-Bx12_a-9')))
})

test('só avisa defeito do app', () => {
  const s = stack('index-abcd1234')
  assert.equal(isNoise({ name: 'TypeError', message: "Cannot read properties of undefined (reading 'id')", stack: s }, SITE), false)
  assert.equal(isNoise({ name: 'TypeError', message: 'Failed to fetch', stack: s }, SITE), true)
  assert.equal(isNoise({ name: 'NotAllowedError', message: 'Permission denied', stack: s }, SITE), true)
  assert.equal(isNoise({ message: 'x', stack: 'at chrome-extension://abc/a.js:1:1' }, SITE), true)
  assert.equal(isNoise({ message: 'x', stack: 'at https://outro.site/a.js:1:1' }, SITE), true)
  assert.equal(isNoise({ message: 'x' }, SITE), true)
  assert.equal(isOldChunk({ message: `Failed to fetch dynamically imported module: ${SITE}/assets/a.js` }), true)
})
