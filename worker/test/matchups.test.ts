import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts'))

async function setup(...users: string[]) {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const as: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of users) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    as[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
  }
  return { ...t, as }
}
const game = { won: true, opp: 'Beto', leader: 'OP01-001', oppLeader: 'OP02-001', turns: 9 }

test('histórico por Líder: soma por par, junta arte alternativa e só a conta vê', async () => {
  const { as, call } = await setup('ana', 'beto')
  assert.deepEqual((await as.ana('GET', '/api/matchups')).data.rows, [])
  await as.ana('POST', '/api/result', game)
  await as.ana('POST', '/api/result', { ...game, won: false, leader: 'OP01-001_p1', oppLeader: 'OP02-001_p2' })
  await as.ana('POST', '/api/result', { ...game, won: false, leader: 'OP03-001' })
  assert.deepEqual((await as.ana('GET', '/api/matchups')).data.rows, [['OP01-001', 'OP02-001', 1, 1], ['OP03-001', 'OP02-001', 0, 1]])
  assert.deepEqual((await as.beto('GET', '/api/matchups')).data.rows, [])
  assert.equal((await call('GET', '/api/matchups')).status, 401)
  assert.equal('matchups' in (await call('GET', '/api/profile?u=ana')).data, false)
})

test('histórico por Líder: sem os dois Líderes fica fora, mas a partida entra no perfil', async () => {
  const { as } = await setup('ana')
  for (const no of [{ leader: '' }, { oppLeader: '' }, { oppLeader: 'xx' }]) assert.equal((await as.ana('POST', '/api/result', { ...game, ...no })).status, 200)
  assert.deepEqual((await as.ana('GET', '/api/matchups')).data.rows, [])
  assert.equal((await as.ana('POST', '/api/result', game)).data.wins, 4)
})

test('histórico por Líder: passa das 30 partidas guardadas e some com a conta', async () => {
  const { as } = await setup('ana')
  for (let i = 0; i < 33; i++) await as.ana('POST', '/api/result', game)
  assert.deepEqual((await as.ana('GET', '/api/matchups')).data.rows, [['OP01-001', 'OP02-001', 33, 0]])
  await as.ana('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' })
  assert.equal((await db.pg.query('select 1 from leader_matchups')).rows.length, 0)
})
