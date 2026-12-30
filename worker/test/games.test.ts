/** Vários jogos no mesmo app: o que se mistura, o que não, e o app antigo (sem `game`) continua no One Piece. */
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { baseCode, gameOfCard } from '../../shared/games.ts'
import worker from '../index.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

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
beforeEach(() => db.pg.exec('delete from accounts; delete from leader_results; delete from card_fixes;'))

/** Contas ana, beto e caio, com aviso ligado; ana e beto são amigos. */
async function setup() {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const as: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of ['ana', 'beto', 'caio']) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    as[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
    await as[u]('POST', '/api/push/sub', { endpoint: `https://fcm.googleapis.com/fcm/send/${u}`, cid: u })
  }
  await as.ana('POST', '/api/friends', { name: 'beto' })
  const inbox = async (u: string) => (await t.call('POST', '/api/push/inbox', { endpoint: `https://fcm.googleapis.com/fcm/send/${u}` })).data.msgs as { title: string; body: string; text: string; url: string }[]
  await inbox('beto')
  const get = async (path: string) => (await t.call('GET', path)).data
  /** ana e beto se acham na fila do jogo; ana vence e os dois mandam o resultado. */
  const match = async (code: string, game?: string, [w, l] = ['OP01-001', 'OP02-001']) => {
    const q = async (u: string, c: string) => (await as[u]('POST', '/api/queue', { id: u + code, name: u, mode: 'virtual', code: c, game })).data
    await q('ana', code)
    const guest = await q('beto', 'OUTRA')
    await q('ana', code)
    await as.ana('POST', '/api/result', { won: true, code, opp: 'beto', leader: w, oppLeader: l, turns: 6, game })
    await as.beto('POST', '/api/result', { won: false, code, opp: 'ana', vs: 'ana', leader: l, oppLeader: w, turns: 6, game })
    return guest
  }
  return { ...t, as, inbox, get, match }
}
const PKM: [string, string] = ['sv1-181', 'swsh12tg-TG01']

test('códigos: o banco e o app concordam', async () => {
  for (const id of ['OP01-016', 'OP01-016_p1', 'P-029', 'sv1-181', 'swsh12tg-TG01', 'mtg:neo-1', 'ygo:LOB-001', 'rift:OGN.1', 'xx', '', 'mtg:', 'mtg:a_b', '<b>', 'sv1-181_p1']) {
    const { rows } = await db.pg.query<{ base: string | null; game: string }>('select leader_code($1) as base, card_game($1) as game', [id])
    assert.equal(rows[0].base, baseCode(id), id)
    if (gameOfCard(id)) assert.equal(rows[0].game, gameOfCard(id), id)
  }
})

test('fila: só junta gente do mesmo jogo, e os outros jogos são sempre com cartas físicas', async () => {
  const { call } = makeEnv()
  const q = async (id: string, extra = {}) => (await call('POST', '/api/queue', { id, name: id, mode: 'virtual', code: `SALA${id}`, ...extra })).data
  assert.deepEqual([(await q('a')).status, (await q('b', { game: 'pokemon' })).status, (await q('c', { game: 'magic' })).status], ['waiting', 'waiting', 'waiting'])
  assert.equal((await q('b', { game: 'pokemon' })).waiting, 1, 'conta só quem espera o mesmo jogo')
  assert.deepEqual([(await call('GET', '/api/queue')).data.waiting, (await call('GET', '/api/queue?game=magic')).data.waiting, (await call('GET', '/api/queue?game=yugioh')).data.waiting], [1, 1, 0])
  const p = await q('d', { game: 'pokemon', mode: 'fisico' })
  assert.deepEqual([p.status, p.code], ['matched', 'SALAB'])
  assert.equal((await q('e', { game: 'onepiece' })).code, 'SALAA', 'sem jogo é One Piece')
})

test('salas abertas: a lista é a do jogo pedido', async () => {
  const { call } = makeEnv()
  const open = (id: string, game?: string) => call('POST', '/api/rooms', { id, name: id, mode: 'virtual', code: `SALA${id}`, game })
  const list = async (game?: string) => (await call('POST', '/api/rooms/list', { id: 'z', game })).data.rooms as { id: string; name: string; mode: string }[]
  await open('op')
  await open('pk', 'pokemon')
  assert.deepEqual((await list()).map((r) => [r.name, r.mode]), [['op', 'virtual']])
  const [pk] = await list('pokemon')
  assert.deepEqual([pk.name, pk.mode], ['pk', 'fisico'])
  const join = (game?: string) => call('POST', '/api/rooms/join', { id: 'z', name: 'z', mode: 'fisico', room: pk.id, game })
  assert.match((await join()).data.error, /outro jogo/)
  assert.equal((await join('pokemon')).data.code, 'SALAPK')
})

