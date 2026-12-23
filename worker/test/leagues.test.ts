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

/** Site ligado no Supabase, com as contas pedidas; `as.ana('GET', '')` chama /api/leagues logado. */
async function setup(...users: string[]) {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase')
  const raw: Record<string, (method: string, path: string, body?: unknown) => ReturnType<typeof t.call>> = {}
  for (const u of users) {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    raw[u] = (m, p, b) => t.call(m, p, b, { authorization: `Bearer ${token}` })
  }
  const as = Object.fromEntries(users.map((u) => [u, (m: string, p: string, b?: unknown) => raw[u](m, `/api/leagues${p}`, b)]))
  return { ...t, raw, as }
}
const NEW = { name: 'Liga de janeiro', weeks: 4, perPair: 2 }
/** Finge que as partidas já registradas aconteceram há uma hora. */
const age = () => db.pg.exec(`update league_games set played_at = played_at - interval '1 hour'`)

test('liga: criar, entrar pelo código e ver só quem participa', async () => {
  const { call, as } = await setup('ana', 'beto', 'caio')
  assert.equal((await call('GET', '/api/leagues')).status, 401)
  for (const bad of [{ ...NEW, name: ' ' }, { ...NEW, weeks: 3 }, { ...NEW, perPair: 99 }, {}]) assert.equal((await as.ana('POST', '', bad)).status, 400)
  const r = await as.ana('POST', '', NEW)
  assert.equal(r.status, 200)
  const { code, ends, ...rest } = r.data.league
  assert.match(code, /^[A-Z2-9]{6}$/)
  assert.ok(Math.abs(ends - Date.now() - 28 * 86400_000) < 60_000)
  assert.deepEqual([rest.name, rest.owner, rest.perPair, rest.members, rest.pairs, rest.games], ['Liga de janeiro', 'ana', 2, ['ana'], [], []])

  assert.equal((await as.beto('GET', `/${code}`)).status, 404)
  assert.deepEqual((await as.beto('POST', '/ZZZZZZ/join')).data, { error: 'Não achei essa liga. Confira o código.' })
  for (let i = 0; i < 2; i++) assert.deepEqual((await as.beto('POST', `/${code}/join`)).data.league.members, ['ana', 'beto'])
  assert.deepEqual((await as.beto('GET', '')).data.leagues, [{ code, name: 'Liga de janeiro', ends, members: 2 }])
  assert.deepEqual((await as.caio('GET', '')).data.leagues, [])
})

test('liga: a partida do app entra sozinha, só pelo registro de quem perdeu', async () => {
  const { raw, as } = await setup('ana', 'beto', 'caio')
  const { code } = (await as.ana('POST', '', NEW)).data.league
  await as.beto('POST', `/${code}/join`)
  const lost = { won: false, vs: 'ana', leader: 'OP01-001', oppLeader: 'OP02-001', turns: 9 }
  // Quem venceu não registra nada, nem partida contra quem está fora da liga.
  await raw.ana('POST', '/api/result', { ...lost, won: true, vs: 'beto' })
  assert.deepEqual((await raw.caio('POST', '/api/result', lost)).data.leagues, [])
  assert.deepEqual((await as.ana('GET', `/${code}`)).data.league.pairs, [])
  // Não precisam ser amigos: basta estar na mesma liga. Repetida em seguida não conta.
  assert.deepEqual((await raw.beto('POST', '/api/result', lost)).data.leagues, ['Liga de janeiro'])
  assert.deepEqual((await raw.beto('POST', '/api/result', lost)).data.leagues, [])
  const l = (await as.ana('GET', `/${code}`)).data.league
  assert.deepEqual(l.pairs, [['beto', 'ana', 1]])
  const { id: _, at: __, ...g } = l.games[0]
  assert.deepEqual(g, { loser: 'beto', winner: 'ana', leader: 'OP01-001', oppLeader: 'OP02-001', turns: 9, manual: false, loserWins: null })
  // O limite por dupla soma os dois lados.
  await age()
  assert.equal((await raw.ana('POST', '/api/result', { ...lost, vs: 'beto' })).data.leagues.length, 1)
  await age()
  assert.deepEqual((await raw.beto('POST', '/api/result', lost)).data.leagues, [])
})

