import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../index.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

const MIN = 60_000
let db: Awaited<ReturnType<typeof startSupabase>>
/** Falha do serviço de push não interessa aqui: responde sempre 201. */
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
beforeEach(() => db.pg.exec('delete from accounts;'))

/** Contas com aviso ligado; ana e beto são amigos. `inbox(u)`: avisos que chegaram desde a última leitura. */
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
  const inbox = async (u: string) => (await t.call('POST', '/api/push/inbox', { endpoint: `https://fcm.googleapis.com/fcm/send/${u}` })).data.msgs as { title: string; body: string; text: string; at: number; url: string }[]
  await inbox('beto')
  const cron = () => worker.scheduled({ cron: '*/5 * * * *' }, t.env as never)
  const list = async (u: string) => (await as[u]('GET', '/api/meetups')).data.meetups
  return { ...t, as, inbox, cron, list }
}
/** Adianta o relógio: a partida fica `min` minutos mais perto (ou no passado). */
const pass = (min: number) => db.pg.exec(`update meetups set starts_at = starts_at - interval '${min} minutes', host_in = host_in - interval '${min} minutes', guest_in = guest_in - interval '${min} minutes'`)

test('agenda: marcar, aceitar e receber os dois lembretes, uma vez cada', async () => {
  const { as, inbox, cron, list, call } = await setup()
  assert.equal((await call('GET', '/api/meetups')).status, 401)
  const at = Date.now() + 120 * MIN
  const r = await as.ana('POST', '/api/meetups', { to: 'Beto', at, mode: 'virtual' })
  assert.equal(r.status, 200)
  assert.equal(r.data.sent, 1)
  const { id } = r.data.meetup
  assert.match(id, /^[A-Z2-9]{8}$/)
  assert.deepEqual(await list('beto'), [{ id, with: 'ana', mode: 'virtual', at, status: 'pending', mine: false }])
  assert.deepEqual(await list('caio'), [])
  const [ask] = await inbox('beto')
  assert.deepEqual([ask.title, ask.text, ask.at, ask.url], ['Partida marcada?', 'ana quer jogar com você com deck digital: {quando}. Você pode?', at, '/?agenda=1'])
  assert.match(ask.body, /\d{2}:\d{2} \(Brasília\)/)

  // Só o outro responde, e só o horário que ele viu.
  assert.equal((await as.ana('POST', `/api/meetups/${id}/accept`, { at })).status, 409)
  assert.equal((await as.caio('POST', `/api/meetups/${id}/accept`, { at })).status, 409)
  assert.equal((await as.beto('POST', `/api/meetups/${id}/accept`, { at: at + 1 })).status, 409)
  assert.equal((await as.beto('POST', `/api/meetups/${id}/accept`, {})).status, 409)
  assert.equal((await as.beto('POST', `/api/meetups/${id}/accept`, { at })).status, 200)
  assert.equal((await inbox('ana'))[0].title, 'Partida confirmada')

  await cron()
  assert.deepEqual(await inbox('ana'), [])
  await pass(95)
  await cron()
  for (const u of ['ana', 'beto']) assert.deepEqual((await inbox(u)).map((m) => m.title), ['Partida chegando'])
  await cron()
  assert.deepEqual(await inbox('ana'), [])
  await pass(26)
  await cron()
  for (const u of ['ana', 'beto']) assert.deepEqual((await inbox(u)).map((m) => m.title), ['Hora da partida'])
  await cron()
  assert.deepEqual(await inbox('ana'), [])
  // Passou: some da lista e, um dia depois, do banco.
  await pass(200)
  assert.deepEqual(await list('ana'), [])
  await pass(24 * 60)
  await cron()
  assert.equal((await db.pg.query('select 1 from meetups')).rows.length, 0)
})

test('agenda: abrir a sala avisa o outro e dispensa o lembrete de quem já entrou', async () => {
  const { as, inbox, cron } = await setup()
  const at = Date.now() + 60 * MIN
  const { id } = (await as.ana('POST', '/api/meetups', { to: 'beto', at, mode: 'fisico' })).data.meetup
  await pass(35)
  assert.equal((await as.beto('POST', `/api/meetups/${id}/enter`)).status, 409, 'sem aceitar, não abre')
  await pass(-35)
  await as.beto('POST', `/api/meetups/${id}/accept`, { at })
  assert.equal((await as.beto('POST', `/api/meetups/${id}/enter`)).status, 409, 'ainda é cedo')
  await pass(35)
  assert.equal((await as.caio('POST', `/api/meetups/${id}/enter`)).status, 409)
  await inbox('ana')
  assert.deepEqual((await as.beto('POST', `/api/meetups/${id}/enter`)).data, { code: id, host: false })
  await as.beto('POST', `/api/meetups/${id}/enter`)
  assert.deepEqual((await inbox('ana')).map((m) => m.body), ['beto já está na sala esperando você.'])
  await pass(26)
  await inbox('beto')
  await cron()
  assert.deepEqual((await inbox('ana')).map((m) => m.title), ['Hora da partida'])
  assert.deepEqual(await inbox('beto'), [])
  assert.deepEqual((await as.ana('POST', `/api/meetups/${id}/enter`)).data, { code: id, host: true })
  assert.deepEqual(await inbox('beto'), [], 'beto já está lá')
})