test('deck: jogo e partes vão e voltam pelos amigos e pela página do jogador', async () => {
  const { as, get } = await setup()
  const cards = { 'sv1-181': 1, 'sve-2': 59 }
  const deck = { name: 'Fogo', leader: 'sv1-181', cards, game: 'pokemon', parts: { side: { 'sv1-182': 2, 'OP01-001': 1 }, vazia: {}, 'X!': { 'sv1-1': 1 } } }
  const clean = { name: 'Fogo', leader: 'sv1-181', cards, game: 'pokemon', parts: { side: { 'sv1-182': 2 } } }
  const op = { name: 'Zoro', leader: 'OP01-001', cards: { 'OP01-016': 4 } }
  await as.ana('PUT', '/api/decks', { decks: [{ ...deck, public: true, page: true }, { ...op, public: true, page: true }] })
  assert.deepEqual((await as.ana('GET', '/api/decks')).data.decks[0].parts, deck.parts)
  assert.deepEqual((await as.beto('GET', '/api/decks/friend?u=ana')).data.decks, [clean, op])
  assert.deepEqual((await get('/api/player?u=ana')).decks, [clean, op])
  await as.ana('POST', '/api/decks/share', { to: 'beto', deck })
  await as.ana('POST', '/api/decks/share', { to: 'beto', deck: { ...deck, game: undefined, parts: Object.fromEntries('abcdefgh'.split('').map((p) => [p, { 'OP01-001': 1 }])) } })
  const [old, first] = (await as.beto('GET', '/api/decks/inbox')).data.decks.map((d: { deck: typeof deck }) => d.deck)
  assert.deepEqual(first, clean)
  assert.deepEqual([old.game, old.leader, old.cards, Object.keys(old.parts).length], [undefined, null, {}, 6], 'sem jogo: só cartas de One Piece')
})

test('coleção, anotações, missões e correções aceitam cartas de todos os jogos', async () => {
  const { as, call, get } = await setup()
  const cards = { 'OP01-016': 4, 'sv1-181': 3, 'swsh12tg-TG01': 1, 'ygo:LOB-001': 2 }
  await as.ana('PUT', '/api/collection', { base: 0, cards: { ...cards, 'sv1-181_p1': 1, 'mtg:': 1 } })
  assert.deepEqual((await as.ana('GET', '/api/collection')).data.cards, cards)
  // Coleção grande de Pokémon cabe inteira.
  const big = Object.fromEntries(Array.from({ length: 20_000 }, (_, i) => [`sv${i % 99}-${i}`, 4]))
  const { updated } = (await as.ana('GET', '/api/collection')).data
  assert.equal((await as.ana('PUT', '/api/collection', { base: updated, cards: big })).status, 200)
  assert.equal(Object.keys((await as.ana('GET', '/api/collection')).data.cards).length, 20_000)

  const { notes } = (await as.ana('POST', '/api/notes', { notes: [{ foe: 'sv1-181', mine: '', text: 'cuidado', rev: 0 }] })).data
  assert.equal(notes[0].foe, 'sv1-181')
  const g = (await as.ana('POST', '/api/goals', { matches: [{ id: 'sala-1', at: Date.now(), kind: 'online', won: true, leader: 'sv1-181', turns: 5 }] })).data
  assert.deepEqual(g.state.leaders, ['sv1-181'])

  const teach = (id: string, n: number) => call('POST', '/api/learned', { id, feat: Array(264).fill(n) })
  await teach('OP01-016', 1)
  await teach('sv1-181', 2)
  const ids = async (q = '') => (await get(`/api/learned${q}`)).entries.map((e: { id: string }) => e.id)
  assert.deepEqual([await ids(), await ids('?game=pokemon')], [['OP01-016'], ['sv1-181']], 'o app antigo não recebe carta que não conhece')
  // O teto de 1000 é por jogo: um não expulsa as correções do outro.
  await db.pg.exec(`insert into card_fixes (card, feat, taught_at) select 'sv2-' || n, 'f' || n, now() from generate_series(1, 1100) n`)
  await teach('sv1-182', 3)
  assert.deepEqual([(await ids('?game=pokemon')).length, await ids()], [1000, ['OP01-016']])
})

