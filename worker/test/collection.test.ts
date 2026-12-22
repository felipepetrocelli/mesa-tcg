import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })

test('coleção: salva na conta, limpa o que é inválido e fica separada por conta', async () => {
  const { call } = makeEnv()
  const a = auth((await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token)
  const b = auth((await call('POST', '/api/register', { user: 'beto', pass: 'segredo1' })).data.token)
  assert.equal((await call('GET', '/api/collection')).status, 401)
  assert.deepEqual((await call('GET', '/api/collection', undefined, a)).data, { updated: 0, cards: {} })
  const put = await call('PUT', '/api/collection', { base: 0, cards: { 'OP01-016': 4, 'P-001': 1, 'OP01-016_p1': 2, lixo: 1, 'OP01-017': 0, 'OP01-018': 100, 'OP01-019': 1.5 } }, a)
  assert.equal(put.status, 200)
  assert.deepEqual((await call('GET', '/api/collection', undefined, a)).data, { updated: put.data.updated, cards: { 'OP01-016': 4, 'P-001': 1 } })
  assert.deepEqual((await call('GET', '/api/collection', undefined, b)).data, { updated: 0, cards: {} })
})

test('coleção: versão antiga não apaga a mais nova', async () => {
  const { call } = makeEnv()
  const a = auth((await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token)
  const v1 = (await call('PUT', '/api/collection', { base: 0, cards: { 'OP01-016': 1 } }, a)).data.updated
  const v2 = (await call('PUT', '/api/collection', { base: v1, cards: { 'OP01-016': 2 } }, a)).data.updated
  assert.ok(v2 > v1)
  const late = await call('PUT', '/api/collection', { base: v1, cards: {} }, a)
  assert.deepEqual(late.data, { conflict: true, updated: v2, cards: { 'OP01-016': 2 } })
  assert.deepEqual((await call('GET', '/api/collection', undefined, a)).data.cards, { 'OP01-016': 2 })
})

test('coleção: formato errado e tamanho máximo', async () => {
  const { call } = makeEnv()
  const a = auth((await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token)
  for (const bad of ['x{', 'null', { cards: [] }, {}]) assert.equal((await call('PUT', '/api/collection', bad, a)).status, 400)
  assert.equal((await call('PUT', '/api/collection', 'x'.repeat(200_001), a)).status, 413)
})
