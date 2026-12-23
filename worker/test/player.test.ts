import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../index.ts'
import { recordMatch } from '../db/profiles.ts'
import { openDb } from '../db/open.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts;'))

const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
async function setup() {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  t.env.ASSETS.fetch = async () => new Response(HTML)
  const reg = async (user: string) => auth((await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string)
  const ana = await reg('ana')
  const page = (path: string, env: unknown = t.env) => worker.fetch(new Request(`https://app.test${path}`), env as never)
  return { ...t, reg, ana, page }
}
const row = { at: Date.now(), won: true, quick: true, opp: 'beto', leader: 'OP01-001', oppLeader: 'OP01-002', deck: 'Deck guardado', turns: 7 }
const DECKS = [
  { name: 'Aberto <b>', leader: 'OP01-001', cards: { 'OP01-016': 4 }, page: true, updated: 1 },
  { name: 'Guardado', leader: 'OP01-002', cards: {}, updated: 1 },
  { name: 'Dos amigos', leader: 'OP01-003', cards: {}, public: true, updated: 1 },
]

test('perfil público: números, conquistas e só os decks marcados, sem oponente nem partidas', async () => {
  const { call, env, ana } = await setup()
  const empty = (await call('GET', '/api/player?u=ANA')).data
  assert.deepEqual([empty.user, empty.wins, empty.medals, empty.decks], ['ana', 0, [], []])
  await recordMatch(await openDb(env as never), 'ana', row)
  await call('PUT', '/api/decks', { decks: DECKS }, ana)
  await call('PUT', '/api/look', { avatar: 'polvo' }, ana)
  await call('POST', '/api/goals', { matches: [{ id: 'sala-1', at: Date.now(), kind: 'online', won: true, leader: 'OP01-001', turns: 12 }] }, ana)
  const r = await call('GET', '/api/player?u=ana')
  assert.equal(r.status, 200)
  assert.deepEqual([r.data.avatar, r.data.wins, r.data.points, r.data.rankedWins, r.data.season.points], ['polvo', 1, 3, 1, 3])
  assert.deepEqual(r.data.leaders, { 'OP01-001': { w: 1, l: 0 } })
  assert.deepEqual(r.data.medals, ['partida1', 'vitoria1', 'online1'])
  assert.deepEqual(r.data.decks, [{ name: 'Aberto <b>', leader: 'OP01-001', cards: { 'OP01-016': 4 } }])
  assert.doesNotMatch(JSON.stringify(r.data), /beto|Guardado|guardado|Dos amigos/)
  for (const u of ['ninguem', '', '../x']) assert.equal((await call('GET', `/api/player?u=${u}`)).status, 404)
})

test('perfil público: conta suspensa não mostra decks e conta apagada some', async () => {
  const { call, reg, ana } = await setup()
  const adm = await reg('admin1')
  await call('PUT', '/api/decks', { decks: DECKS }, ana)
  assert.equal((await call('GET', '/api/player?u=ana')).data.decks.length, 1)
  const s = await call('POST', '/api/admin/suspensions', { user: 'ana', days: 7, reason: 'Nome de deck ofensivo' }, adm)
  assert.equal(s.status, 200, JSON.stringify(s.data))
  assert.deepEqual((await call('GET', '/api/player?u=ana')).data.decks, [])
  assert.equal((await call('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' }, ana)).status, 200)
  assert.equal((await call('GET', '/api/player?u=ana')).status, 404)
})

test('/j/nome: o site com a prévia do jogador, fora dos buscadores', async () => {
  const { env, ana, call, page } = await setup()
  await recordMatch(await openDb(env as never), 'ana', row)
  await call('PUT', '/api/decks', { decks: DECKS }, ana)
  const r = await page('/j/Ana')
  const html = await r.text()
  assert.deepEqual([r.status, r.headers.get('x-robots-tag'), r.headers.get('content-type')], [200, 'noindex', 'text/html; charset=utf-8'])
  assert.match(html, /<title>ana no Playmat Live<\/title>/)
  assert.match(html, /<meta property="og:title" content="ana no Playmat Live" \/>/)
  assert.match(html, /<meta property="og:description" content="1 vitória em 1 partida online · 1 deck para ver e copiar" \/>/)
  assert.match(html, /<div id="root">/)
  // Nome que não existe, endereço quebrado e prévia de PR (sem banco): a página abre e o app avisa.
  for (const [path, status] of [['/j/ninguem', 404], ['/j/%E0%A4%A', 404], ['/j/%3Cscript%3E', 404]] as const) {
    const x = await page(path)
    assert.deepEqual([x.status, await x.text()], [status, HTML], path)
  }
  assert.equal((await page('/j/ana', { ...env, DB: undefined })).status, 200)
  assert.equal((await page('/')).headers.get('x-robots-tag'), null)
})
