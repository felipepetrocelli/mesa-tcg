import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts; delete from leader_results;'))

async function setup(...users: string[]) {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const as: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of users) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    as[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
  }
  return { ...t, as, meta: async (days = '30') => (await t.call('GET', `/api/meta?days=${days}`)).data.rows }
}
const lost = { won: false, vs: 'ana', leader: 'OP01-001', oppLeader: 'OP02-001_p1', turns: 9 }

test('meta: a partida entra uma vez só, por quem perdeu, e qualquer um lê', async () => {
  const { as, meta } = await setup('ana', 'beto')
  assert.deepEqual(await meta(), [])
  await as.beto('POST', '/api/result', lost)
  await as.ana('POST', '/api/result', { won: true, vs: 'beto', leader: 'OP02-001_p1', oppLeader: 'OP01-001', turns: 9 })
  assert.deepEqual(await meta(), [['OP02-001', 'OP01-001', 1]]) // arte alternativa é o mesmo Líder
  await as.beto('POST', '/api/result', lost)
  assert.deepEqual(await meta(), [['OP02-001', 'OP01-001', 2]])
})

test('meta: fica de fora sem conta do outro lado, sem Líder ou com desistência no primeiro turno', async () => {
  const { as, meta } = await setup('ana', 'beto')
  for (const no of [{ vs: '' }, { vs: 'ninguem' }, { vs: 'beto' }, { leader: '' }, { oppLeader: 'xx' }, { turns: 1 }]) assert.equal((await as.beto('POST', '/api/result', { ...lost, ...no })).status, 200)
  assert.deepEqual(await meta(), [])
  await as.beto('POST', '/api/result', { ...lost, turns: 0 }) // cartas físicas: o app não contou os turnos
  assert.equal((await meta()).length, 1)
})

test('meta: limite por hora e período', async () => {
  const { as, meta } = await setup('ana', 'beto')
  for (let i = 0; i < 9; i++) await as.beto('POST', '/api/result', lost)
  assert.deepEqual(await meta(), [['OP02-001', 'OP01-001', 6]])
  await db.pg.exec(`update leader_results set day = day - 40`)
  assert.deepEqual([await meta('30'), (await meta('90')).length, (await meta('all')).length], [[], 1, 1])
})

test('meta: apagar a conta não muda a soma, que não diz quem jogou; falha não derruba o resultado', async () => {
  const { as, meta } = await setup('ana', 'beto')
  await as.beto('POST', '/api/result', lost)
  assert.equal((await as.beto('POST', '/api/me/delete', { confirm: 'beto', pass: 'segredo1' })).status, 200)
  assert.equal((await meta()).length, 1)
  const cols = await db.pg.query<{ c: string }>(`select column_name as c from information_schema.columns where table_name = 'leader_results'`)
  assert.deepEqual(cols.rows.map((r) => r.c).sort(), ['day', 'games', 'loser', 'winner'])
  await db.pg.exec('alter function meta_add rename to meta_add_off')
  const r = await as.ana('POST', '/api/result', { ...lost, vs: 'ana2' })
  await db.pg.exec('alter function meta_add_off rename to meta_add')
  assert.deepEqual([r.status, r.data.losses], [200, 1])
})
