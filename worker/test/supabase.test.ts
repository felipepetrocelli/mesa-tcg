import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { SETTLE_MS, type Step } from '../db/migrate.ts'
import worker from '../index.ts'
import { accountFor } from '../routes/oauth.ts'
import { openDb } from '../db/open.ts'
import { recordMatch, type MatchRow } from '../db/profiles.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec(`delete from app_state; delete from feedback; delete from accounts; delete from card_fixes;`))

const count = async (sql: string) => (await db.pg.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0].n
const PERMANENT = /^(user|profile|decks|dinbox|friends|fb|fbseen|social|ranking|champions|goals|coll|versus|learned)(:|$)/

/** Site já ligado no Supabase, com o KV vazio. */
function live(mode = 'supabase2') {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', mode)
  const reg = async (user: string) => (await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string
  return { ...t, reg }
}

test('Supabase: conta, decks, amigos, convite e recuperação de senha', async () => {
  const { call, reg, DB } = live()
  const r = await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })
  assert.equal(r.status, 200)
  assert.equal((await call('POST', '/api/register', { user: 'ana', pass: 'outra123' })).status, 409)
  const ana = r.data.token, beto = await reg('beto')
  assert.deepEqual((await call('GET', '/api/me', undefined, auth(ana))).data, { user: 'ana', admin: false, recovery: true, social: false })

  assert.deepEqual((await call('GET', '/api/decks', undefined, auth(ana))).data, { decks: [] })
  // A ordem das cartas e dos decks não muda; texto cortado no meio de um emoji não derruba o banco.
  const decks = [{ name: 'Zoro', leader: 'OP01-001', cards: { 'OP09-002': 4, 'OP01-016': 2 }, public: true, extra: { z: 1, a: [null, 2.5] } }, { name: 'Secreto 😀', cards: {} }]
  assert.equal((await call('PUT', '/api/decks', { decks }, auth(ana))).status, 200)
  assert.equal(JSON.stringify((await call('GET', '/api/decks', undefined, auth(ana))).data), JSON.stringify({ decks }))
  assert.equal((await call('PUT', '/api/decks', { decks: [{ name: '\ud83d\0x' }] }, auth(beto))).status, 200)
  assert.equal((await call('GET', '/api/decks', undefined, auth(beto))).data.decks[0].name, '\uFFFDx')

  assert.equal((await call('GET', '/api/decks/friend?u=ana', undefined, auth(beto))).status, 403)
  assert.equal((await call('POST', '/api/friends', { name: 'ninguem' }, auth(beto))).status, 404)
  for (let i = 0; i < 2; i++) assert.equal((await call('POST', '/api/friends', { name: 'ana' }, auth(beto))).status, 200)
  assert.deepEqual((await call('GET', '/api/friends', undefined, auth(beto))).data.friends, [{ user: 'ana', seen: 0 }])
  assert.deepEqual((await call('GET', '/api/decks/friend?u=ana', undefined, auth(beto))).data.decks.map((d: { name: string }) => d.name), ['Zoro'])
  assert.equal((await call('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD12' }, auth(ana))).status, 200)

  for (let i = 0; i < 3; i++) assert.equal((await call('POST', '/api/decks/share', { to: 'ana', deck: { name: `d${i}`, cards: { 'OP09-002': 1, 'OP01-016': 2 } } }, auth(beto))).status, 200)
  const box = (await call('GET', '/api/decks/inbox', undefined, auth(ana))).data.decks
  assert.equal(box.length, 3)
  assert.equal(box[0].from, 'beto')
  assert.deepEqual(Object.keys(box[0].deck.cards), ['OP09-002', 'OP01-016'])
  await call('DELETE', `/api/decks/inbox?id=${box[0].id}`, undefined, auth(ana))
  assert.equal((await call('GET', '/api/decks/inbox', undefined, auth(ana))).data.decks.length, 2)
  await call('DELETE', '/api/friends?u=ana', undefined, auth(beto))
  assert.deepEqual((await call('GET', '/api/friends', undefined, auth(beto))).data.friends, [])

  const novo = await call('POST', '/api/reset', { user: 'ana', code: r.data.recovery, pass: 'novasenha' })
  assert.equal(novo.status, 200)
  assert.equal((await call('POST', '/api/login', { user: 'ana', pass: 'segredo1' })).status, 401)
  assert.equal((await call('POST', '/api/login', { user: 'ana', pass: 'novasenha' })).status, 200)
  assert.deepEqual([...DB.data.keys()].filter((k) => PERMANENT.test(k)), [], 'nada permanente vai para o KV')
})

