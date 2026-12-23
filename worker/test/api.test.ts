import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forgetVersus } from '../db/versus.ts'
import { recordMatch } from '../db/profiles.ts'
import { makeEnv } from './fakes.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })

test('site estático e rota desconhecida', async () => {
  const { call } = makeEnv()
  assert.equal((await call('GET', '/')).data, 'site')
  assert.equal((await call('GET', '/api/nada', undefined)).status, 401)
  assert.equal((await call('OPTIONS', '/api/decks')).status, 200)
})

test('prévia de PR sem banco: o site abre e a API avisa', async () => {
  const { env, call } = makeEnv()
  delete (env as Partial<typeof env>).DB
  assert.equal((await call('GET', '/')).data, 'site')
  const r = await call('POST', '/api/login', { user: 'ana', pass: 'segredo1' })
  assert.equal(r.status, 503)
  assert.match(r.data.error, /prévia/)
})

test('cadastro, login, sessão e logout', async () => {
  const { call, DB } = makeEnv()
  assert.equal((await call('POST', '/api/register', { user: 'ab', pass: '123456' })).status, 400)
  assert.equal((await call('POST', '/api/register', { user: 'Ana', pass: '123' })).status, 400)
  const reg = await call('POST', '/api/register', { user: 'Ana', pass: 'segredo1' })
  assert.equal(reg.status, 200)
  assert.equal(reg.data.user, 'ana')
  assert.equal((await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).status, 409)
  assert.equal((await call('POST', '/api/login', { user: 'ana', pass: 'errada1' })).status, 401)
  assert.equal(DB.data.get('fails:ana'), '1')
  const log = await call('POST', '/api/login', { user: 'ANA', pass: 'segredo1' })
  assert.equal(log.status, 200)
  assert.equal(DB.data.has('fails:ana'), false)
  const me = await call('GET', '/api/me', undefined, auth(log.data.token))
  assert.deepEqual(me.data, { user: 'ana', admin: false, recovery: true, social: false })
  assert.equal((await call('POST', '/api/logout', undefined, auth(log.data.token))).status, 200)
  assert.equal((await call('GET', '/api/me', undefined, auth(log.data.token))).status, 401)
})

test('trava de login depois de 10 erros', async () => {
  const { call } = makeEnv()
  await call('POST', '/api/register', { user: 'bia', pass: 'segredo1' })
  for (let i = 0; i < 10; i++) await call('POST', '/api/login', { user: 'bia', pass: 'errada1' })
  assert.equal((await call('POST', '/api/login', { user: 'bia', pass: 'segredo1' })).status, 429)
})

