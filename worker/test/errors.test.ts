/** Aviso automático de erro: qualquer navegador manda, repetidos se juntam, só o admin lê. */
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from app_errors; delete from accounts;'))

const auth = (t: string) => ({ authorization: `Bearer ${t}` })
const bug = (over = {}) => ({ message: 'TypeError: x is undefined', stack: 'at a (https://app.test/assets/index-abcd1234.js:1:2)', screen: 'prática solo', browser: 'Chrome', build: '1700000000000', commit: 'abc1234', crash: true, ...over })

async function setup() {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const reg = async (user: string) => auth((await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string)
  const adm = await reg('admin1')
  let ip = 0
  return {
    ...t, reg, adm,
    send: (b: unknown) => t.call('POST', '/api/errors', b, { 'cf-connecting-ip': `ip${ip++}` }),
    inbox: async () => (await t.call('GET', '/api/feedback', undefined, adm)).data.errors as Record<string, unknown>[],
    unread: async () => (await t.call('GET', '/api/feedback/unread', undefined, adm)).data.unread as number,
  }
}

test('erro chega na caixa do admin, junta repetidos e não guarda quem mandou', async () => {
  const { send, inbox, unread, reg, call } = await setup()
  const ana = await reg('ana')
  assert.equal((await send(bug({ crash: false }))).status, 200)
  assert.equal((await send(bug({ screen: 'início', commit: 'def5678', user: 'ana' }))).status, 200)
  assert.equal((await send(bug({ message: 'outro defeito' }))).status, 200)
  assert.equal(await unread(), 2)
  const list = await inbox()
  assert.equal(await unread(), 0)
  assert.equal(list.length, 2)
  const x = list.find((r) => r.times === 2)!
  assert.deepEqual([x.screen, x.commit, x.crash, x.done], ['início', 'def5678', true, false])
  assert.ok(!JSON.stringify(list).includes('ana'))
  // Repetir não acende o aviso de novo.
  await send(bug())
  assert.equal(await unread(), 0)
  assert.equal((await call('GET', '/api/feedback', undefined, ana)).status, 403)
  assert.equal((await call('PUT', '/api/feedback', { id: x.id, done: true }, ana)).status, 403)
})

test('resolvido só reabre numa versão mais nova', async () => {
  const { send, inbox, unread, call, adm } = await setup()
  await send(bug())
  const id = (await inbox())[0].id
  assert.equal((await call('PUT', '/api/feedback', { id, done: true }, adm)).status, 200)
  await send(bug())
  assert.deepEqual([(await inbox())[0].done, (await inbox())[0].times, await unread()], [true, 2, 0])
  await send(bug({ build: String(Date.now() + 60_000) }))
  assert.equal(await unread(), 1)
  assert.equal((await inbox())[0].done, false)
  assert.equal((await call('PUT', '/api/feedback', { id: 'err:nada', done: true }, adm)).status, 404)
  assert.equal((await call('PUT', '/api/feedback', { id, remove: true }, adm)).status, 200)
  assert.deepEqual(await inbox(), [])
})

test('aviso inválido, em excesso ou velho', async () => {
  const { send, inbox, call } = await setup()
  assert.equal((await send({})).status, 400)
  assert.equal((await send({ message: { a: 1 } })).status, 400)
  assert.equal((await send(bug({ message: 'Failed to fetch dynamically imported module: x' }))).status, 400)
  // Campos estranhos não derrubam nem entram.
  assert.equal((await send({ message: 'a'.repeat(5000), build: 'x', commit: '<b>' })).status, 200)
  const [r] = await inbox()
  assert.deepEqual([(r.message as string).length, r.commit, r.crash], [300, '', false])
  for (let i = 0; i < 20; i++) assert.equal((await call('POST', '/api/errors', bug(), { 'cf-connecting-ip': 'mesmo' })).status, 200)
  assert.equal((await call('POST', '/api/errors', bug(), { 'cf-connecting-ip': 'mesmo' })).status, 429)
  await db.pg.exec(`update app_errors set last_at = now() - interval '91 days'`)
  await send(bug({ message: 'novo' }))
  assert.equal((await inbox()).length, 1)
})

test('sem o Supabase, o aviso é ignorado e a caixa continua abrindo', async () => {
  const { call } = makeEnv()
  const adm = auth((await call('POST', '/api/register', { user: 'admin1', pass: 'segredo1' })).data.token)
  assert.equal((await call('POST', '/api/errors', bug())).status, 200)
  assert.deepEqual((await call('GET', '/api/feedback', undefined, adm)).data, { list: [], errors: [] })
})