test('Supabase: perfil e ranking iguais aos do KV', async () => {
  const games = [
    { won: true, quick: true, opp: 'beto', leader: 'OP01-001', oppLeader: 'OP02-001', deck: 'Vermelho', turns: 7 },
    { won: false, quick: true, opp: 'beto', leader: 'OP01-001_p1', turns: 5.4 },
    { won: false, quick: false, leader: '' },
    { won: false, quick: true, leader: 'x' },
    { won: false, quick: true, leader: 'x' },
    { won: false, quick: true, leader: 'x' },
    ...Array.from({ length: 30 }, (_, i) => ({ won: i % 3 === 0, quick: i % 2 === 0, leader: 'OP05-060', turns: i })),
  ]
  const play = async (t: ReturnType<typeof makeEnv>) => {
    const rec = async (user: string, g: object) => recordMatch(await openDb(t.env as never), user, { at: Date.now(), opp: '', oppLeader: '', deck: '', ...g, turns: Math.round((g as { turns?: number }).turns ?? 0) } as MatchRow)
    const tok = async (user: string) => (await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string
    for (const u of ['ana', 'beto', 'caio']) await tok(u)
    const results = []
    for (const g of games) results.push(await rec('ana', g))
    await rec('beto', games[0])
    await rec('caio', { won: true, quick: false, leader: '' })
    results.push((await t.call('GET', '/api/profile?u=ana')).data)
    const plain = (x: unknown) => JSON.parse(JSON.stringify(x), (k, v) => (k === 'at' ? 0 : v))
    return { results: plain(results), rank: (await t.call('GET', '/api/ranking')).data, all: (await t.call('GET', '/api/ranking?season=all')).data, none: (await t.call('GET', '/api/profile?u=nada')).status }
  }
  assert.deepEqual(await play(live()), await play(makeEnv()))
  assert.equal(await count('matches where account = \'ana\''), 30)
})

test('Supabase: feedback e login social', async () => {
  const { call, reg, env } = live()
  const ana = await reg('ana'), adm = await reg('admin1')
  await call('POST', '/api/feedback', { kind: 'bug', text: 'a carta sumiu', contact: 'zap' }, auth(ana))
  await call('POST', '/api/feedback', { kind: 'ideia', text: 'modo escuro' })
  assert.equal((await call('GET', '/api/feedback/unread', undefined, auth(adm))).data.unread, 2)
  const list = (await call('GET', '/api/feedback', undefined, auth(adm))).data.list
  assert.deepEqual(list.map((x: { text: string; user: string | null }) => [x.text, x.user]).sort(), [['a carta sumiu', 'ana'], ['modo escuro', null]])
  assert.equal((await call('GET', '/api/feedback/unread', undefined, auth(adm))).data.unread, 0)
  assert.equal((await call('PUT', '/api/feedback', { id: list[0].id, done: true }, auth(adm))).status, 200)
  assert.equal((await call('PUT', '/api/feedback', { id: 'fb:nada', done: true }, auth(adm))).status, 404)
  assert.equal((await call('PUT', '/api/feedback', { id: list[1].id, remove: true }, auth(adm))).status, 200)
  const left = (await call('GET', '/api/feedback', undefined, auth(adm))).data.list
  assert.deepEqual([left.length, left[0].done], [1, true])

  const e = { ...env, DB: await openDb(env as never) } as never
  const name = await accountFor(e, 'google', { sub: '123', email: 'ana@x.com' })
  assert.notEqual(name, 'ana')
  assert.equal(await accountFor(e, 'google', { sub: '123', email: 'mudou@x.com' }), name)
})

test('Supabase: apagar a conta não deixa nada, nem na cópia antiga do KV', async () => {
  const { call, reg, DB } = live()
  const ana = await reg('ana'), beto = await reg('beto')
  await call('PUT', '/api/decks', { decks: [{ name: 'x' }] }, auth(ana))
  await call('POST', '/api/friends', { name: 'ana' }, auth(beto))
  await call('POST', '/api/decks/share', { to: 'beto', deck: { name: 'x' } }, auth(ana))
  await call('POST', '/api/result', { won: true, quick: true, leader: 'OP01-001' }, auth(ana))
  await call('POST', '/api/feedback', { kind: 'bug', text: 'a carta sumiu', contact: 'zap' }, auth(ana))
  DB.data.set('user:ana', '{"name":"ana"}')
  DB.data.set('decks:ana', '[]')
  DB.data.set('ranking', JSON.stringify([{ user: 'ana', points: 3 }, { user: 'beto', points: 1 }]))
  DB.data.set('fb:1:a', JSON.stringify({ id: 'fb:1:a', text: 'velha', contact: 'zap', user: 'ana' }))
  assert.equal((await call('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' }, auth(ana))).status, 200)
  for (const t of ['accounts where name', 'decks where account', 'profiles where account', 'season_stats where account', 'leader_stats where account', 'matches where account', 'friendships where friend', 'deck_inbox where sender', 'feedback where account'])
    assert.equal(await count(`${t} = 'ana'`), 0, t)
  assert.equal(await count(`feedback where contact = ''`), 1)
  const old = [...DB.data].filter(([k, v]) => /\bana\b/.test(k) || /"ana"|^ana$|zap/.test(v)).map(([k]) => k.split(':')[0])
  assert.deepEqual([...new Set(old)].sort(), ['erased', 'session', 'since'])
  assert.equal((await call('GET', '/api/me', undefined, auth(beto))).status, 200)
})

