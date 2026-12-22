import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { rankHighlights, type Highlight } from '../../shared/highlights.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts;'))

type Call = (method: string, path: string, body?: unknown) => ReturnType<ReturnType<typeof makeEnv>['call']>
async function setup(...users: string[]) {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase')
  const as: Record<string, Call> = {}
  for (const u of users) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    as[u] = (m, p, b) => t.call(m, `/api${p}`, b, { authorization: `Bearer ${token}` })
  }
  const anon: Call = (m, p, b) => t.call(m, `/api${p}`, b)
  const files = () => [...t.DB.data.keys()].filter((k) => k.startsWith('hl:')).length
  return { ...t, as, anon, files }
}
const AT = Date.now() - 60_000
const entry = (vs: string, over: { result?: string; at?: number; turns?: number; code?: string; low?: number } = {}) => ({
  match: { id: 'x', at: over.at ?? AT, kind: 'online', result: over.result ?? 'win', turns: over.turns ?? 9, me: { name: 'Apelido', deck: 'Meu deck', leader: 'OP01-001' }, opp: { name: '<b>', deck: 'y', leader: 'lixo' }, frames: [{ t: 1, a: null, h: [], b: null, n: 1 }], log: [{ from: 'eu', text: 'atacou' }] },
  vs,
  code: over.code ?? 'SALA1',
  low: over.low ?? 12,
  swings: 3,
})

test('destaques: nada fica público sem o oponente autorizar', async () => {
  const { as, anon, files, DB } = await setup('ana', 'beto', 'caio')
  assert.deepEqual((await anon('GET', '/highlights')).data, { week: [], past: [] })
  assert.equal((await anon('POST', '/highlights', entry('beto'))).status, 401)
  assert.deepEqual((await as.ana('POST', '/highlights', entry('beto'))).data, { state: 'pending' })
  // De novo: continua o mesmo pedido.
  assert.deepEqual((await as.ana('POST', '/highlights', entry('beto'))).data, { state: 'pending' })
  assert.equal(files(), 1)
  assert.deepEqual((await as.caio('GET', '/highlights')).data.week, [])
  const { ask } = (await as.beto('GET', '/highlights/pending')).data
  assert.equal(ask.length, 1)
  assert.deepEqual([(await as.ana('GET', '/highlights/pending')).data.sent.length, (await as.caio('GET', '/highlights/pending')).data], [1, { ask: [], sent: [] }])
  const id = ask[0].id
  // Enquanto espera, só os dois assistem e só o oponente responde.
  const see = `/highlights/${id}/replay`
  assert.deepEqual([(await anon('GET', see)).status, (await as.caio('GET', see)).status, (await as.beto('GET', see)).status, (await as.ana('GET', see)).status], [404, 404, 200, 200])
  for (const u of ['ana', 'caio']) assert.equal((await as[u]('POST', `/highlights/${id}/answer`, { ok: true })).status, 404)
  assert.equal((await as.beto('POST', `/highlights/${id}/answer`, {})).status, 400)
  assert.equal((await as.beto('POST', `/highlights/${id}/answer`, { ok: true })).status, 200)

  const { shown, ...h } = (await anon('GET', '/highlights')).data.week[0]
  assert.ok(shown > AT)
  assert.deepEqual(h, { id, player: 'ana', opponent: 'beto', leader: 'OP01-001', oppLeader: '', at: AT, turns: 9, low: 12, swings: 3, likes: 0, liked: false })
  // No replay aparecem as contas, não os apelidos nem o nome do deck.
  const { match } = (await anon('GET', see)).data
  assert.deepEqual([match.me, match.opp, match.log], [{ name: 'ana', deck: '', leader: 'OP01-001' }, { name: 'beto', deck: '', leader: '' }, [{ from: 'eu', text: 'atacou' }]])
  assert.ok(DB.data.has(`hl:${id}`))
})

test('destaques: os dois indicando a mesma partida já vale como autorização', async () => {
  const { as, anon, files } = await setup('ana', 'beto')
  await as.ana('POST', '/highlights', entry('beto'))
  // Mesmo resultado dos dois lados não é a mesma partida.
  assert.equal((await as.beto('POST', '/highlights', entry('ana', { result: 'win' }))).data.state, 'pending')
  assert.equal((await as.beto('POST', '/highlights', entry('ana', { result: 'loss', at: AT + 5000 }))).data.state, 'shown')
  assert.deepEqual([(await anon('GET', '/highlights')).data.week.length, files()], [1, 2])
})

test('destaques: recusar ou tirar apaga o replay e a partida não volta', async () => {
  const { as, anon, files } = await setup('ana', 'beto', 'caio', 'admin1')
  const ask = async () => (await as.beto('GET', '/highlights/pending')).data.ask[0].id as string
  await as.ana('POST', '/highlights', entry('beto'))
  await as.beto('POST', `/highlights/${await ask()}/answer`, { ok: false })
  assert.equal(files(), 0)
  assert.equal((await as.ana('POST', '/highlights', entry('beto'))).status, 409)
  // Cancelar o próprio pedido deixa pedir de novo.
  for (let i = 0; i < 2; i++) {
    await as.ana('POST', '/highlights', entry('beto', { code: 'SALA2' }))
    if (!i) assert.equal((await as.ana('DELETE', `/highlights/${await ask()}`)).status, 200)
  }
  const id = await ask()
  await as.beto('POST', `/highlights/${id}/answer`, { ok: true })
  assert.equal((await as.caio('DELETE', `/highlights/${id}`)).status, 404)
  assert.equal((await as.beto('DELETE', `/highlights/${id}`)).status, 200)
  assert.deepEqual([(await anon('GET', '/highlights')).data.week, (await anon('GET', `/highlights/${id}/replay`)).status, files()], [[], 404, 0])
  // O admin tira qualquer uma.
  await as.ana('POST', '/highlights', entry('beto', { code: 'SALA3' }))
  const other = await ask()
  await as.beto('POST', `/highlights/${other}/answer`, { ok: true })
  assert.equal((await as.admin1('GET', '/highlights')).data.admin, true)
  assert.equal((await as.admin1('DELETE', `/highlights/${other}`)).status, 200)
})