test('decks salvos, amigos e deck compartilhado', async () => {
  const { call } = makeEnv()
  const a = (await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token
  const b = (await call('POST', '/api/register', { user: 'beto', pass: 'segredo1' })).data.token
  assert.deepEqual((await call('GET', '/api/decks', undefined, auth(a))).data, { decks: [] })
  const decks = [{ name: 'Vermelho', leader: 'OP01-001', cards: { 'OP01-016': 4 }, public: true, versions: [{ id: 'a', at: 1, leader: 'OP01-001', cards: { 'OP01-016': 3 }, res: { x: [1, 2, 0, 0] } }] }, { name: 'Secreto', cards: {} }]
  assert.equal((await call('PUT', '/api/decks', { decks }, auth(a))).status, 200)
  assert.deepEqual((await call('GET', '/api/decks', undefined, auth(a))).data, { decks })
  assert.equal((await call('PUT', '/api/decks', 'x{', auth(a))).status, 400)

  assert.equal((await call('GET', '/api/decks/friend?u=ana', undefined, auth(b))).status, 403)
  assert.equal((await call('POST', '/api/friends', { name: 'ninguem' }, auth(b))).status, 404)
  assert.equal((await call('POST', '/api/friends', { name: 'ana' }, auth(b))).status, 200)
  const fr = await call('GET', '/api/friends', undefined, auth(b))
  assert.deepEqual(fr.data, { friends: [{ user: 'ana', seen: 0 }] })
  const pub = await call('GET', '/api/decks/friend?u=ana', undefined, auth(b))
  assert.deepEqual(pub.data, { decks: [{ name: 'Vermelho', leader: 'OP01-001', cards: { 'OP01-016': 4 } }] })

  assert.equal((await call('POST', '/api/decks/share', { to: 'ana', deck: { name: 'Presente', cards: { 'OP01-016': 4, lixo: 2 } } }, auth(b))).status, 200)
  const inbox = await call('GET', '/api/decks/inbox', undefined, auth(a))
  assert.equal(inbox.data.decks.length, 1)
  assert.equal(inbox.data.decks[0].from, 'beto')
  assert.deepEqual(inbox.data.decks[0].deck, { name: 'Presente', leader: null, cards: { 'OP01-016': 4 } })
  await call('DELETE', `/api/decks/inbox?id=${inbox.data.decks[0].id}`, undefined, auth(a))
  assert.deepEqual((await call('GET', '/api/decks/inbox', undefined, auth(a))).data, { decks: [] })

  assert.equal((await call('POST', '/api/friends/invite', { to: 'ana', code: 'abc123' }, auth(b))).data.sent, 0)
  await call('DELETE', '/api/friends?u=ana', undefined, auth(b))
  assert.deepEqual((await call('GET', '/api/friends', undefined, auth(b))).data, { friends: [] })
})

test('resultado, perfil e ranking', async () => {
  const { call, env } = makeEnv()
  const a = (await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token
  const row = { at: Date.now(), opp: 'x', leader: 'OP01-001', oppLeader: '', deck: '', turns: 7, quick: true }
  assert.equal((await recordMatch(env.DB, 'ana', { ...row, won: true })).points, 3)
  assert.equal((await recordMatch(env.DB, 'ana', { ...row, won: false })).points, 2)
  await call('POST', '/api/result', { won: true, quick: false }, auth(a))
  const prof = (await call('GET', '/api/profile?u=ana')).data
  assert.equal(prof.wins, 2)
  assert.equal(prof.losses, 1)
  assert.deepEqual(prof.leaders, { 'OP01-001': { w: 1, l: 1 } })
  assert.equal(prof.recent.length, 3)
  const rank = (await call('GET', '/api/ranking?season=all')).data
  assert.deepEqual(rank.list, [{ user: 'ana', points: 2, wins: 1, losses: 1 }])
  const cur = (await call('GET', '/api/ranking')).data
  assert.equal(cur.season, cur.current)
  assert.equal(cur.list[0].points, 2)
  assert.equal((await call('GET', '/api/profile?u=zzz')).status, 404)
})

test('placar entre amigos: só a derrota declarada conta, e os dois veem igual', async () => {
  const { call, DB } = makeEnv()
  const reg = async (user: string) => (await call('POST', '/api/register', { user, pass: 'segredo1' })).data.token
  const [a, b, c] = [await reg('ana'), await reg('beto'), await reg('caio')]
  const lose = (t: string, vs: string) => call('POST', '/api/result', { won: false, vs, leader: 'OP01-001', oppLeader: 'OP02-001', turns: 6 }, auth(t))
  const versus = async (t: string) => (await call('GET', '/api/friends/versus', undefined, auth(t))).data.versus
  // Passa o tempo entre uma partida e outra.
  const later = () => {
    for (const [k, v] of DB.data) if (k.startsWith('versus:')) DB.data.set(k, v.replace(/"at":(\d+)/g, (_, n) => `"at":${Number(n) - 60_000}`))
  }

  await lose(a, 'beto') // ainda não são amigos
  await call('POST', '/api/friends', { name: 'beto' }, auth(a))
  await call('POST', '/api/friends', { name: 'ana' }, auth(b))
  assert.deepEqual(await versus(a), { beto: { wins: 0, losses: 0, recent: [] } })

  await lose(a, 'Beto')
  await lose(a, 'beto') // mesmo resultado mandado duas vezes
  await call('POST', '/api/result', { won: true, vs: 'ana' }, auth(b)) // vitória declarada não soma de novo
  later()
  await lose(a, 'beto')
  later()
  await lose(b, 'ana')
  await lose(c, 'ana') // não é amigo
  await lose(a, 'ana')
  const va = (await versus(a)).beto, vb = (await versus(b)).ana
  assert.deepEqual([va.wins, va.losses], [1, 2])
  assert.deepEqual([vb.wins, vb.losses], [2, 1])
  assert.deepEqual(va.recent.map((r: { won: boolean }) => r.won), [true, false, false])
  assert.deepEqual([va.recent[0].leader, va.recent[0].oppLeader], ['OP02-001', 'OP01-001'])
  assert.deepEqual([vb.recent[0].leader, vb.recent[0].oppLeader], ['OP01-001', 'OP02-001'])
  assert.equal((await call('GET', '/api/friends/versus')).status, 401)

  await forgetVersus(DB, 'ana')
  assert.deepEqual([...DB.data.keys()].filter((k) => k.startsWith('versus:')), [])
})

test('feedback: qualquer um manda, só admin lê', async () => {
  const { call } = makeEnv()
  const adm = (await call('POST', '/api/register', { user: 'admin1', pass: 'segredo1' })).data.token
  const u = (await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token
  assert.equal((await call('POST', '/api/feedback', { text: 'oi' })).status, 400)
  assert.equal((await call('POST', '/api/feedback', { kind: 'bug', text: 'Carta sumiu' }, auth(u))).status, 200)
  assert.equal((await call('GET', '/api/feedback', undefined, auth(u))).status, 403)
  assert.deepEqual((await call('GET', '/api/feedback/unread', undefined, auth(u))).data, { unread: 0, photos: 0 })
  assert.deepEqual((await call('GET', '/api/me', undefined, auth(adm))).data, { user: 'admin1', admin: true, recovery: true, social: false })
  assert.equal((await call('GET', '/api/feedback/unread', undefined, auth(adm))).data.unread, 1)
  const list = (await call('GET', '/api/feedback', undefined, auth(adm))).data.list
  assert.equal(list.length, 1)
  assert.equal(list[0].user, 'ana')
  assert.equal(list[0].kind, 'bug')
  await call('PUT', '/api/feedback', { id: list[0].id, done: true }, auth(adm))
  assert.equal((await call('GET', '/api/feedback', undefined, auth(adm))).data.list[0].done, true)
  await call('PUT', '/api/feedback', { id: list[0].id, remove: true }, auth(adm))
  assert.deepEqual((await call('GET', '/api/feedback', undefined, auth(adm))).data.list, [])
})

test('replay e correções do reconhecimento', async () => {
  const { call } = makeEnv()
  assert.equal((await call('POST', '/api/replay', { match: { frames: 1 } })).status, 400)
  const rp = await call('POST', '/api/replay', { match: { frames: [1], log: ['a'] } })
  assert.equal(rp.status, 200)
  assert.deepEqual((await call('GET', `/api/replay/${rp.data.id}`)).data, { match: { frames: [1], log: ['a'] } })
  assert.equal((await call('GET', '/api/replay/naoexiste')).status, 404)

  assert.equal((await call('POST', '/api/learned', { id: 'OP01-016', feat: [1, 2] })).status, 400)
  const feat = Array.from({ length: 128 }, (_, i) => (i % 200) - 100)
  assert.equal((await call('POST', '/api/learned', { id: 'OP01-016', feat })).status, 200)
  const got = (await call('GET', '/api/learned')).data
  assert.equal(got.entries.length, 1)
  assert.equal(got.entries[0].id, 'OP01-016')
})

test('fila da partida rápida', async () => {
  const { call } = makeEnv()
  assert.equal((await call('POST', '/api/queue', { id: 'p1', name: 'Ana', mode: 'virtual', code: 'AAAA' })).data.status, 'waiting')
  assert.deepEqual((await call('GET', '/api/queue')).data, { waiting: 1 })
  const g = (await call('POST', '/api/queue', { id: 'p2', name: 'Beto', mode: 'virtual', code: 'BBBB' })).data
  assert.deepEqual(g, { status: 'matched', role: 'guest', code: 'AAAA', opp: 'Ana', ranked: false })
  const h = (await call('POST', '/api/queue', { id: 'p1', name: 'Ana', mode: 'virtual', code: 'AAAA' })).data
  assert.deepEqual(h, { status: 'matched', role: 'host', code: 'AAAA', opp: 'Beto', ranked: false })
})

test('torneio com controle de versão', async () => {
  const { call } = makeEnv()
  const c = await call('POST', '/api/tourney', { name: 'Copa', rounds: [], pids: ['a', 'b'] })
  assert.match(c.data.code, /^[A-Z0-9]{5}$/)
  const t = (await call('GET', `/api/tourney/${c.data.code}`)).data
  assert.equal(t.v, 1)
  assert.equal(t.data.name, 'Copa')
  const ok = await call('PUT', `/api/tourney/${c.data.code}`, { v: 1, data: { ...t.data, rounds: [[]] } }, { 'x-cid': 'a' })
  assert.equal(ok.data.v, 2)
  const stale = await call('PUT', `/api/tourney/${c.data.code}`, { v: 1, data: t.data })
  assert.equal(stale.status, 409)
  assert.equal((await call('GET', '/api/tourney/ZZZZZ')).status, 404)
})

test('torneio: a conta vale em qualquer aparelho, e ninguém põe a conta de outro', async () => {
  const { call } = makeEnv()
  const reg = async (user: string) => auth((await call('POST', '/api/register', { user, pass: 'segredo1' })).data.token)
  const ana = await reg('ana'), beto = await reg('beto')
  const copa = { name: 'Copa', rounds: [], owner: 'u:ana', pids: ['u:ana'] }
  assert.equal((await call('POST', '/api/tourney', copa)).status, 403)
  assert.equal((await call('POST', '/api/tourney', copa, beto)).status, 403)
  const path = `/api/tourney/${(await call('POST', '/api/tourney', copa, ana)).data.code}`
  const both = { ...copa, pids: ['u:ana', 'u:beto'] }
  assert.equal((await call('PUT', path, { v: 1, data: both }, ana)).status, 403)
  assert.equal((await call('PUT', path, { v: 1, data: both }, beto)).status, 200)
  // Quem já está lá não atrapalha: visitante sem conta entra e a versão antiga continua recusada.
  assert.equal((await call('PUT', path, { v: 2, data: { ...both, pids: [...both.pids, 'cid1'] } })).status, 200)
  assert.equal((await call('PUT', path, { v: 2, data: both }, ana)).status, 409)
})

test('estatísticas de uso e online', async () => {
  const { call } = makeEnv()
  const adm = (await call('POST', '/api/register', { user: 'admin1', pass: 'segredo1' })).data.token
  await call('POST', '/api/stats/hit', { cid: 'c1', ev: 'visit' })
  await call('POST', '/api/stats/hit', { cid: 'c1', ev: 'quick', leader: 'OP01-001', mode: 'virtual' }, auth(adm))
  const s = (await call('GET', '/api/stats', undefined, auth(adm))).data
  assert.equal(s.online, 1)
  assert.equal(s.days[0].s.users, 1)
  assert.deepEqual(s.days[0].s.ev, { visit: 1, quick: 1 })
  assert.deepEqual(s.days[0].s.leaders, { 'OP01-001': 1 })
})

test('estatísticas: cada pessoa conta uma vez, no dia e no período', async (t) => {
  const { call } = makeEnv()
  const reg = async (user: string) => auth((await call('POST', '/api/register', { user, pass: 'segredo1' })).data.token)
  const adm = await reg('admin1'), ana = await reg('ana')
  const hit = (cid: string, headers = {}, ev = 'visit') => call('POST', '/api/stats/hit', { cid, ev }, headers)
  const stats = async () => {
    const { days, unique } = (await call('GET', '/api/stats', undefined, adm)).data
    return { days: days.map((d: { s: { users: number } }) => d.s.users), ...unique }
  }
  const now = Date.now()
  let clock = now - 10 * 86400_000
  t.mock.method(Date, 'now', () => clock)
  await hit('antigo')
  clock = now - 86400_000
  await hit('pc')
  await hit('celular')
  await hit('visitante')
  assert.deepEqual(await stats(), { days: [3, 1], week: 3, month: 4 })
  // Ana entra na conta nos dois aparelhos: vira uma pessoa só, também ontem. Quem não tem conta segue pelo navegador.
  clock = now
  await hit('pc', ana)
  await hit('celular', ana, 'online')
  await hit('celular', ana)
  await hit('visitante')
  assert.deepEqual(await stats(), { days: [2, 2, 1], week: 2, month: 3 })
  // Conta apagada: a ligação com os navegadores some.
  assert.equal((await call('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' }, ana)).status, 200)
  assert.deepEqual(await stats(), { days: [3, 3, 1], week: 3, month: 4 })
})

test('push: chave pública e aparelho inválido', async () => {
  const { call } = makeEnv()
  const k = await call('GET', '/api/push/key')
  assert.equal(typeof k.data.key, 'string')
  assert.equal((await call('POST', '/api/push/sub', { endpoint: 'http://mal' })).status, 400)
  assert.deepEqual((await call('POST', '/api/push/inbox', { endpoint: 'x' })).data, { msgs: [] })
})