test('cópia do KV para o Supabase: tudo chega igual, ninguém grava no meio, e só roda uma vez', async (ctx) => {
  const t = makeEnv(SUPABASE)
  const { call, DB } = t
  const reg = async (user: string) => (await call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string
  const adm = await reg('admin1'), ana = await reg('ana'), beto = await reg('beto')
  // Mais de uma página de contas, e uma conta antiga sem código nem perfil completo.
  for (let i = 0; i < 90; i++) DB.data.set(`user:j${String(i).padStart(3, '0')}`, JSON.stringify({ name: `j${String(i).padStart(3, '0')}`, salt: 's', hash: 'h', created: 1e12 + i }))
  DB.data.set('user:gil', JSON.stringify({ name: 'gil', salt: 's', hash: 'h', created: 5, social: { google: '777' } }))
  DB.data.set('social:google:777', 'gil')
  DB.data.set('profile:j001', JSON.stringify({ user: 'j001', points: 0, wins: 2, losses: 0, rankedWins: 0, rankedLosses: 0, recent: [] }))
  await call('PUT', '/api/decks', { decks: [{ name: 'Zoro', cards: { 'OP09-002': 4, 'OP01-016': 2 } }, { name: 'B', public: true, cards: {} }] }, auth(ana))
  for (const f of ['beto', 'admin1']) await call('POST', '/api/friends', { name: f }, auth(ana))
  DB.data.set('friends:beto', JSON.stringify(['sumiu', 'ana']))
  await call('POST', '/api/decks/share', { to: 'beto', deck: { name: 'x', cards: { 'OP01-016': 1 } } }, auth(ana))
  const row = { quick: true, opp: 'z', leader: 'OP01-001', oppLeader: '', deck: '', turns: 5 }
  for (const [i, won] of [true, true, false].entries()) await recordMatch(DB, 'ana', { ...row, at: Date.now() - 9 + i, won })
  await recordMatch(DB, 'beto', { ...row, at: Date.now(), won: true, leader: 'OP02-001' })
  DB.data.set('ranking:2026-10', JSON.stringify([{ user: 'beto', points: 9, wins: 3, losses: 0 }, { user: 'ana', points: 3, wins: 1, losses: 0 }]))
  await call('POST', '/api/feedback', { kind: 'bug', text: 'a carta sumiu', contact: 'zap' }, auth(ana))
  await call('GET', '/api/feedback', undefined, auth(adm))
  await call('POST', '/api/feedback', { kind: 'bug', text: 'outra coisa' })
  DB.data.delete('champions')

  const snap = async () => {
    const out: Record<string, unknown> = {}
    for (const p of ['/api/decks', '/api/decks/inbox', '/api/friends', '/api/me', '/api/feedback/unread', '/api/ranking', '/api/ranking?season=all', '/api/ranking?season=2026-10', '/api/profile?u=ana', '/api/profile?u=beto'])
      for (const [who, tok] of [['ana', ana], ['beto', beto], ['adm', adm]]) out[`${who} ${p}`] = (await call('GET', p, undefined, auth(tok))).data
    return out
  }
  const first = await snap()
  // Amigo que não existe mais fica para trás; os campeões do mês passado saem do ranking guardado.
  const expected = JSON.parse(JSON.stringify(first))
  expected['beto /api/friends'].friends = expected['beto /api/friends'].friends.filter((f: { user: string }) => f.user !== 'sumiu')
  for (const k of Object.keys(expected)) if (k.includes('/api/ranking')) expected[k].champions = [{ season: '2026-10', top: JSON.parse(DB.data.get('ranking:2026-10')!) }]

  const api = (body: unknown, tok = adm) => call('POST', '/api/admin/db', body, auth(tok))
  assert.equal((await api({ action: 'start' }, ana)).status, 403)
  assert.equal((await call('GET', '/api/admin/db', undefined, auth(ana))).status, 403)
  assert.equal((await api({ action: 'run', step: { phase: 'accounts' } })).status, 500, 'não copia sem começar')
  const st = (await api({ action: 'start' })).data
  assert.equal(st.mode, 'copying')
  assert.ok(st.wait > 60_000)
  assert.equal((await api({ action: 'run', step: { phase: 'accounts' } })).status, 500, 'espera as gravações do KV assentarem')

  // Durante a cópia: ler e entrar funciona; gravar dado permanente não.
  assert.equal((await call('GET', '/api/decks', undefined, auth(ana))).data.decks.length, 2)
  assert.equal((await call('POST', '/api/login', { user: 'ana', pass: 'segredo1' })).status, 200)
  for (const [m, p, b] of [['PUT', '/api/decks', { decks: [] }], ['POST', '/api/register', { user: 'nova', pass: 'segredo1' }], ['POST', '/api/result', { won: true }], ['DELETE', '/api/friends?u=beto', undefined], ['POST', '/api/feedback', { text: 'mais uma' }]] as const)
    assert.equal((await call(m, p, b, auth(ana))).status, 503, p)

  // Desistir volta ao normal; começar de novo limpa o que já tinha ido.
  assert.equal((await api({ action: 'cancel' })).data.mode, 'kv')
  assert.equal((await call('PUT', '/api/decks', (await call('GET', '/api/decks', undefined, auth(ana))).data, auth(ana))).status, 200)
  await api({ action: 'start' })
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() + SETTLE_MS + 1000 })
  const before = [...DB.data].filter(([k]) => PERMANENT.test(k))
  await api({ action: 'run', step: { phase: 'accounts' } })
  assert.equal((await api({ action: 'run', step: { phase: 'finish' } })).status, 500, 'não liga pela metade')
  let step: Step | null = { phase: 'accounts' }
  let n = 0
  while (step) {
    const r = await api({ action: 'run', step })
    assert.equal(r.status, 200, JSON.stringify([step, r.data]))
    step = r.data.next
    n++
  }
  assert.ok(n > 6, 'passou por mais de uma página')
  ctx.mock.timers.reset()
  assert.deepEqual([...DB.data].filter(([k]) => PERMANENT.test(k)), before, 'o KV fica como estava')

  assert.deepEqual(await snap(), expected)
  const s = (await call('GET', '/api/admin/db', undefined, auth(adm))).data
  assert.deepEqual([s.mode, s.summary.live, s.summary.accounts, s.summary.decks], ['supabase', true, 94, 2])
  assert.equal(await accountFor({ ...t.env, DB: await openDb(t.env as never) } as never, 'google', { sub: '777' }), 'gil')

  // Agora grava no Supabase, e essa parte da cópia não roda mais.
  assert.equal((await call('PUT', '/api/decks', { decks: [] }, auth(ana))).status, 200)
  for (const b of [{ action: 'cancel' }, { action: 'run', step: { phase: 'accounts' } }]) assert.equal((await api(b)).status, 500)
  await assert.rejects(db.pg.query('select import_reset()'), /já usa este banco/)
  assert.equal(await count('accounts'), 94)
})