test('ranking, meta e histórico: um por jogo', async () => {
  const t = await setup()
  assert.equal((await t.match('SALA1')).ranked, true)
  assert.equal((await t.match('SALA2', 'pokemon', PKM)).ranked, true)
  await t.match('SALA3', 'pokemon', PKM)
  const pts = async (q: string) => (await t.get(`/api/ranking${q}`)).list.map((r: { user: string; points: number }) => [r.user, r.points])
  for (const s of ['', 'season=all&']) {
    assert.deepEqual(await pts(`?${s}`), [['ana', 3], ['beto', 0]])
    assert.deepEqual(await pts(`?${s}game=pokemon`), [['ana', 6], ['beto', 0]])
    assert.deepEqual(await pts(`?${s}game=magic`), [])
  }
  assert.deepEqual([(await t.get('/api/meta')).rows, (await t.get('/api/meta?game=pokemon')).rows], [[['OP01-001', 'OP02-001', 1]], [[...PKM, 2]]])
  const mu = async (q = '') => (await t.as.ana('GET', `/api/matchups${q}`)).data.rows
  assert.deepEqual([await mu(), await mu('?game=pokemon')], [[['OP01-001', 'OP02-001', 1, 0]], [[...PKM, 2, 0]]])

  const p = await t.get('/api/profile?u=ana')
  assert.deepEqual([p.points, p.rankedWins, p.wins, p.sPoints], [3, 1, 3, 3], 'os pontos de sempre são do One Piece; as vitórias, de todos')
  const { season, ...pk } = p.games.pokemon
  assert.deepEqual([pk, season], [{ points: 6, wins: 2, losses: 0, rankedWins: 2, rankedLosses: 0, sPoints: 6, sWins: 2, sLosses: 0 }, p.season])
  assert.deepEqual(p.recent.map((m: { game?: string }) => m.game), ['pokemon', 'pokemon', undefined])
  assert.deepEqual((await t.get('/api/player?u=ana')).games, { pokemon: { points: 6, wins: 2, losses: 0, rankedWins: 2, rankedLosses: 0, season: { id: season, points: 6, wins: 2, losses: 0 } } })
  // Placar entre amigos: todos os jogos juntos (a mesma dupla em menos de 30 s conta uma vez).
  assert.equal((await t.as.ana('GET', '/api/friends/versus')).data.versus.beto.wins, 1)
  assert.deepEqual((await t.as.ana('GET', '/api/result/pending')).data.mine.map((m: { game?: string }) => m.game).sort(), ['pokemon', 'pokemon', undefined])

  await db.pg.exec(`update season_stats set season = '2026-01'`)
  const top = async (q: string) => (await t.get(`/api/ranking${q}`)).champions.map((c: { season: string; top: { points: number }[] }) => [c.season, c.top[0].points])
  assert.deepEqual([await top(''), await top('?game=pokemon'), await top('?game=magic')], [[['2026-01', 3]], [['2026-01', 6]], []])

  await t.as.ana('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' })
  for (const table of ['game_stats', 'season_stats', 'matches', 'leader_matchups']) assert.equal((await db.pg.query(`select 1 from ${table} where account = 'ana'`)).rows.length, 0, table)
})

test('ranking: o jogo é o da fila, mesmo que o navegador diga outro', async () => {
  const t = await setup()
  const q = async (u: string, code: string) => t.as[u]('POST', '/api/queue', { id: u, name: u, code, game: 'pokemon' })
  await q('ana', 'SALA1')
  await q('beto', 'OUTRA')
  for (const [u, won] of [['ana', true], ['beto', false]] as const) await t.as[u]('POST', '/api/result', { won, code: 'SALA1', leader: 'OP01-001' })
  assert.deepEqual((await t.get('/api/ranking')).list, [])
  assert.equal((await t.get('/api/ranking?game=pokemon')).list[0].user, 'ana')
})

