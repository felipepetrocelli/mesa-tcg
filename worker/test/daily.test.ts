import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { dailyNumber } from '../../shared/daily.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts;'))

// Longe do dia nº 1, para ter ontem e anteontem.
const NOW = Date.parse('2027-01-10T15:00:00Z')
const N = dailyNumber(NOW)

async function setup(...users: string[]) {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const as: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of users) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    as[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
  }
  const ev = async (u: string, kind: string, tries = 0, n = N) => (await as[u]('POST', '/api/daily/event', { n, kind, tries })).data
  const rank = async (u: string, q = '') => (await as[u]('GET', `/api/daily/rank${q}`)).data
  return { ...t, as, ev, rank }
}

test('desafio: o servidor conta as tentativas e a primeira vitória é definitiva', async (c) => {
  c.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { call, ev, rank } = await setup('ana')
  assert.equal((await call('POST', '/api/daily/event', { n: N, kind: 'start' })).status, 401)
  await ev('ana', 'start', 1)
  // O navegador foi limpo e diz que é a primeira tentativa: o servidor lembra da outra.
  assert.equal((await ev('ana', 'start', 1)).play.tries, 2)
  assert.deepEqual(await ev('ana', 'solved', 1), { n: N, play: { tries: 2, hint: false, seen: false, solved: true, ranked: true }, days: [N] })
  // Depois de resolvido nada muda.
  for (const k of ['start', 'hint', 'seen', 'solved']) assert.equal((await ev('ana', k, 9)).play.tries, 2)
  const r = await rank('ana')
  assert.deepEqual(r, { n: N, total: 1, list: [{ user: 'ana', pos: 1, tries: 2, hint: false }], me: { user: 'ana', pos: 1, tries: 2, hint: false } })
})

test('desafio: vitória sem tentativa aberta, com a solução vista ou jogada fora da conta não entra no ranking', async (c) => {
  c.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { as, ev, rank } = await setup('ana', 'beto', 'caio', 'duda')
  assert.deepEqual((await ev('ana', 'solved', 1)).play, { tries: 1, hint: false, seen: false, solved: true, ranked: false })
  await ev('beto', 'start', 1)
  await ev('beto', 'seen', 1)
  await ev('beto', 'start', 2)
  assert.equal((await ev('beto', 'solved', 2)).play.solved, false)
  // Jogou sem conta e depois entrou: conta para a sequência, não para o ranking.
  const s = (await as.caio('POST', '/api/daily', { n: N, play: { tries: 3, hint: true, seen: false }, days: [N - 1, N, N + 1, 'x', -2] })).data
  assert.deepEqual(s, { n: N, play: { tries: 3, hint: true, seen: false, solved: true, ranked: false }, days: [N - 1, N] })
  // Uma tentativa aberta não transforma em vitória do ranking o que chega pela sincronização.
  await ev('duda', 'start', 1)
  assert.equal((await as.duda('POST', '/api/daily', { n: N, play: null, days: [N] })).data.play.ranked, false)
  assert.equal((await rank('ana')).total, 0)
  // As tentativas feitas antes do login contam.
  const { ev: ev2, as: as2 } = await setup('eva')
  await as2.eva('POST', '/api/daily', { n: N, play: { tries: 4 }, days: [] })
  assert.equal((await ev2('eva', 'start', 1)).play.tries, 5)
})

test('desafio: só o de hoje começa; o de ontem ainda termina', async (c) => {
  c.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { as, ev, rank } = await setup('ana')
  await ev('ana', 'start', 1)
  c.mock.timers.setTime(NOW + 86400_000)
  const post = async (n: unknown, kind: string) => (await as.ana('POST', '/api/daily/event', { n, kind, tries: 1 })).status
  assert.deepEqual([await post(N, 'start'), await post(N - 1, 'solved'), await post(N + 2, 'start'), await post(1.5, 'start'), await post(N + 1, 'x')], [409, 409, 409, 409, 400])
  assert.equal((await ev('ana', 'solved', 1)).play.ranked, true)
  assert.equal((await rank('ana')).total, 0)
  assert.equal((await rank('ana', `?n=${N}`)).total, 1)
  assert.equal((await as.ana('GET', `/api/daily/rank?n=${N + 5}`)).status, 400)
  assert.equal((await as.ana('POST', '/api/daily', { n: N + 5 })).status, 400)
})

test('ranking do desafio: sem dica antes, menos tentativas, empate e só amigos', async (c) => {
  c.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { as, ev, call } = await setup('ana', 'beto', 'caio', 'duda')
  const play = async (u: string, tries: number, hint = false) => {
    if (hint) await ev(u, 'hint')
    for (let i = 1; i <= tries; i++) await ev(u, 'start', i)
    await ev(u, 'solved', tries)
  }
  await play('duda', 1, true)
  await play('ana', 3)
  await play('beto', 2)
  await play('caio', 2)
  const names = (r: any) => r.list.map((x: any) => [x.user, x.pos])
  // Visitante vê o geral; a lista de amigos pede login.
  const all = (await call('GET', '/api/daily/rank')).data
  assert.deepEqual([names(all), all.me, all.total], [[['beto', 1], ['caio', 1], ['ana', 3], ['duda', 4]], null, 4])
  assert.equal((await call('GET', '/api/daily/rank?friends=1')).status, 401)
  await as.ana('POST', '/api/friends', { name: 'duda' })
  await as.caio('POST', '/api/friends', { name: 'ana' })
  assert.deepEqual(names((await as.ana('GET', '/api/daily/rank?friends=1')).data), [['caio', 1], ['ana', 2], ['duda', 3]])
})