/** Usa conquistas, coleção, placar e correções, e devolve tudo o que os jogadores enxergam. */
async function extras(t: ReturnType<typeof live>, later: () => Promise<unknown> | void) {
  const { call, reg } = t
  const [ana, beto, caio] = [auth(await reg('ana')), auth(await reg('beto')), auth(await reg('caio'))]
  await call('POST', '/api/friends', { name: 'beto' }, ana)
  await call('POST', '/api/friends', { name: 'caio' }, ana)
  const lose = (h: Record<string, string>, vs: string, turns: number) => call('POST', '/api/result', { won: false, vs, leader: 'OP01-001', oppLeader: 'OP02-001', turns }, h)
  await lose(ana, 'beto', 6)
  await lose(ana, 'beto', 6) // a mesma partida mandada de novo
  for (let i = 0; i < 22; i++) {
    await later()
    await lose(ana, 'beto', i)
  }
  await lose(beto, 'ana', 9)
  await lose(caio, 'ana', 3)
  const goals = [await call('POST', '/api/goals', { matches: [{ id: 'sala-1', at: Date.now(), kind: 'online', won: true, leader: 'OP01-001', turns: 12 }] }, ana)]
  goals.push(await call('POST', '/api/goals', { matches: [{ id: 'sala-1', at: Date.now(), kind: 'online', won: true, leader: 'OP01-001', turns: 12 }] }, ana))
  const v1 = (await call('PUT', '/api/collection', { base: 0, cards: { 'OP01-016': 1 } }, ana)).data.updated
  await call('PUT', '/api/collection', { base: v1, cards: { 'OP01-016': 2, 'P-001': 1 } }, ana)
  assert.equal((await call('PUT', '/api/collection', { base: v1, cards: {} }, ana)).data.conflict, true)
  const feat = (n: number) => Array.from({ length: 128 }, (_, i) => (i === 0 ? n : (i % 200) - 100))
  for (const [id, n] of [['OP01-016', 1], ['OP01-017', 2], ['OP01-016', 3], ['OP01-016', 4], ['OP01-016', 5], ['OP01-016', 6], ['OP01-017', 2]] as const)
    assert.equal((await call('POST', '/api/learned', { id, feat: feat(n) })).status, 200)
  return { ana, beto, caio, goals: goals.map((g) => g.data.news) }
}
const seen = async ({ call }: ReturnType<typeof live>, h: Record<'ana' | 'beto' | 'caio', Record<string, string>>) => {
  const out: Record<string, unknown> = { learned: (await call('GET', '/api/learned')).data, medals: (await call('GET', '/api/profile?u=ana')).data.medals }
  for (const u of ['ana', 'beto', 'caio'] as const) for (const p of ['/api/goals', '/api/collection', '/api/friends/versus']) out[`${u} ${p}`] = (await call('GET', p, undefined, h[u])).data
  return out
}
const inKv = (t: ReturnType<typeof live>) => () => {
  for (const [k, v] of t.DB.data) if (k.startsWith('versus:')) t.DB.data.set(k, v.replace(/"at":(\d+)/g, (_, n) => `"at":${Number(n) - 60_000}`))
}