test('liga: derrota marcada à mão não repete a do app e não vale fora do grupo ou do prazo', async () => {
  const { raw, as } = await setup('ana', 'beto', 'caio')
  const { code } = (await as.ana('POST', '', NEW)).data.league
  await as.beto('POST', `/${code}/join`)
  await raw.beto('POST', '/api/result', { won: false, vs: 'ana' })
  assert.equal((await as.beto('POST', `/${code}/loss`, { to: 'ana' })).status, 409)
  await age()
  const r = await as.beto('POST', `/${code}/loss`, { to: 'ana' })
  assert.deepEqual([r.data.league.pairs, r.data.league.games[0].manual], [[['beto', 'ana', 2]], true])
  assert.equal((await as.ana('POST', `/${code}/loss`, { to: 'caio' })).status, 400)
  assert.equal((await as.ana('POST', `/${code}/loss`, { to: 'ana' })).status, 400)
  assert.equal((await as.caio('POST', `/${code}/loss`, { to: 'ana' })).status, 404)

  // Fim do prazo: a tabela fica, mas nada mais entra.
  await db.pg.exec(`delete from league_games; update leagues set ends_at = now() - interval '1 minute'`)
  assert.equal((await as.beto('POST', `/${code}/loss`, { to: 'ana' })).status, 400)
  assert.deepEqual((await raw.beto('POST', '/api/result', { won: false, vs: 'ana' })).data.leagues, [])
  assert.equal((await as.caio('POST', `/${code}/join`)).data.error, 'Essa liga já terminou.')
  assert.equal((await as.ana('GET', `/${code}`)).status, 200)
})

test('liga: só quem venceu ou cuida da liga tira partida; só quem cuida tira gente ou apaga', async () => {
  const { as } = await setup('ana', 'beto', 'caio')
  const { code } = (await as.ana('POST', '', NEW)).data.league
  for (const u of ['beto', 'caio']) await as[u]('POST', `/${code}/join`)
  const gid = async () => (await as.ana('GET', `/${code}`)).data.league.games[0].id
  await as.beto('POST', `/${code}/loss`, { to: 'caio' })
  assert.equal((await as.beto('DELETE', `/${code}/games/${await gid()}`)).status, 403)
  assert.deepEqual((await as.caio('DELETE', `/${code}/games/${await gid()}`)).data.league.games, [])
  await as.beto('POST', `/${code}/loss`, { to: 'caio' })
  assert.equal((await as.ana('DELETE', `/${code}/games/${await gid()}`)).status, 200)

  assert.equal((await as.beto('DELETE', `/${code}/members?u=caio`)).status, 403)
  assert.equal((await as.beto('DELETE', `/${code}`)).status, 403)
  await as.beto('POST', `/${code}/loss`, { to: 'caio' })
  assert.equal((await as.ana('DELETE', `/${code}/members?u=caio`)).status, 200)
  assert.deepEqual((await as.ana('GET', `/${code}`)).data.league.games, [])
  assert.equal((await as.caio('GET', `/${code}`)).status, 404)

  // Quem cuida sai: passa para o próximo, que agora pode apagar.
  assert.equal((await as.ana('DELETE', `/${code}/members`)).status, 200)
  assert.equal((await as.beto('GET', `/${code}`)).data.league.owner, 'beto')
  assert.equal((await as.beto('DELETE', `/${code}`)).status, 200)
  assert.deepEqual((await as.beto('GET', '')).data.leagues, [])
})

test('liga: apagar a conta tira a pessoa e as partidas; liga vazia some', async () => {
  const { raw, as } = await setup('ana', 'beto')
  const { code } = (await as.ana('POST', '', NEW)).data.league
  await as.beto('POST', `/${code}/join`)
  await as.ana('POST', `/${code}/loss`, { to: 'beto' })
  assert.equal((await raw.ana('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' })).status, 200)
  const l = (await as.beto('GET', `/${code}`)).data.league
  assert.deepEqual([l.owner, l.members, l.games], ['beto', ['beto'], []])
  await as.beto('DELETE', `/${code}/members`)
  assert.equal((await db.pg.query('select 1 from leagues')).rows.length, 0)
})

