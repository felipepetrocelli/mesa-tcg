import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { CONFIRM } from '../durable/ranked.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts'))

async function setup() {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const reg = async (user: string) => (await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string
  const ana = await reg('ana'), beto = await reg('beto')
  const send = (tok: string, won: boolean, code = 'SALA1', more = {}) => t.call('POST', '/api/result', { won, code, opp: 'rival', leader: won ? 'OP01-001' : 'OP02-001', oppLeader: won ? 'OP02-001' : 'OP01-001', deck: won ? 'Vermelho' : 'Verde', turns: 6, ...more }, auth(tok))
  const rank = async () => Object.fromEntries((await t.call('GET', '/api/ranking')).data.list.map((r: { user: string; points: number; wins: number; losses: number }) => [r.user, [r.points, r.wins, r.losses]]))
  const prof = async (u: string) => (await t.call('GET', `/api/profile?u=${u}`)).data
  const pending = async (tok: string) => (await t.call('GET', '/api/result/pending', undefined, auth(tok))).data
  const confirm = async (tok: string, lost: unknown) => t.call('POST', '/api/result/confirm', { id: (await pending(tok)).ask[0]?.id, lost }, auth(tok))
  return { ...t, reg, ana, beto, send, rank, prof, pending, confirm }
}
const WON = { ana: [3, 1, 0], beto: [0, 0, 1] }

test('ranking: os dois resultados batem e valem uma vez só', async () => {
  const t = await setup()
  const { g, h } = await t.quick(t.ana, t.beto, 'SALA1')
  assert.deepEqual([g.ranked, h.ranked, g.pair, h.role], [true, true, undefined, 'host'])
  const r = await Promise.all([t.send(t.ana, true), t.send(t.beto, false)])
  assert.deepEqual(r.map((x) => x.data.ranked.state).sort(), ['counted', 'open'])
  assert.deepEqual(await t.rank(), WON)
  assert.deepEqual((await t.prof('ana')).recent.map((m: { quick: boolean; deck: string }) => [m.quick, m.deck]), [[true, 'Vermelho']])
  assert.deepEqual((await t.pending(t.ana)).mine.map((m: { state: string }) => m.state), ['counted'])
  // Revanche na mesma sala: só histórico.
  assert.equal((await t.send(t.ana, true)).data.ranked, undefined)
  await t.send(t.beto, false)
  await t.passRanked(CONFIRM * 2)
  assert.deepEqual(await t.rank(), WON)
  assert.equal((await t.prof('ana')).wins, 2)
  assert.equal(t.rankedStorage.m.size, 0)
})

test('ranking: resultado inventado não dá pontos', async () => {
  const t = await setup()
  const caio = await t.reg('caio')
  await t.send(t.ana, true, '', { quick: true })
  await t.send(t.ana, true, 'NADA1', { quick: true })
  await t.quick(t.ana, t.beto, 'SALA1')
  assert.equal((await t.send(caio, true)).data.ranked, undefined, 'quem não estava na partida')
  await t.send(t.ana, true)
  await t.send(t.ana, false) // não dá para responder pelos dois lados
  assert.deepEqual(await t.rank(), {})
  // A conta vem da sessão: dizer que é outra não adianta. Sem login, ou a mesma conta em duas abas, não vale.
  await t.call('POST', '/api/queue', { id: 'x1', name: 'X', mode: 'virtual', code: 'FALSA' }, { 'x-user': 'beto' })
  assert.equal((await t.call('POST', '/api/queue', { id: 'x2', name: 'Y', mode: 'virtual', code: 'OUTRA' }, auth(t.ana))).data.ranked, false)
  await t.call('POST', '/api/queue', { id: 'x1', name: 'X', mode: 'virtual', code: 'FALSA' })
  assert.equal((await t.quick(t.ana, t.ana, 'MESMA')).g.ranked, false)
})

test('ranking: os dois dizem que venceram, ninguém pontua', async () => {
  const t = await setup()
  await t.quick(t.ana, t.beto, 'SALA1')
  await t.send(t.ana, true)
  assert.equal((await t.send(t.beto, true)).data.ranked.state, 'void')
  assert.deepEqual(await t.rank(), {})
  assert.deepEqual([(await t.prof('ana')).wins, (await t.prof('beto')).wins], [1, 1])
})

test('ranking: quem perdeu admite e o vencedor já fechou a página', async () => {
  const t = await setup()
  await t.quick(t.ana, t.beto, 'SALA1')
  await t.send(t.beto, false)
  assert.deepEqual(await t.rank(), {})
  await t.passRanked(16_000)
  assert.deepEqual(await t.rank(), WON)
  const [m] = (await t.prof('ana')).recent
  assert.deepEqual([m.won, m.opp, m.leader, m.oppLeader], [true, 'guest', 'OP01-001', 'OP02-001'])
  assert.equal((await t.send(t.ana, true)).data.ranked.state, 'counted') // chegou atrasado: não soma de novo
  assert.deepEqual(await t.rank(), WON)
  assert.equal((await t.prof('ana')).wins, 1)
})

test('ranking: quem perdeu fechou a página e confirma depois', async () => {
  const t = await setup()
  await t.call('POST', '/api/friends', { name: 'beto' }, auth(t.ana))
  await t.quick(t.ana, t.beto, 'SALA1')
  assert.deepEqual((await t.pending(t.beto)).ask, [])
  await t.send(t.ana, true)
  const ask = (await t.pending(t.beto)).ask
  assert.deepEqual([ask.length, ask[0].opp], [1, 'host'])
  assert.deepEqual((await t.pending(t.ana)).ask, [])
  assert.equal((await t.confirm(t.ana, true)).status, 404)
  assert.equal((await t.confirm(t.beto, 'sim')).status, 400)
  assert.equal((await t.confirm(t.beto, true)).status, 200)
  assert.deepEqual(await t.rank(), WON)
  assert.equal((await t.confirm(t.beto, true)).status, 404)
  // Também entra no placar entre amigos.
  assert.equal((await t.call('GET', '/api/friends/versus', undefined, auth(t.ana))).data.versus.beto.wins, 1)
  assert.equal((await t.call('GET', '/api/result/pending')).status, 401)
})

test('ranking: quem não perdeu nega, e sem resposta em 7 dias também não vale', async () => {
  const t = await setup()
  await t.quick(t.ana, t.beto, 'SALA1')
  await t.send(t.ana, true)
  assert.equal((await t.confirm(t.beto, false)).status, 200)
  assert.equal((await t.prof('beto')).user, undefined)
  await t.quick(t.ana, t.beto, 'SALA2')
  await t.send(t.ana, true, 'SALA2')
  await t.passRanked(CONFIRM - 3600_000)
  assert.equal((await t.pending(t.beto)).ask.length, 1)
  await t.passRanked(2 * 3600_000)
  assert.deepEqual((await t.pending(t.beto)).ask, [])
  assert.deepEqual(await t.rank(), {})
  assert.equal((await t.prof('ana')).wins, 2)
})

test('ranking: banco fora do ar na hora, grava depois sem repetir', async () => {
  const t = await setup()
  await t.quick(t.ana, t.beto, 'SALA1')
  await t.send(t.ana, true)
  const real = globalThis.fetch
  let n = 0
  // A primeira gravação chega ao banco, mas a resposta se perde.
  globalThis.fetch = async (u, i) => {
    if (!String(u).endsWith('/match_record') || n++) return real(u, i)
    await real(u, i)
    return new Response('{}', { status: 500 })
  }
  assert.equal((await t.send(t.beto, false)).status, 500)
  await t.passRanked(61_000)
  globalThis.fetch = real
  assert.deepEqual(await t.rank(), WON)
  assert.deepEqual([(await t.prof('ana')).wins, (await t.prof('beto')).losses], [1, 1])
})
