import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())

const game = (id: string, at: number, over = {}) => ({ id, at, deck: 'Zoro', leader: 'OP01-001', oppDeck: 'Kaido', oppLeader: 'OP01-061', result: 'win', turns: 8, level: 'hard', first: true, ...over })

test('treino na conta: guarda uma vez, limpa o que veio torto, zera e some com a conta', async () => {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const login = async (u: string) => {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    return (p: string, b: unknown) => t.call('POST', p, b, { authorization: `Bearer ${token}` })
  }
  const [ana, beto] = [await login('ana'), await login('beto')]
  assert.equal((await t.call('POST', '/api/training', { games: [] })).status, 401)
  assert.equal((await ana('/api/training', {})).status, 400)
  assert.equal((await ana('/api/training', { games: Array(501).fill(game('solo-x', 1)) })).status, 400)

  const list = [game('solo-1', 1000), game('solo-2', 2000, { result: 'loss', leader: '<b>', level: 'x', turns: -3, first: undefined, extra: 1 })]
  const { games } = (await ana('/api/training', { games: [...list, game('?', 1), game('solo-3', 0), game('solo-4', 1, { result: null }), null] })).data
  assert.deepEqual(games, [{ id: 'solo-2', at: 2000, deck: 'Zoro', oppDeck: 'Kaido', oppLeader: 'OP01-061', result: 'loss', turns: 0, level: 'normal', first: false }, list[0]])
  // De novo: não duplica nem troca o resultado. Outra conta não vê.
  assert.deepEqual((await ana('/api/training', { games: [game('solo-1', 1000, { result: 'loss' })] })).data.games, games)
  assert.deepEqual((await beto('/api/training', { games: [] })).data.games, [])

  // Teto: ficam as 2000 mais novas.
  await db.pg.exec(`insert into training_games select 'beto', 'velha-' || n, n, '{}' from generate_series(1, 2000) n`)
  await beto('/api/training', { games: [game('nova', 5000)] })
  const ids = (await beto('/api/training', { games: [] })).data.games.map((g: any) => g.id)
  assert.deepEqual([ids.length, ids[0], ids.at(-1)], [2000, 'nova', 'velha-2'])

  assert.equal((await ana('/api/training/remove', {})).status, 400)
  await ana('/api/training/remove', { ids: ['solo-1', 5, 'velha-9'] })
  assert.deepEqual((await ana('/api/training', { games: [] })).data.games.map((g: any) => g.id), ['solo-2'])
  assert.equal((await beto('/api/training', { games: [] })).data.games.length, 2000)
  await ana('/api/training/remove', { all: true })
  assert.deepEqual((await ana('/api/training', { games: [] })).data.games, [])

  await beto('/api/me/delete', { confirm: 'beto', pass: 'segredo1' })
  assert.equal((await db.pg.query(`select 1 from training_games`)).rows.length, 0)
})