test('Supabase: conquistas, coleção, placar e correções iguais aos do KV', async () => {
  const plain = (x: unknown) => JSON.parse(JSON.stringify(x), (k, v) => (k === 'at' || k === 'updated' || k === 'got' ? 0 : v))
  const kv = live('supabase')
  const a = await extras(kv, inKv(kv))
  const want = plain([a.goals, await seen(kv, a)])
  await db.pg.exec('delete from accounts')
  const sql = live()
  const b = await extras(sql, () => db.pg.exec(`update versus set last = (select jsonb_agg(jsonb_set(e, '{at}', to_jsonb((e->>'at')::bigint - 60000)) order by o) from jsonb_array_elements(last) with ordinality as t (e, o))`))
  assert.deepEqual(plain([b.goals, await seen(sql, b)]), want)
  const v = want[1]['ana /api/friends/versus'].versus.beto
  assert.deepEqual([v.wins, v.losses, v.recent.length], [1, 23, 20])
  assert.deepEqual(want[1].learned.entries.map((e: { id: string }) => e.id), ['OP01-017', 'OP01-016', 'OP01-016', 'OP01-016', 'OP01-016'])
  assert.deepEqual([...sql.DB.data.keys()].filter((k) => PERMANENT.test(k)), [])

  assert.equal((await sql.call('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' }, b.ana)).status, 200)
  for (const t of [`goals where account = 'ana'`, `collections where account = 'ana'`, `versus where 'ana' in (loser, winner)`]) assert.equal(await count(t), 0, t)
})

