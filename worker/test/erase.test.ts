import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accountFor } from '../routes/oauth.ts'
import { recordMatch } from '../db/profiles.ts'
import { makeEnv } from './fakes.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
const del = '/api/me/delete'

test('apagar conta: some tudo o que é dela e o resto fica', async () => {
  const { call, DB, env, quick, rankedStorage } = makeEnv()
  const reg = async (user: string) => (await call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string
  const ana = await reg('ana'), beto = await reg('beto'), adm = await reg('admin1')
  const outra = (await call('POST', '/api/login', { user: 'ana', pass: 'segredo1' })).data.token
  // Usa tudo o que guarda dado da conta.
  await call('PUT', '/api/decks', { decks: [{ name: 'Vermelho', cards: {} }] }, auth(ana))
  await call('PUT', '/api/collection', { base: 0, cards: { 'OP01-016': 4 } }, auth(ana))
  await call('POST', '/api/friends', { name: 'ana' }, auth(beto))
  await call('POST', '/api/friends', { name: 'admin1' }, auth(beto))
  await call('POST', '/api/friends', { name: 'beto' }, auth(ana))
  await call('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD12', mode: 'virtual' }, auth(ana))
  await call('POST', '/api/decks/share', { to: 'ana', deck: { name: 'Presente', cards: {} } }, auth(beto))
  await call('POST', '/api/decks/share', { to: 'admin1', deck: { name: 'x', cards: {} } }, auth(ana))
  for (const u of ['ana', 'beto']) await recordMatch(env.DB, u, { at: Date.now(), won: true, quick: true, opp: 'x', leader: 'OP01-001', oppLeader: '', deck: '', turns: 5 })
  await quick(ana, beto, 'SALA1')
  await quick(beto, adm, 'SALA2')
  await call('POST', '/api/result', { won: false, vs: 'beto' }, auth(ana))
  await call('POST', '/api/result', { won: false, vs: 'ana' }, auth(beto))
  await call('POST', '/api/result', { won: false, vs: 'admin1' }, auth(beto))
  assert.ok(DB.data.has('versus:ana:beto') && DB.data.has('versus:beto:ana'))
  await call('POST', '/api/goals', { matches: [{ id: 'sala-1', at: Date.now(), kind: 'online', won: true, leader: 'OP01-001', turns: 5 }] }, auth(ana))
  await call('POST', '/api/push/sub', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', cid: 'c1' }, auth(ana))
  await call('POST', '/api/feedback', { kind: 'bug', text: 'a carta sumiu', contact: 'meu-contato' }, auth(ana))
  await call('POST', '/api/stats/hit', { cid: 'c1', ev: 'visit' }, auth(ana))
  await call('POST', '/api/admin/reset', { user: 'ana' }, auth(adm))
  DB.data.set('champions', JSON.stringify([{ season: '2026-10', top: [{ user: 'ana', points: 9 }, { user: 'beto', points: 3 }] }]))
  for (const k of ['user', 'decks', 'coll', 'dinbox', 'friends', 'profile', 'goals', 'reset', 'push:user', 'invrate']) assert.ok(DB.data.has(`${k}:ana`), `faltou preparar ${k}`)

  assert.equal((await call('POST', del, { confirm: 'ana', pass: 'segredo1' })).status, 401)
  assert.equal((await call('POST', del, { confirm: 'beto', pass: 'segredo1' }, auth(ana))).status, 400)
  assert.equal((await call('POST', del, { confirm: 'ana', pass: 'errada1' }, auth(ana))).status, 403)
  assert.ok(DB.data.has('user:ana'))
  assert.equal((await call('POST', del, { confirm: 'Ana', pass: 'segredo1' }, auth(ana))).status, 200)

  // Só podem sobrar: a hora que derruba as sessões e as próprias sessões (as duas expiram em 60 dias).
  const left = [...DB.data].filter(([k, v]) => /\bana\b/.test(k) || /"ana"|^ana$/.test(v)).map(([k]) => k.split(':')[0])
  assert.deepEqual([...new Set(left)].sort(), ['erased', 'session', 'since'])
  for (const t of [ana, outra]) assert.equal((await call('GET', '/api/me', undefined, auth(t))).status, 401)
  assert.equal((await call('PUT', '/api/decks', { decks: [] }, auth(outra))).status, 401)
  assert.equal((await call('POST', '/api/login', { user: 'ana', pass: 'segredo1' })).status, 401)
  assert.equal((await call('GET', '/api/profile?u=ana')).status, 404)

  assert.deepEqual([...DB.data.keys()].filter((k) => k.startsWith('versus:')), ['versus:beto:admin1'])
  assert.deepEqual([...rankedStorage.m.values()].map((m) => (m as { users: string[] }).users), [['beto', 'admin1']])
  // Os outros continuam iguais; a mensagem fica sem dono nem contato.
  assert.deepEqual((await call('GET', '/api/friends', undefined, auth(beto))).data.friends.map((f: { user: string }) => f.user), ['admin1'])
  assert.deepEqual((await call('GET', '/api/ranking')).data.list.map((r: { user: string }) => r.user), ['beto'])
  const fb = (await call('GET', '/api/feedback', undefined, auth(adm))).data.list
  assert.deepEqual([fb[0].text, fb[0].user, fb[0].contact], ['a carta sumiu', null, ''])

  // Quem pegar o nome depois começa do zero.
  const nova = await reg('ana')
  assert.deepEqual((await call('GET', '/api/decks', undefined, auth(nova))).data, { decks: [] })
  assert.deepEqual((await call('GET', '/api/collection', undefined, auth(nova))).data, { updated: 0, cards: {} })
  assert.equal((await call('GET', '/api/me', undefined, auth(ana))).status, 401)
  await call('POST', '/api/friends', { name: 'ana' }, auth(beto))
  assert.equal((await call('GET', '/api/friends', undefined, auth(beto))).data.friends.find((f: { user: string }) => f.user === 'ana').seen, 0)
})

test('apagar conta: senha tem trava e a conta do admin não sai', async () => {
  const { call, DB } = makeEnv()
  const ana = (await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })).data.token
  for (let i = 0; i < 10; i++) await call('POST', del, { confirm: 'ana', pass: 'errada1' }, auth(ana))
  assert.equal((await call('POST', del, { confirm: 'ana', pass: 'segredo1' }, auth(ana))).status, 429)
  const adm = (await call('POST', '/api/register', { user: 'admin1', pass: 'segredo1' })).data.token
  assert.equal((await call('POST', del, { confirm: 'admin1', pass: 'segredo1' }, auth(adm))).status, 403)
  assert.ok(DB.data.has('user:ana') && DB.data.has('user:admin1'))
})

test('apagar conta do Google: confirma só com o nome e solta a ligação', async () => {
  const { call, DB, env } = makeEnv()
  const name = await accountFor(env as never, 'google', { sub: '123', email: 'caio@x.com' })
  DB.data.set('session:t', name)
  assert.equal((await call('GET', '/api/me', undefined, auth('t'))).data.social, true)
  assert.equal((await call('POST', del, { confirm: 'outro' }, auth('t'))).status, 400)
  assert.equal((await call('POST', del, { confirm: name }, auth('t'))).status, 200)
  assert.ok(!DB.data.has('social:google:123') && !DB.data.has(`user:${name}`))
})