test('agenda: outro horário volta a esperar resposta; recusar e desmarcar avisam', async () => {
  const { as, inbox, list } = await setup()
  const at = Date.now() + 5 * 60 * MIN
  const { id } = (await as.ana('POST', '/api/meetups', { to: 'beto', at, mode: 'virtual' })).data.meetup
  assert.equal((await as.beto('POST', `/api/meetups/${id}/move`, { at: Date.now() - 1 })).status, 400)
  assert.equal((await as.caio('POST', `/api/meetups/${id}/move`, { at: at + MIN })).status, 409)
  assert.equal((await as.beto('POST', `/api/meetups/${id}/move`, { at: at + 30 * MIN })).status, 200)
  assert.equal((await inbox('ana'))[0].title, 'Outro horário')
  assert.equal((await as.beto('POST', `/api/meetups/${id}/accept`, { at: at + 30 * MIN })).status, 409)
  assert.equal((await as.ana('POST', `/api/meetups/${id}/accept`, { at })).status, 409)
  assert.equal((await as.ana('POST', `/api/meetups/${id}/accept`, { at: at + 30 * MIN })).status, 200)
  assert.equal((await list('beto'))[0].status, 'accepted')
  await inbox('beto')
  await as.caio('DELETE', `/api/meetups/${id}`)
  assert.equal((await list('ana')).length, 1)
  await as.ana('DELETE', `/api/meetups/${id}`)
  assert.deepEqual((await inbox('beto')).map((m) => m.title), ['Partida desmarcada'])
  assert.equal((await as.ana('DELETE', `/api/meetups/${id}`)).status, 200)
  assert.deepEqual(await list('beto'), [])

  const b = (await as.ana('POST', '/api/meetups', { to: 'beto', at, mode: 'virtual' })).data.meetup
  await as.beto('DELETE', `/api/meetups/${b.id}`)
  assert.equal((await inbox('ana')).at(-1)!.title, 'Partida recusada')
})

test('agenda: só com amigos, sem repetir horário, e o bloqueio some com tudo', async () => {
  const { as, inbox, cron, list } = await setup()
  const at = Date.now() + 60 * MIN
  const add = (o: object) => as.ana('POST', '/api/meetups', { to: 'beto', at, mode: 'virtual', ...o })
  for (const [o, status] of [[{ to: 'caio' }, 403], [{ to: 'ana' }, 403], [{ to: '' }, 403], [{ at: Date.now() }, 400], [{ at: 'x' }, 400], [{ at: at + 90 * 86400_000 }, 400], [{ mode: 'x' }, 400]] as const)
    assert.equal((await add(o)).status, status, JSON.stringify(o))
  const { id } = (await add({})).data.meetup
  assert.equal((await as.beto('POST', '/api/meetups', { to: 'ana', at: at + 30 * MIN, mode: 'virtual' })).status, 409)
  assert.equal((await add({ at: at + 120 * MIN })).status, 200)
  await as.beto('POST', `/api/meetups/${id}/accept`, { at })
  await as.beto('POST', '/api/blocks', { acc: 'ana' })
  for (const u of ['ana', 'beto']) assert.deepEqual(await list(u), [])
  await inbox('ana')
  await pass(35)
  await cron()
  assert.deepEqual(await inbox('ana'), [])
  assert.equal((await as.ana('POST', `/api/meetups/${id}/enter`)).status, 409)
  // Apagar a conta leva as partidas marcadas.
  await as.beto('POST', '/api/me/delete', { confirm: 'beto', pass: 'segredo1' })
  assert.equal((await db.pg.query('select 1 from meetups')).rows.length, 0)
})

test('agenda: a rotina do wrangler é a mesma que o servidor espera', () => {
  const crons = /"crons": (\[.*\])/.exec(readFileSync(new URL('../../wrangler.jsonc', import.meta.url), 'utf8'))![1]
  assert.deepEqual(JSON.parse(crons), ['17 9 * * *', '*/5 * * * *'])
})