test('segunda parte da cópia: conquistas, coleção, placar e correções chegam iguais', async (ctx) => {
  const t = live('supabase')
  await db.pg.exec(`insert into app_state values ('live', 'x')`)
  const h = await extras(t, inKv(t))
  const adm = auth(await t.reg('admin1'))
  // Sobra de conta que não existe mais, e mais de uma página.
  for (let i = 0; i < 90; i++) t.DB.data.set(`goals:x${i}`, '{"games":1}')
  t.DB.data.set('versus:ana:sumiu', '{"n":1,"last":[]}')
  const first = await seen(t, h)
  const api = (body: unknown) => t.call('POST', '/api/admin/db', body, adm)
  assert.equal((await t.call('GET', '/api/admin/db', undefined, adm)).data.first, 'goals')
  assert.equal((await api({ action: 'run', step: { phase: 'goals' } })).status, 500, 'não copia sem começar')
  const st = (await api({ action: 'start' })).data
  assert.deepEqual([st.mode, st.first], ['copying2', 'goals'])
  assert.ok(st.wait > 60_000)
  assert.equal((await api({ action: 'run', step: { phase: 'goals' } })).status, 500, 'espera as gravações assentarem')

  // Só esta parte fica parada: deck continua salvando.
  assert.equal((await t.call('PUT', '/api/collection', { base: 9e15, cards: {} }, h.ana)).status, 503)
  assert.equal((await t.call('PUT', '/api/decks', { decks: [] }, h.ana)).status, 200)
  assert.deepEqual(await seen(t, h), first)
  assert.equal((await api({ action: 'cancel' })).data.mode, 'supabase')
  await api({ action: 'start' })
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() + SETTLE_MS + 1000 })
  assert.equal((await api({ action: 'run', step: { phase: 'accounts' } })).status, 500, 'a primeira parte não roda de novo')
  assert.equal((await api({ action: 'run', step: { phase: 'finish2' } })).status, 500, 'não liga pela metade')
  let step: Step | null = { phase: 'goals' }
  while (step) {
    const r = await api({ action: 'run', step })
    assert.equal(r.status, 200, JSON.stringify([step, r.data]))
    step = r.data.next
  }
  ctx.mock.timers.reset()
  assert.deepEqual(await seen(t, h), first)
  const s = (await t.call('GET', '/api/admin/db', undefined, adm)).data
  assert.deepEqual([s.mode, s.summary.live2, s.summary.goals, s.summary.collections, s.summary.versus, s.summary.fixes], ['supabase2', true, 1, 1, 3, 5])
  for (const b of [{ action: 'start' }, { action: 'cancel' }, { action: 'run', step: { phase: 'goals' } }]) assert.equal((await api(b)).status, 500)
  await assert.rejects(db.pg.query('select import2_reset()'), /já usa este banco/)
})