test('jogo sem ranking: não vale ponto, não tem liga nem estatística por líder', async () => {
  const t = await setup()
  const [w, l] = ['rift:OGN-1', 'rift:OGN-2']
  assert.equal((await t.match('SALA1', 'riftbound', [w, l])).ranked, false)
  assert.equal(t.rankedStorage.m.size, 0)
  const p = await t.get('/api/profile?u=ana')
  assert.deepEqual([p.wins, p.leaders, p.games.riftbound.points, p.games.riftbound.rankedWins], [1, undefined, 0, 0])
  assert.deepEqual([(await t.get('/api/ranking?game=riftbound&season=all')).list, (await t.get('/api/meta?game=riftbound')).rows, (await t.as.ana('GET', '/api/matchups?game=riftbound')).data.rows], [[], [], []])
  assert.equal((await t.as.ana('POST', '/api/leagues', { name: 'x', weeks: 4, perPair: 5, game: 'riftbound' })).status, 400)
})

test('liga: é de um jogo e só conta partidas dele', async () => {
  const { as, inbox } = await setup()
  const create = async (name: string, game?: string) => {
    const l = (await as.ana('POST', '/api/leagues', { name, weeks: 4, perPair: 5, game })).data.league
    await as.beto('POST', `/api/leagues/${l.code}/join`)
    return l
  }
  const op = await create('Piratas'), pk = await create('Treinadores', 'pokemon')
  assert.deepEqual(['game' in op, pk.game], [false, 'pokemon'])
  assert.deepEqual((await as.ana('GET', '/api/leagues')).data.leagues.map((l: { name: string; game?: string }) => [l.name, l.game]).sort(), [['Piratas', undefined], ['Treinadores', 'pokemon']])
  const lose = async (game?: string) => (await as.beto('POST', '/api/result', { won: false, vs: 'ana', game })).data.leagues
  assert.deepEqual([await lose(), await lose('pokemon'), await lose('magic')], [['Piratas'], ['Treinadores'], []])
  await db.pg.exec(`update league_games set played_at = played_at - interval '1 hour'`)
  assert.equal((await as.beto('POST', `/api/leagues/${pk.code}/loss`, { to: 'ana' })).status, 200)
  await as.ana('POST', `/api/leagues/${pk.code}/invite`, { to: 'beto' })
  assert.equal((await inbox('beto')).at(-1)!.url, `/?liga=${pk.code}&jogo=pokemon`)
})

test('agenda e convite: guardam o jogo, dizem qual é e levam no link', async () => {
  const { as, inbox, env } = await setup()
  const at = Date.now() + 20 * 60_000
  const m = (await as.ana('POST', '/api/meetups', { to: 'beto', at, mode: 'virtual', game: 'pokemon' })).data.meetup
  assert.deepEqual([m.game, m.mode], ['pokemon', 'fisico'])
  assert.deepEqual((await as.beto('GET', '/api/meetups')).data.meetups.map((x: { game: string }) => x.game), ['pokemon'])
  await as.beto('POST', `/api/meetups/${m.id}/accept`, { at })
  const [ask] = await inbox('beto')
  assert.deepEqual([ask.text, ask.url], ['ana quer jogar de Pokémon com você com cartas físicas: {quando}. Você pode?', '/?agenda=1&jogo=pokemon'])
  assert.equal((await inbox('ana')).at(-1)!.url, '/?agenda=1&jogo=pokemon')
  await db.pg.exec(`update meetups set starts_at = now() - interval '1 minute'`)
  await worker.scheduled({ cron: '*/5 * * * *' }, env as never)
  const [now] = await inbox('beto')
  assert.deepEqual([now.text, now.url], ['Sua partida de Pokémon com ana é agora. Toque para entrar na sala.', '/?agenda=1&jogo=pokemon'])

  await as.ana('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD', mode: 'fisico', game: 'pokemon' })
  await as.ana('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD', mode: 'fisico' })
  const old = (await inbox('beto')).at(-1)!
  assert.deepEqual([old.body, old.url], ['ana chamou você para uma partida com cartas físicas. Toque para entrar na sala.', '/?sala=ABCD'])
  await as.ana('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD', mode: 'fisico', game: 'pokemon' })
  const inv = (await inbox('beto')).at(-1)!
  assert.deepEqual([inv.body, inv.url], ['ana chamou você para uma partida de Pokémon com cartas físicas. Toque para entrar na sala.', '/?sala=ABCD&jogo=pokemon'])

  // Os três textos têm tradução própria no aparelho (public/sw.js).
  const sw = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')
  const EN = new Function(`return ${/const EN = (\[[\s\S]*?\n\])/.exec(sw)![1]}`)() as [RegExp, string][]
  const tr = (s: string) => s.replace(...EN.find(([re]) => re.test(s))!)
  assert.deepEqual([tr(inv.body), tr(ask.text), tr(now.text)], [
    'ana invited you to a Pokémon match with physical cards. Tap to join the room.',
    'ana wants to play Pokémon with you with physical cards: {quando}. Can you make it?',
    'Your Pokémon match with ana is now. Tap to join the room.',
  ])
  assert.equal(tr(old.body), 'ana invited you to a match with physical cards. Tap to join the room.')
})