test('liga: limites de participantes e de ligas por conta; convite só para amigo', async () => {
  const { raw, as } = await setup('ana', 'beto')
  const { code } = (await as.ana('POST', '', NEW)).data.league
  await db.pg.exec(`insert into accounts (name, salt, hash) select 'robo' || n, '', '' from generate_series(1, 19) n; insert into league_members (league, account) select '${code}', 'robo' || n from generate_series(1, 19) n`)
  assert.equal((await as.beto('POST', `/${code}/join`)).data.error, 'Liga cheia (20 participantes).')
  for (let i = 1; i < 10; i++) assert.equal((await as.ana('POST', '', NEW)).status, 200)
  await db.pg.exec(`insert into leagues (code, name, ends_at, per_pair) values ('AAAAAA', 'x', now() + interval '1 day', 1)`)
  assert.match((await as.ana('POST', '/AAAAAA/join')).data.error, /já está em 10 ligas/)
  assert.equal((await as.ana('POST', `/${code}/invite`, { to: 'beto' })).status, 403)
  await raw.ana('POST', '/api/friends', { name: 'beto' })
  assert.equal((await as.ana('POST', `/${code}/invite`, { to: 'beto' })).status, 200)
  assert.equal((await as.beto('POST', `/${code}/invite`, { to: 'ana' })).status, 404)
})

test('liga: falha no banco não derruba o perfil de quem perdeu', async () => {
  const { raw } = await setup('ana', 'beto')
  await db.pg.exec('alter function league_loss rename to league_loss_off')
  const r = await raw.beto('POST', '/api/result', { won: false, vs: 'ana' })
  await db.pg.exec('alter function league_loss_off rename to league_loss')
  assert.deepEqual([r.status, r.data.losses, r.data.leagues], [200, 1, []])
})

test('liga: derrota confirmada depois não se confunde com uma partida mais nova', async () => {
  const { as } = await setup('ana', 'beto')
  const { code } = (await as.ana('POST', '', NEW)).data.league
  await as.beto('POST', `/${code}/join`)
  const lose = async (at: number) => (await db.pg.query<{ r: string[] }>(`select league_loss('beto', 'ana', '{"at":${at}}') as r`)).rows[0].r
  const now = Date.now()
  assert.equal((await lose(now)).length, 1)
  assert.equal((await lose(now - 10_000)).length, 0)
  assert.equal((await lose(now - 3600_000)).length, 1)
})

test('liga melhor de 3: só conta a série terminada, com o placar', async () => {
  const { raw, as } = await setup('ana', 'beto')
  assert.equal((await as.ana('POST', '', { ...NEW, bestOf: 5 })).status, 400)
  const { code, bestOf } = (await as.ana('POST', '', { ...NEW, bestOf: 3 })).data.league
  assert.equal(bestOf, 3)
  const one = (await as.ana('POST', '', { ...NEW, name: 'Partida única' })).data.league
  assert.equal(one.bestOf, 1)
  for (const c of [code, one.code]) await as.beto('POST', `/${c}/join`)
  const lost = { won: false, vs: 'ana', turns: 7 }
  // Jogo 1: a liga de partida única conta; a de melhor de 3 espera o fim da série.
  assert.deepEqual((await raw.beto('POST', '/api/result', lost)).data.leagues, ['Partida única'])
  await age()
  assert.deepEqual((await raw.beto('POST', '/api/result', { ...lost, bo3: 1 })).data.leagues.sort(), ['Liga de janeiro', 'Partida única'])
  const l = (await as.ana('GET', `/${code}`)).data.league
  assert.deepEqual([l.pairs, l.games[0].loserWins], [[['beto', 'ana', 1]], 1])
  assert.equal((await as.ana('GET', `/${one.code}`)).data.league.games[0].loserWins, null)
  // Placar que não existe não vale como série.
  await age()
  assert.deepEqual((await raw.beto('POST', '/api/result', { ...lost, bo3: 2 })).data.leagues, [])

  assert.equal((await as.ana('POST', `/${code}/loss`, { to: 'beto' })).data.error, 'Diga o placar da melhor de 3.')
  assert.equal((await as.ana('POST', `/${code}/loss`, { to: 'beto', bo3: 0 })).data.league.games[0].loserWins, 0)
})