test('Supabase: a chave pública não lê nem grava nada', async () => {
  const { reg } = live()
  await reg('ana')
  const fns = (await db.pg.query<{ s: string }>(`select p.oid::regprocedure::text as s from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname = 'public'`)).rows
  assert.ok(fns.length > 30)
  for (const role of ['anon', 'authenticated']) {
    for (const { s } of fns) assert.equal((await db.pg.query<{ ok: boolean }>('select has_function_privilege($1, $2, \'execute\') as ok', [role, s])).rows[0].ok, false, s)
    const t = await db.pg.query<{ relname: string; ok: boolean; rls: boolean }>(`select relname, relrowsecurity as rls, has_table_privilege('${role}', oid, 'select,insert,update,delete') as ok from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace`)
    assert.ok(t.rows.length >= 15)
    for (const r of t.rows) assert.deepEqual([r.ok, r.rls], [false, true], r.relname)
  }
})

test('Supabase fora do ar ou sem chave: erro claro, sem voltar para os dados antigos', async () => {
  const { call, DB, env } = makeEnv()
  DB.data.set('user:ana', '{"name":"ana"}')
  DB.data.set('db:mode', 'supabase')
  assert.equal((await call('GET', '/api/profile?u=ana')).status, 500)
  Object.assign(env, SUPABASE, { SUPABASE_SECRET_KEY: 'errada' })
  const err = console.error
  console.error = () => {}
  const r = await call('GET', '/api/profile?u=ana')
  console.error = err
  assert.equal(r.status, 500)
  assert.match(r.data.error, /banco de dados não respondeu/)
})