test('destaques: votos, um por conta e nunca na própria partida', async () => {
  const { as, anon } = await setup('ana', 'beto', 'caio')
  await as.ana('POST', '/highlights', entry('beto'))
  const id = (await as.beto('GET', '/highlights/pending')).data.ask[0].id
  const like = (u: string, on: boolean) => as[u]('POST', `/highlights/${id}/like`, { on })
  assert.equal((await like('caio', true)).status, 409)
  await as.beto('POST', `/highlights/${id}/answer`, { ok: true })
  assert.deepEqual([(await like('ana', true)).status, (await like('beto', true)).status], [409, 409])
  for (let i = 0; i < 2; i++) assert.deepEqual((await like('caio', true)).data, { likes: 1 })
  assert.deepEqual([(await as.caio('GET', '/highlights')).data.week[0].liked, (await anon('GET', '/highlights')).data.week[0].liked], [true, false])
  assert.deepEqual((await like('caio', false)).data, { likes: 0 })
})

test('destaques: pedidos inválidos, bloqueio e limite', async () => {
  const { as } = await setup('ana', 'beto')
  const post = async (e: unknown) => (await as.ana('POST', '/highlights', e)).status
  const ok = entry('beto')
  assert.deepEqual([await post({}), await post('null'), await post(entry('ana')), await post(entry('beto', { result: 'x' })), await post(entry('beto', { turns: 2 })), await post({ ...ok, code: '' }), await post({ ...ok, match: { ...ok.match, frames: [] } })], [400, 400, 400, 400, 400, 400, 400])
  assert.equal(await post(entry('ninguem')), 404)
  for (let i = 0; i < 5; i++) assert.equal(await post(entry('beto', { code: `SALA${i}` })), 200)
  assert.equal(await post(entry('beto', { code: 'SALA9' })), 409)
  // Depois de bloquear, os pedidos daquela pessoa somem.
  await db.pg.exec(`insert into blocks (id, account, blocked, name) values ('b1', 'beto', 'ana', 'ana') on conflict do nothing`)
  assert.equal(await post(entry('beto', { code: 'SALA8' })), 403)
  assert.deepEqual((await as.beto('GET', '/highlights/pending')).data.ask, [])
})

test('destaques: pedido sem resposta vence em 7 dias', async () => {
  const { as } = await setup('ana', 'beto')
  await as.ana('POST', '/highlights', entry('beto'))
  const id = (await as.beto('GET', '/highlights/pending')).data.ask[0].id
  await db.pg.exec(`update highlights set created_at = created_at - interval '8 days'`)
  assert.deepEqual((await as.beto('GET', '/highlights/pending')).data.ask, [])
  assert.equal((await as.beto('POST', `/highlights/${id}/answer`, { ok: true })).status, 404)
})

test('destaques: apagar a conta leva as partidas e os replays', async () => {
  const { as, anon, files } = await setup('ana', 'beto', 'caio')
  await as.ana('POST', '/highlights', entry('beto'))
  await as.beto('POST', `/highlights/${(await as.beto('GET', '/highlights/pending')).data.ask[0].id}/answer`, { ok: true })
  await as.ana('POST', '/highlights', entry('caio'))
  assert.equal(files(), 2)
  assert.equal((await as.beto('POST', '/me/delete', { confirm: 'beto', pass: 'segredo1' })).status, 200)
  assert.deepEqual([(await anon('GET', '/highlights')).data.week, files()], [[], 1])
})

test('destaques: votos decidem; sem votos, a partida mais emocionante; depois de 7 dias vai para as anteriores', () => {
  const now = Date.now()
  const h = (id: string, o: Partial<Highlight>): Highlight => ({ id, player: 'a', opponent: 'b', leader: '', oppLeader: '', at: now, turns: 9, low: 50, swings: 0, shown: now, likes: 0, liked: false, ...o })
  const r = rankHighlights([h('calma', {}), h('virada', { low: 5 }), h('votada', { likes: 4 }), h('velha', { shown: now - 8 * 86400_000, likes: 9 }), h('espera', { shown: null })], now)
  assert.deepEqual([r.week.map((x) => x.id), r.past.map((x) => x.id)], [['votada', 'virada', 'calma'], ['velha']])
})

test('destaques: conta suspensa não indica partida', async () => {
  const { as } = await setup('admin1', 'ana', 'beto')
  assert.equal((await as.admin1('POST', '/admin/suspensions', { user: 'ana', days: 7, reason: 'teste' })).status, 200)
  const r = await as.ana('POST', '/highlights', entry('beto'))
  assert.equal(r.status, 403)
  assert.match(r.data.error, /^Sua conta está suspensa/)
  assert.deepEqual((await as.beto('GET', '/highlights/pending')).data.ask, [])
})
