/** O servidor como fica publicado (sem DIGITAL): só aceita partida com cartas físicas. */
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../index.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

const MIN = 60_000
const GONE = { status: 400, data: { error: 'O deck virtual saiu do app. Recarregue a página para jogar com cartas físicas.' } }
const OLD = ['virtual', undefined, 'outro']
let db: Awaited<ReturnType<typeof startSupabase>>
let realFetch: typeof fetch
before(async () => {
  db = await startSupabase()
  realFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => (String(input).startsWith('https://fcm.googleapis.com/') ? new Response(null, { status: 201 }) : realFetch(input, init))
})
after(async () => {
  globalThis.fetch = realFetch
  await db.stop()
})

test('fila: só cartas físicas', async () => {
  const { call } = makeEnv({ DIGITAL: '' })
  const go = (id: string, mode?: string) => call('POST', '/api/queue', { id, name: id, mode, code: `SALA${id}` })
  for (const mode of OLD) assert.deepEqual(await go('A', mode), GONE)
  assert.deepEqual((await call('GET', '/api/queue')).data, { waiting: 0 })
  assert.equal((await go('A', 'fisico')).data.status, 'waiting')
  assert.equal((await go('B', 'fisico')).data.status, 'matched')
  assert.equal((await call('DELETE', '/api/queue?id=A')).status, 200)
})

test('salas abertas: só cartas físicas', async () => {
  const { call, env } = makeEnv({ DIGITAL: '1' })
  const post = (path: string, id: string, extra: object) => call('POST', `/api/rooms${path}`, { id, name: `N-${id}`, code: `SALA${id}`, ...extra })
  await post('', 'V', { mode: 'virtual' })
  await post('', 'F', { mode: 'fisico' })
  const both = (await post('/list', 'X', {})).data.rooms as { id: string; name: string }[]
  assert.deepEqual(both.map((r) => r.name), ['N-V', 'N-F'])
  env.DIGITAL = ''
  // O app pede a lista sem dizer o modo.
  const rooms = (await post('/list', 'X', {})).data.rooms
  assert.deepEqual(rooms.map((r: { name: string; mode: string }) => [r.name, r.mode]), [['N-F', 'fisico']])
  for (const mode of OLD) {
    assert.deepEqual(await post('', 'A', { mode }), GONE)
    assert.deepEqual(await post('/join', 'X', { mode, room: rooms[0].id }), GONE)
  }
  assert.equal((await post('/join', 'X', { mode: 'fisico', room: both[0].id })).status, 409, 'sala antiga não abre')
  assert.deepEqual((await post('/join', 'X', { mode: 'fisico', room: rooms[0].id })).data, { code: 'SALAF', opp: 'N-F' })
  assert.equal((await call('DELETE', '/api/rooms?id=V')).status, 200)
})

test('convite e agenda: recusam o deck virtual, mas a partida já marcada continua valendo', async () => {
  const t = makeEnv({ ...SUPABASE, DIGITAL: '' })
  t.DB.data.set('db:mode', 'supabase2')
  const as: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of ['ana', 'beto']) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    as[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
    await as[u]('POST', '/api/push/sub', { endpoint: `https://fcm.googleapis.com/fcm/send/${u}`, cid: u })
  }
  await as.ana('POST', '/api/friends', { name: 'beto' })
  const inbox = async (u: string) => (await t.call('POST', '/api/push/inbox', { endpoint: `https://fcm.googleapis.com/fcm/send/${u}` })).data.msgs as { title: string; body: string }[]
  await inbox('beto')

  assert.deepEqual(await as.ana('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD12', mode: 'virtual' }), GONE)
  let at = Date.now() + 120 * MIN
  for (const mode of OLD) assert.deepEqual(await as.ana('POST', '/api/meetups', { to: 'beto', at, mode }), GONE)
  assert.deepEqual(await inbox('beto'), [], 'pedido recusado não avisa ninguém')

  assert.equal((await as.ana('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD12', mode: 'fisico' })).data.sent, 1)
  const novo = (await as.ana('POST', '/api/meetups', { to: 'beto', at, mode: 'fisico' })).data.meetup
  assert.equal(novo.mode, 'fisico')
  await as.ana('DELETE', `/api/meetups/${novo.id}`)
  await inbox('beto')

  // Marcada antes da mudança.
  t.env.DIGITAL = '1'
  const { id } = (await as.ana('POST', '/api/meetups', { to: 'beto', at, mode: 'virtual' })).data.meetup
  t.env.DIGITAL = ''
  await inbox('beto')
  // Cada aviso toma o lugar do anterior da mesma partida: leio a cada passo.
  const titles: string[] = []
  const read = async () => {
    for (const m of [...(await inbox('ana')), ...(await inbox('beto'))]) {
      titles.push(m.title)
      assert.doesNotMatch(JSON.stringify(m), /digital|virtual/i)
    }
  }
  at += 10 * MIN
  assert.equal((await as.beto('POST', `/api/meetups/${id}/move`, { at })).status, 200)
  await read()
  assert.equal((await as.ana('POST', `/api/meetups/${id}/accept`, { at })).status, 200)
  await read()
  assert.equal((await as.ana('GET', '/api/meetups')).data.meetups[0].mode, 'virtual', 'o dado salvo não muda')
  await db.pg.exec(`update meetups set starts_at = starts_at - interval '110 minutes'`)
  await worker.scheduled({ cron: '*/5 * * * *' }, t.env as never)
  await read()
  assert.deepEqual((await as.beto('POST', `/api/meetups/${id}/enter`)).data, { code: id, host: false })
  await read()
  await as.ana('DELETE', `/api/meetups/${id}`)
  await read()
  assert.deepEqual(titles, ['Outro horário', 'Partida confirmada', 'Partida chegando', 'Partida chegando', 'Seu oponente chegou', 'Partida desmarcada'])
})

test('funções do jogo digital: rotas fechadas, com e sem login', async () => {
  const { call } = makeEnv({ DIGITAL: '' })
  for (const p of ['/api/highlights', '/api/highlights/abc/replay', '/api/daily/rank', '/api/challenges', '/api/lessons', '/api/training'])
    for (const m of ['GET', 'POST']) assert.equal((await call(m, p, m === 'POST' ? {} : undefined)).status, 410, `${m} ${p}`)
})

test('limpeza diária: destaques e desafios vencidos saem, os outros ficam', async () => {
  await db.pg.exec(`insert into accounts (name, salt, hash) values ('limpa1', 'x', 'x'), ('limpa2', 'x', 'x');
    insert into highlights (id, player, opponent, status, room, won, played_at, created_at, shown_at, turns, low, swings) values
      ('velho', 'limpa1', 'limpa2', 'shown', 'A', true, now(), now() - interval '181 days', now(), 9, 1, 1),
      ('parado', 'limpa1', 'limpa2', 'pending', 'B', true, now(), now() - interval '8 days', null, 9, 1, 1),
      ('novo', 'limpa1', 'limpa2', 'shown', 'C', true, now(), now() - interval '8 days', now(), 9, 1, 1);
    insert into challenges (code, author, title, board, created_at) values
      ('VELHO1', 'limpa1', 'x', '{}', now() - interval '366 days'), ('NOVO11', 'limpa1', 'y', '{}', now() - interval '300 days');
    select daily_cleanup();`)
  const ids = async (sql: string) => (await db.pg.query(sql)).rows.map((r) => Object.values(r as object)[0])
  assert.deepEqual(await ids('select id from highlights'), ['novo'])
  assert.deepEqual(await ids('select code from challenges'), ['NOVO11'])
})