test('backup: guarda tudo, volta igual, dá para desfazer e não ressuscita conta apagada', async () => {
  const t = live()
  const h = await extras(t, () => {})
  const adm = auth(await t.reg('admin1'))
  await t.call('PUT', '/api/decks', { decks: [{ name: 'Zoro 😀', cards: { 'OP09-002': 4, 'OP01-016': 2 }, public: true }] }, h.ana)
  await t.call('POST', '/api/feedback', { kind: 'bug', text: 'a carta sumiu', contact: 'zap' }, h.ana)
  const dump = async () => JSON.parse((await db.pg.query<{ d: string }>('select backup_dump()::text as d')).rows[0].d) as Record<string, unknown[]>
  const all = async () => Object.fromEntries(Object.entries(await dump()).map(([k, rows]) => [k, rows.map((r) => JSON.stringify(r)).sort()]))
  const names = (await db.pg.query<{ relname: string }>(`select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and relname <> 'app_state'`)).rows.map((r) => r.relname)
  assert.deepEqual(Object.keys(await dump()).sort(), names.sort(), 'toda tabela entra no backup')

  assert.equal((await t.call('GET', '/api/admin/backup', undefined, h.ana)).status, 403)
  assert.equal((await t.call('POST', '/api/admin/backup', { action: 'create' }, h.ana)).status, 403)
  await worker.scheduled(null, t.env as never)
  const { list, info } = (await t.call('GET', '/api/admin/backup', undefined, adm)).data
  assert.deepEqual([list.length, list[0].kind, info.ok], [1, 'diario', true])
  const saved = await all()

  // Estraga tudo: decks apagados, conta nova, conta apagada, partida nova.
  await new Promise((r) => setTimeout(r, 5))
  await t.call('PUT', '/api/decks', { decks: [] }, h.ana)
  await t.reg('nova')
  await t.call('POST', '/api/result', { won: true, quick: true, leader: 'OP01-001' }, h.ana)
  const broken = await all()
  assert.equal((await t.call('POST', '/api/admin/backup', { action: 'restore', id: '1:diario' }, adm)).status, 500)
  const back = await t.call('POST', '/api/admin/backup', { action: 'restore', id: list[0].id }, adm)
  assert.equal(back.status, 200, JSON.stringify(back.data))
  assert.deepEqual(await all(), saved)
  // Os números automáticos seguem depois dos restaurados, e a ordem das cartas não muda.
  assert.equal((await t.call('POST', '/api/result', { won: true, quick: true, leader: 'OP01-001' }, h.ana)).status, 200)
  assert.equal(JSON.stringify((await t.call('GET', '/api/decks', undefined, h.ana)).data.decks[0].cards), '{"OP09-002":4,"OP01-016":2}')

  // Desfazer: a cópia de antes de restaurar.
  const undo = back.data.list.find((b: { kind: string }) => b.kind === 'antes')
  assert.equal((await t.call('POST', '/api/admin/backup', { action: 'restore', id: undo.id }, adm)).status, 200)
  assert.deepEqual(await all(), broken)

  assert.equal((await t.call('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' }, h.ana)).status, 200)
  assert.equal((await t.call('POST', '/api/admin/backup', { action: 'restore', id: list[0].id }, adm)).status, 200)
  assert.equal(await count(`accounts where name = 'ana'`), 0)
  assert.equal(await count(`feedback where contact = 'zap'`), 0)
  assert.equal(await count(`accounts where name = 'beto'`), 1)
})

test('backup que falha: o admin fica sabendo, e as cópias que existem continuam', async () => {
  const t = live()
  const adm = auth(await t.reg('admin1'))
  await t.call('POST', '/api/admin/backup', { action: 'create' }, adm)
  t.DB.data.set('push:user:admin1', JSON.stringify(['https://push.test/x']))
  const err = console.error
  console.error = () => {}
  await worker.scheduled(null, { ...t.env, SUPABASE_SECRET_KEY: 'errada' } as never)
  console.error = err
  const r = (await t.call('GET', '/api/admin/backup', undefined, adm)).data
  assert.deepEqual([r.info.ok, r.list.length], [false, 1])
  assert.match(r.info.error, /não respondeu/)
  assert.match([...t.DB.data].find(([k]) => k.startsWith('pin:'))![1], /backup de hoje falhou/)
})

test('limpeza diária apaga decks recebidos há mais de 30 dias', async () => {
  const { reg, env, call } = live()
  const ana = await reg('ana'), beto = await reg('beto')
  await call('POST', '/api/friends', { name: 'ana' }, auth(beto))
  await call('POST', '/api/decks/share', { to: 'ana', deck: { name: 'x' } }, auth(beto))
  await db.pg.exec(`update deck_inbox set sent_at = now() - interval '31 days'`)
  assert.deepEqual((await call('GET', '/api/decks/inbox', undefined, auth(ana))).data.decks, [])
  await worker.scheduled(null, env as never)
  assert.equal(await count('deck_inbox'), 0)
})
