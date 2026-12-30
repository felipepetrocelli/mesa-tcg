import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import type { Note } from '../../shared/notes.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())

test('anotações na conta: grava, recusa versão velha, apaga, limita e some com a conta', async () => {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const login = async (u: string) => {
    const { token } = (await t.call('POST', '/api/register', { user: u, pass: 'segredo1' })).data
    return (b: unknown, p = '/api/notes') => t.call('POST', p, b, { authorization: `Bearer ${token}` })
  }
  const [ana, beto] = [await login('ana'), await login('beto')]
  const sync = async (who: typeof ana, ...notes: Partial<Note>[]) => {
    const r = await who({ notes: notes.map((n) => ({ mine: '', rev: 0, ...n })) })
    assert.equal(r.status, 200)
    return r.data.notes as Note[]
  }
  const foe = 'OP01-001'
  assert.equal((await t.call('POST', '/api/notes', { notes: [] })).status, 401)
  const bad = [{ foe: '<b>' }, { foe, mine: 'x' }, { foe, text: 3 }, { foe, rev: -1 }, { foe, rev: 1.5 }, { foe, rev: '0' }]
  for (const b of [{}, { notes: 'x' }, { notes: [null] }, { notes: Array(51).fill({ foe, mine: '', text: 'a', rev: 0 }) }, ...bad.map((n) => ({ notes: [{ mine: '', text: 'a', rev: 0, ...n }] }))])
    assert.equal((await ana(b)).status, 400, JSON.stringify(b).slice(0, 80))

  assert.deepEqual(await sync(ana), [])
  // Arte alternativa é o mesmo Líder, e o texto entra sem sobra nas pontas.
  const [a] = await sync(ana, { foe: `${foe}_p1`, text: '  guardar counter 🏴‍☠️ \n' })
  assert.deepEqual({ ...a, rev: 0 }, { foe, mine: '', text: 'guardar counter 🏴‍☠️', rev: 0 })
  assert.ok(a.rev > 1e12)
  // A geral e a de um Líder meu são separadas.
  assert.equal((await sync(ana, { foe, mine: 'OP02-001', text: 'atacar cedo' })).length, 2)

  // Dois aparelhos: o que se baseia na versão velha não apaga o texto do outro.
  const get = (l: Note[]) => l.find((n) => n.foe === foe && !n.mine)
  const b = get(await sync(ana, { foe, text: 'do celular', rev: a.rev }))!
  assert.ok(b.rev > a.rev)
  assert.deepEqual(get(await sync(ana, { foe, text: 'do PC', rev: a.rev })), b)
  assert.deepEqual(get(await sync(ana, { foe, text: '', rev: a.rev })), b)
  assert.deepEqual(get(await sync(ana, { foe, text: 'nova', rev: 0 })), b)
  assert.equal(get(await sync(ana, { foe, text: ' ', rev: b.rev })), undefined)

  assert.deepEqual(await sync(beto), [])
  await db.pg.exec(`insert into matchup_notes select 'beto', 'L' || n, '', 'x', 1 from generate_series(1, 499) n`)
  assert.equal((await sync(beto, { foe, text: 'a' }, { foe: 'OP01-002', text: 'b' })).length, 500)
  // Cheio: mudar uma que já existe continua valendo.
  assert.equal((await sync(beto, { foe: 'OP01-003', text: 'c' })).length, 500)
  const long = get(await sync(beto, { foe, text: 'é'.repeat(5000), rev: get(await sync(beto))!.rev }))!
  assert.equal(long.text.length, 4000)

  const count = async (u: string) => (await db.pg.query(`select 1 from matchup_notes where account = $1`, [u])).rows.length
  assert.equal(await count('ana'), 1)
  await ana({ confirm: 'ana', pass: 'segredo1' }, '/api/me/delete')
  assert.equal(await count('ana'), 0)
})
