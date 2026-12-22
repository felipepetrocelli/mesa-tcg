import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
const match = (id: string, extra = {}) => ({ id, at: Date.now(), kind: 'online', won: true, leader: 'OP01-001', turns: 12, ...extra })
async function login(call: ReturnType<typeof makeEnv>['call'], user = 'ana') {
  return auth((await call('POST', '/api/register', { user, pass: 'segredo1' })).data.token)
}

test('conquistas: precisa de login e recusa pedido inválido', async () => {
  const { call } = makeEnv()
  assert.equal((await call('GET', '/api/goals')).status, 401)
  assert.equal((await call('POST', '/api/goals', { matches: [] })).status, 401)
  const h = await login(call)
  assert.equal((await call('POST', '/api/goals', {}, h)).status, 400)
  assert.equal((await call('POST', '/api/goals', { matches: Array(501).fill(match('abc')) }, h)).status, 400)
})

test('conquistas: conta a partida uma vez só, mesmo se chegar repetida', async () => {
  const { call } = makeEnv()
  const h = await login(call)
  const r1 = await call('POST', '/api/goals', { matches: [match('sala-1')] }, h)
  assert.deepEqual(r1.data.news.achievements, ['partida1', 'vitoria1', 'online1'])
  const r2 = await call('POST', '/api/goals', { matches: [match('sala-1')] }, h)
  assert.deepEqual(r2.data.news.achievements, [])
  const st = (await call('GET', '/api/goals', undefined, h)).data.state
  assert.equal(st.games, 1)
  // Cada conta tem o seu progresso.
  assert.equal((await call('GET', '/api/goals', undefined, await login(call, 'bia'))).data.state.games, 0)
})

test('conquistas: ignora partida malformada e hora no futuro', async () => {
  const { call } = makeEnv()
  const h = await login(call)
  const bad = [null, 5, { id: 'x' }, match('a b c'), match('solo-1', { kind: 'solo' }), match('sem-hora', { at: 'ontem' })]
  assert.equal((await call('POST', '/api/goals', { matches: bad }, h)).data.state.games, 0)
  const r = await call('POST', '/api/goals', { matches: [match('futuro', { at: Date.now() + 30 * 86400_000, leader: '<b>', turns: 1e9 })] }, h)
  assert.ok(r.data.state.got.partida1 <= Date.now())
  assert.deepEqual(r.data.state.leaders, [])
  assert.equal(r.data.state.week.turns, 99)
})

test('conquistas aparecem no perfil público, sem o resto do progresso', async () => {
  const { call } = makeEnv()
  const h = await login(call)
  await call('POST', '/api/result', { won: true, leader: 'OP01-001' }, h)
  assert.deepEqual((await call('GET', '/api/profile?u=ana')).data.medals, [])
  await call('POST', '/api/goals', { matches: [match('sala-1')] }, h)
  const p = (await call('GET', '/api/profile?u=ana')).data
  assert.deepEqual(p.medals, ['partida1', 'vitoria1', 'online1'])
  assert.equal(p.week, undefined)
})
