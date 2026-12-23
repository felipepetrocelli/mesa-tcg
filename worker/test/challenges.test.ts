import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts;'))

const BOARD = { level: 2, turn: 5, me: { leader: 'OP13-001', chars: ['OP01-016*'], hand: ['OP01-016'], life: ['EB02-001'], deck: 'EB02-001x20', don: 5 }, opp: { leader: 'OP13-001', hand: [], life: ['EB02-001'], trash: 'OP01-016x2', deck: 'EB02-001x20', don: 0 } }

async function setup(...users: string[]) {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const as: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of users) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    as[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
  }
  const create = async (u: string, title = 'Ache a letal') => (await as[u]('POST', '/api/challenges', { title, board: BOARD })).data.challenge.code as string
  const ev = (u: string, code: string, kind: string, tries = 0) => as[u]('POST', `/api/challenges/${code}/event`, { kind, tries })
  return { ...t, as, create, ev }
}

test('desafio de amigo: criar confere o nome e a mesa, e guarda só o que é da mesa', async () => {
  const { call, as } = await setup('ana')
  const post = (b: unknown) => as.ana('POST', '/api/challenges', b)
  assert.equal((await call('POST', '/api/challenges', { title: 'x', board: BOARD })).status, 401)
  const me = (over: object) => ({ ...BOARD, me: { ...BOARD.me, ...over } })
  for (const board of [null, {}, { ...BOARD, level: 4 }, { ...BOARD, turn: 1 }, { ...BOARD, opp: null }, me({ leader: '<b>' }), me({ chars: Array(6).fill('OP01-016') }), me({ hand: ['OP01-016*'] }), me({ don: 11 }), me({ deck: '' }), me({ deck: 'OP01-016x99' }), me({ stage: 7 })])
    assert.equal((await post({ title: 'x', board })).status, 400, JSON.stringify(board))
  assert.equal((await post({ title: '  ', board: BOARD })).status, 400)
  const r = await post({ title: ' Ache a letal ', board: { ...BOARD, x: 1, me: { ...BOARD.me, y: 2 } } })
  assert.equal(r.status, 200)
  const { code, at, ...c } = r.data.challenge
  assert.match(code, /^[A-Z2-9]{6}$/)
  assert.ok(Math.abs(at - Date.now()) < 60_000)
  assert.deepEqual(c, { title: 'Ache a letal', author: 'ana', board: BOARD, me: null, results: [] })
})

test('desafio de amigo: só amigos recebem, uma vez, e a lista mostra o que é meu e o que chegou', async () => {
  const { as, create } = await setup('ana', 'beto', 'caio', 'duda')
  await as.ana('POST', '/api/friends', { name: 'beto' })
  await as.caio('POST', '/api/friends', { name: 'ana' })
  const code = await create('ana')
  const send = (u: string, to: unknown) => as[u]('POST', `/api/challenges/${code}/send`, { to })
  assert.equal((await send('ana', [])).status, 400)
  assert.equal((await send('beto', ['ana'])).status, 404)
  const r = (await send('ana', ['Beto', 'caio', 'duda', 'ana', 'ninguem', 3])).data
  assert.equal(r.added, 2)
  assert.deepEqual(r.challenge.results.map((x: any) => [x.user, x.tries]), [['beto', 0], ['caio', 0]])
  assert.equal((await send('ana', ['beto'])).data.added, 0)
  const list = async (u: string) => (await as[u]('GET', '/api/challenges')).data.challenges.map(({ at: _at, ...x }: any) => x)
  const line = { code, title: 'Ache a letal', author: 'ana', level: 2, leaders: ['OP13-001', 'OP13-001'], solved: 0, total: 2 }
  assert.deepEqual(await list('ana'), [{ ...line, me: null }])
  assert.deepEqual(await list('beto'), [{ ...line, me: { tries: 0, hint: false, seen: false, solved: false } }])
  assert.deepEqual(await list('duda'), [])
})

test('desafio de amigo: o placar conta tentativas, a vitória é definitiva e quem viu a solução não resolve', async () => {
  const { call, as, create, ev } = await setup('ana', 'beto', 'caio')
  const code = await create('ana')
  // Pelo link, sem conta ou antes de jogar: a mesa, sem o placar.
  const open = async (u?: string) => (await (u ? as[u]('GET', `/api/challenges/${code}`) : call('GET', `/api/challenges/${code}`))).data.challenge
  assert.deepEqual([(await open()).results, (await open('beto')).results, (await open()).board.turn], [null, null, 5])
  await ev('beto', code, 'start', 1)
  // O navegador foi limpo e diz que é a primeira: o servidor lembra da outra.
  assert.equal((await ev('beto', code, 'start', 1)).data.play.tries, 2)
  assert.deepEqual((await ev('beto', code, 'solved', 1)).data.play, { tries: 2, hint: false, seen: false, solved: true })
  assert.deepEqual((await ev('beto', code, 'seen', 9)).data.play, { tries: 2, hint: false, seen: false, solved: true })
  await ev('caio', code, 'seen')
  assert.equal((await ev('caio', code, 'solved', 1)).data.play.solved, false)
  assert.deepEqual((await open('ana')).results.map((x: any) => [x.user, x.tries, x.solved, x.seen]), [['beto', 2, true, false], ['caio', 1, false, true]])
  assert.equal((await open('caio')).results.length, 2)
  // Quem criou já sabe a resposta: não entra no placar.
  assert.equal((await ev('ana', code, 'start')).status, 404)
  assert.equal((await ev('beto', code, 'x')).status, 400)
  assert.equal((await ev('beto', 'ZZZZZZ', 'start')).status, 404)
})

test('desafio de amigo: bloqueio esconde, quem recebe tira da lista e apagar vale para todos', async () => {
  const { as, create } = await setup('ana', 'beto', 'caio')
  for (const u of ['beto', 'caio']) await as.ana('POST', '/api/friends', { name: u })
  const code = await create('ana')
  await as.ana('POST', `/api/challenges/${code}/send`, { to: ['beto', 'caio'] })
  const count = async (u: string) => (await as[u]('GET', '/api/challenges')).data.challenges.length
  assert.equal((await as.caio('DELETE', `/api/challenges/${code}`)).status, 200)
  assert.deepEqual([await count('ana'), await count('beto'), await count('caio')], [1, 1, 0])
  await db.pg.exec(`insert into blocks (id, account, blocked, name) values ('b1', 'beto', 'ana', 'ana')`)
  assert.equal(await count('beto'), 0)
  assert.equal((await as.beto('GET', `/api/challenges/${code}`)).status, 404)
  assert.equal((await as.ana('DELETE', `/api/challenges/${code}`)).status, 200)
  assert.equal((await as.ana('DELETE', `/api/challenges/${code}`)).status, 404)
  assert.equal(await count('ana'), 0)
})

test('desafio de amigo: no máximo 50 por conta', async () => {
  const { as, create } = await setup('ana')
  await create('ana')
  await db.pg.exec(`insert into challenges (code, author, title, board) select 'AAAA' || (n + 10), 'ana', 'x', '{}' from generate_series(1, 49) n`)
  assert.match((await as.ana('POST', '/api/challenges', { title: 'x', board: BOARD })).data.error, /50 desafios/)
})
