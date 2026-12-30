import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())

test('trocas: só entre amigos dos dois lados que ligaram, e só as cartas que servem', async () => {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const login = async (u: string) => {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    return (m: string, p: string, b?: unknown) => t.call(m, p, b, { authorization: `Bearer ${token}` })
  }
  const [ana, beto, caio] = [await login('ana'), await login('beto'), await login('caio')]
  const trades = async (who: typeof ana) => (await who('GET', '/api/trades')).data
  const OFF = { on: false, friends: [] }

  assert.equal((await t.call('GET', '/api/trades')).status, 401)
  for (const bad of [{}, { on: 'sim' }, { on: 1 }]) assert.equal((await ana('PUT', '/api/trades', bad)).status, 400)

  // Ana: 4 Nami (deck usa 2 → sobram 2), 1 OP01-017, 3 OP01-018 (sem deck → sobram 2). Falta 3 da OP02-001 e o líder.
  await ana('PUT', '/api/collection', { base: 0, cards: { 'OP01-016': 4, 'OP01-017': 1, 'OP01-018': 3, 'OP02-001': 1 } })
  await ana('PUT', '/api/decks', { decks: [
    { name: 'A', leader: 'OP01-001_p1', cards: { 'OP01-016': 1, 'OP01-016_p1': 1, 'OP02-001': 4 } },
    { name: 'B', leader: null, cards: { 'OP01-016': 1, lixo: 2, 'OP09-001': 'x' } },
    { name: 'torto', cards: [1] },
    null,
  ] })
  // Beto: 9 OP02-001 (deck usa 4 → sobram 5), 2 líderes OP01-001, 2 OP05-001 (ana não tem), falta 1 Nami para o deck.
  await beto('PUT', '/api/collection', { base: 0, cards: { 'OP02-001': 9, 'OP01-001': 2, 'OP05-001': 2, 'OP01-016': 3, 'OP01-018': 1, 'OP06-001': 1 } })
  await beto('PUT', '/api/decks', { decks: [{ name: 'C', leader: null, cards: { 'OP02-001': 4, 'OP01-016': 4 } }] })

  assert.deepEqual(await trades(ana), OFF)
  await ana('POST', '/api/friends', { name: 'beto' })
  assert.deepEqual((await ana('PUT', '/api/trades', { on: true })).data, { on: true, friends: [] })
  // Beto ainda não ligou: ninguém vê nada.
  assert.deepEqual(await trades(beto), OFF)
  await beto('PUT', '/api/trades', { on: true })
  // Ligou, mas só a ana adicionou o beto: ser adicionado por alguém não mostra a sua coleção.
  assert.deepEqual((await trades(ana)).friends, [])
  assert.deepEqual((await trades(beto)).friends, [])
  await beto('POST', '/api/friends', { name: 'ana' })

  const get = [{ id: 'OP02-001', n: 5, need: 3 }, { id: 'OP01-001', n: 1, need: 1 }, { id: 'OP05-001', n: 1, need: 0 }]
  const give = [{ id: 'OP01-016', n: 2, need: 1 }]
  assert.deepEqual(await trades(ana), { on: true, friends: [{ user: 'beto', marked: true, get, give }] })
  assert.deepEqual(await trades(beto), { on: true, friends: [{ user: 'ana', marked: true, get: give, give: get }] })

  // Amigo sem nada marcado: aparece, sem dizer que "falta tudo" a ele.
  for (const [a, b] of [[ana, 'caio'], [caio, 'ana']] as const) await a('POST', '/api/friends', { name: b })
  await caio('PUT', '/api/trades', { on: true })
  assert.deepEqual((await trades(ana)).friends[1], { user: 'caio', marked: false, get: [], give: [] })
  assert.deepEqual((await trades(caio)).friends, [{ user: 'ana', marked: true, get: [], give: [] }])

  // Suspenso some da comparação, não liga de novo, mas consegue desligar.
  await db.pg.exec(`insert into suspensions (id, account, name, reason) values ('s1', 'beto', 'beto', 'teste')`)
  assert.deepEqual((await trades(ana)).friends.map((f: { user: string }) => f.user), ['caio'])
  assert.deepEqual((await trades(beto)).friends, [])
  assert.equal((await beto('PUT', '/api/trades', { on: true })).status, 403)
  await db.pg.exec('delete from suspensions')
  assert.equal((await trades(ana)).friends.length, 2)

  // Desligar, desfazer a amizade ou apagar a conta: some na hora para os dois.
  assert.deepEqual((await beto('PUT', '/api/trades', { on: false })).data, OFF)
  assert.deepEqual((await trades(ana)).friends.map((f: { user: string }) => f.user), ['caio'])
  await beto('PUT', '/api/trades', { on: true })
  await beto('DELETE', '/api/friends?u=ana')
  assert.deepEqual((await trades(ana)).friends.map((f: { user: string }) => f.user), ['caio'])
  await ana('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' })
  assert.equal((await db.pg.query(`select 1 from trade_shares where account = 'ana'`)).rows.length, 0)
})
