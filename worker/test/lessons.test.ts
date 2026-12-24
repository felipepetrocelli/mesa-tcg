import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())

test('aulas na conta: soma os aparelhos, limpa o que veio torto e some com a conta', async () => {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const login = async (u: string) => {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    return (b: unknown, p = '/api/lessons') => t.call('POST', p, b, { authorization: `Bearer ${token}` })
  }
  const [ana, beto] = [await login('ana'), await login('beto')]
  const done = async (who: typeof ana, d: object) => {
    const l = (await who({ done: d })).data.done as Record<string, string[]>
    return Object.fromEntries(Object.entries(l).map(([k, v]) => [k, [...v].sort()]))
  }
  assert.equal((await t.call('POST', '/api/lessons', { done: {} })).status, 401)
  for (const bad of [{}, { done: null }, { done: [] }, { done: 'x' }]) assert.equal((await ana(bad)).status, 400)

  assert.deepEqual(await done(ana, {}), {})
  assert.deepEqual(await done(ana, { 'OP01-001': ['turn', 'hand', 'hand', 'nada', 3], '<b>': ['hand'], 'OP01-002': 'hand', 'OP01-003': [] }), { 'OP01-001': ['hand', 'turn'] })
  // Outro aparelho: soma, e mandar menos não apaga.
  assert.deepEqual(await done(ana, { 'OP01-001': ['win0', 'hand'], 'OP18-060': ['win1'] }), { 'OP01-001': ['hand', 'turn', 'win0'], 'OP18-060': ['win1'] })
  assert.deepEqual(await done(ana, {}), { 'OP01-001': ['hand', 'turn', 'win0'], 'OP18-060': ['win1'] })
  assert.deepEqual(await done(beto, {}), {})

  // Teto de situações por conta.
  await db.pg.exec(`insert into lesson_drills select 'beto', 'L' || n, 'hand' from generate_series(1, 999) n`)
  await done(beto, { 'OP01-001': ['hand', 'turn'] })
  const count = async (u: string) => (await db.pg.query(`select 1 from lesson_drills where account = $1`, [u])).rows.length
  assert.equal(await count('beto'), 1000)

  await ana({ confirm: 'ana', pass: 'segredo1' }, '/api/me/delete')
  assert.equal(await count('ana'), 0)
})