test('torneio: guarda o jogo da criação', async () => {
  const { call } = makeEnv()
  const make = async (game?: string) => (await call('POST', '/api/tourney', { name: 'T', rounds: [], game })).data.code as string
  const pk = await make('pokemon'), op = await make()
  const read = async (c: string) => (await call('GET', `/api/tourney/${c}`)).data
  assert.deepEqual([(await read(pk)).data.game, 'game' in (await read(op)).data], ['pokemon', false])
  // App antigo, que não manda o jogo, não apaga; e ninguém troca depois.
  await call('PUT', `/api/tourney/${pk}`, { v: 1, data: { name: 'T2', rounds: [] } })
  await call('PUT', `/api/tourney/${op}`, { v: 1, data: { name: 'T2', rounds: [], game: 'magic' } })
  assert.deepEqual([(await read(pk)).data, (await read(op)).data], [{ name: 'T2', rounds: [], game: 'pokemon' }, { name: 'T2', rounds: [] }])
})

test('banco: as chamadas do servidor antigo continuam valendo com a migração nova', async () => {
  await setup()
  const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
    const r = await fetch(`${SUPABASE.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE.SUPABASE_SECRET_KEY }, body: JSON.stringify(args) })
    assert.equal(r.status, 200, `${fn}: ${await r.clone().text()}`)
    return r.json()
  }
  const p_match = { at: Date.now(), won: true, quick: true, opp: 'beto', leader: 'OP01-001', oppLeader: 'OP02-001', deck: 'x', turns: 5 }
  const prof = await rpc('match_record', { p_name: 'ana', p_season: '2026-12', p_match, p_track_leader: true })
  assert.deepEqual([prof.points, prof.sPoints, prof.games, 'game' in prof.recent[0]], [3, 3, undefined, false])
  const row = [{ user: 'ana', points: 3, wins: 1, losses: 0 }]
  assert.deepEqual([await rpc('ranking_get', { p_season: '2026-12' }), await rpc('ranking_get', { p_season: null })], [row, row])
  assert.deepEqual(await rpc('champions_get', { p_current: '2027-01' }), [{ season: '2026-12', top: row }])
  assert.equal(await rpc('league_create', { p_code: 'ABCDEF', p_owner: 'ana', p_name: 'Liga', p_weeks: 4, p_per_pair: 2, p_best_of: 1 }), null)
  await rpc('league_join', { p_code: 'ABCDEF', p_name: 'beto' })
  assert.deepEqual(await rpc('league_loss', { p_loser: 'beto', p_winner: 'ana', p_row: { at: Date.now(), leader: '', oppLeader: '', turns: 3 } }), ['Liga'])
  const { meetup } = await rpc('meetup_add', { p_id: 'ABCDEFGH', p_host: 'ana', p_guest: 'beto', p_mode: 'virtual', p_at: Date.now() + 3600_000 })
  assert.deepEqual([meetup.mode, 'game' in meetup], ['virtual', false])
  await rpc('meta_add', { p_rival: 'ana', p_day: '2026-12-30', p_winner: 'OP01-001', p_loser: 'OP02-001' })
  assert.deepEqual(await rpc('meta_get', { p_since: null }), [['OP01-001', 'OP02-001', 1]])
  await rpc('card_fix_add', { p_card: 'OP01-001', p_feat: 'x' })
  assert.equal((await rpc('card_fixes_get')).length, 1)
  assert.deepEqual(await rpc('matchups_get', { p_name: 'ana' }), [['OP01-001', 'OP02-001', 1, 0]])
  await assert.rejects(db.pg.query(`insert into leader_results (day, winner, loser) values (now(), 'xx', 'OP01-001')`), /check/)
})
