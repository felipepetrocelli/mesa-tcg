import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { playerKeys, type Block } from '../../shared/reports.ts'
import worker from '../index.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from feedback; delete from suspensions; delete from accounts;'))

function setup(sql: boolean) {
  const t = makeEnv(sql ? SUPABASE : {})
  if (sql) t.DB.data.set('db:mode', 'supabase2')
  const reg = async (user: string) => auth((await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string)
  const queue = async (id: string, h = {}, avoid: string[] = []) =>
    (await t.call('POST', '/api/queue', { id, name: `N-${id}`, mode: 'virtual', code: `SALA${id}`, cid: `cid-${id}`, avoid, user: 'mentira' }, h)).data
  return { ...t, reg, queue }
}

for (const sql of [false, true]) {
  const where = sql ? 'Supabase' : 'KV'

  test(`${where}: bloquear na partida rápida, não cair de novo e desbloquear`, async () => {
    const { call, reg, queue } = setup(sql)
    const ana = await reg('ana'), beto = await reg('beto')
    await call('POST', '/api/friends', { name: 'ana' }, beto)
    await call('POST', '/api/friends', { name: 'beto' }, ana)
    assert.equal((await queue('A', ana)).status, 'waiting')
    assert.equal((await queue('A')).status, 'waiting') // sem a sessão, a fila lembra da conta
    const m = await queue('B', beto)
    assert.deepEqual([m.status, m.code], ['matched', 'SALAA'])
    await queue('A')

    // O nome inventado no pedido não vale: quem manda é a fila.
    const r = await call('POST', '/api/blocks', { code: 'SALAA', qid: 'A', acc: 'ana', name: 'mentira' }, ana)
    assert.equal(r.data.saved, true)
    assert.deepEqual([r.data.block.user, r.data.block.name], ['beto', 'N-B'])
    await call('POST', '/api/blocks', { acc: 'beto' }, ana) // de novo: não repete
    const blocks = (await call('GET', '/api/blocks', undefined, ana)).data.blocks as Block[]
    assert.equal(blocks.length, 1)
    assert.deepEqual((await call('GET', '/api/blocks', undefined, beto)).data.blocks, [])

    // Amizade desfeita dos dois lados, sem convite e sem adicionar de novo.
    for (const h of [ana, beto]) assert.deepEqual((await call('GET', '/api/friends', undefined, h)).data.friends, [])
    assert.equal((await call('POST', '/api/friends/invite', { to: 'ana', code: 'ABCD' }, beto)).status, 403)
    assert.equal((await call('POST', '/api/friends', { name: 'ana' }, beto)).status, 403)
    assert.equal((await call('POST', '/api/friends', { name: 'beto' }, ana)).status, 403)

    // Nas duas ordens de chegada os dois ficam esperando; uma terceira pessoa entra normalmente.
    const avoid = blocks.flatMap(playerKeys)
    await queue('A2', ana, avoid)
    assert.equal((await queue('B2', beto)).status, 'waiting')
    assert.equal((await queue('C')).code, 'SALAA2')
    assert.equal((await queue('A3', ana, avoid)).status, 'waiting')
    assert.equal((await queue('D')).code, 'SALAB2')

    await call('DELETE', `/api/blocks?id=${encodeURIComponent(blocks[0].id)}`, undefined, beto)
    assert.equal((await call('GET', '/api/blocks', undefined, ana)).data.blocks.length, 1, 'só o dono desbloqueia')
    await call('DELETE', `/api/blocks?id=${encodeURIComponent(blocks[0].id)}`, undefined, ana)
    assert.deepEqual((await call('GET', '/api/blocks', undefined, ana)).data.blocks, [])
    assert.equal((await call('POST', '/api/friends', { name: 'beto' }, ana)).status, 200)
  })

  test(`${where}: sem conta também bloqueia e é bloqueado, pelo navegador`, async () => {
    const { call, reg, queue } = setup(sql)
    const ana = await reg('ana')
    await queue('A', ana)
    await queue('B')
    const visit = await call('POST', '/api/blocks', { code: 'SALAA', qid: 'B' })
    assert.deepEqual([visit.data.saved, visit.data.block.user], [false, 'ana'])
    const mine = await call('POST', '/api/blocks', { code: 'SALAA', qid: 'A' }, ana)
    assert.equal(mine.data.block.user, null)
    assert.ok(mine.data.block.browser && !mine.data.block.browser.includes('cid-B'))
    assert.equal((await call('GET', '/api/blocks', undefined, ana)).data.blocks.length, 1)
    await queue('A', ana)
    // Entrar com conta no mesmo navegador não escapa do bloqueio.
    await queue('A', ana, playerKeys(mine.data.block))
    assert.equal((await queue('B', await reg('beto'))).status, 'waiting')
  })

  test(`${where}: denúncia chega para o admin, confirmada só se a fila juntou os dois`, async () => {
    const { call, reg, queue } = setup(sql)
    const ana = await reg('ana'), beto = await reg('beto'), adm = await reg('admin1')
    await queue('A', ana)
    await queue('B', beto)
    assert.equal((await call('POST', '/api/report', { code: 'SALAA', qid: 'A', reason: 'xx' }, ana)).status, 400)
    assert.equal((await call('POST', '/api/report', { code: 'SALAA', qid: 'A', reason: 'outro' }, ana)).status, 400)
    assert.equal((await call('POST', '/api/report', { code: 'SALAA', qid: 'A', reason: 'camera', text: 'mostrou o que não devia' }, ana)).status, 200)
    // Quem não estava na partida não consegue uma denúncia confirmada.
    assert.equal((await call('POST', '/api/report', { code: 'SALAA', qid: 'Z', acc: 'beto', name: 'Beto', reason: 'ofensa' })).status, 200)
    assert.equal((await call('POST', '/api/report', { acc: 'ana', reason: 'ofensa' }, ana)).status, 400)
    assert.equal((await call('GET', '/api/feedback', undefined, beto)).status, 403)
    assert.equal((await call('GET', '/api/feedback/unread', undefined, adm)).data.unread, 2)
    const list = (await call('GET', '/api/feedback', undefined, adm)).data.list
    const ok = list.find((r: { user: string }) => r.user === 'ana'), other = list.find((r: { user: null }) => !r.user)
    const { browser, ...report } = ok.report
    assert.ok(browser && !browser.includes('cid-B') && !other.report.browser)
    assert.deepEqual([ok.kind, ok.reported, ok.text, report], ['denuncia', 'beto', 'mostrou o que não devia', { reason: 'camera', name: 'N-B', code: 'SALAA', verified: true }])
    assert.deepEqual([other.reported, other.report.verified], ['beto', false])
    for (let i = 0; i < 12; i++) await call('POST', '/api/report', { acc: 'beto', reason: 'ofensa' })
    assert.equal((await call('POST', '/api/report', { acc: 'beto', reason: 'ofensa' })).status, 429)
  })

  test(`${where}: apagar a conta limpa bloqueios e a denúncia perde a conta`, async () => {
    const { call, reg, DB } = setup(sql)
    const ana = await reg('ana'), beto = await reg('beto'), adm = await reg('admin1')
    await call('POST', '/api/blocks', { acc: 'beto' }, ana)
    await call('POST', '/api/blocks', { acc: 'ana' }, beto)
    await call('POST', '/api/report', { acc: 'beto', name: 'Mesa', reason: 'ofensa' }, ana)
    assert.equal((await call('POST', '/api/me/delete', { confirm: 'beto', pass: 'segredo1' }, beto)).status, 200)
    assert.deepEqual((await call('GET', '/api/blocks', undefined, ana)).data.blocks, [])
    const [f] = (await call('GET', '/api/feedback', undefined, adm)).data.list
    assert.deepEqual([f.user, f.reported, f.report.name], ['ana', null, 'Mesa'])
    if (sql) assert.deepEqual([...DB.data.keys()].filter((k) => /^(blocks|fb):/.test(k)), [])
    else assert.equal(DB.data.has('blocks:beto'), false)
  })
}

test('partida rápida some depois de um dia', async (ctx) => {
  const { call, env, queue } = setup(false)
  await queue('A')
  await queue('B')
  const seen = async () => (await call('POST', '/api/blocks', { code: 'SALAA', qid: 'A' })).status
  assert.equal(await seen(), 200)
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() + 25 * 3600_000 })
  assert.equal(await seen(), 404)
  await worker.scheduled(null, env as never)
  ctx.mock.timers.reset()
  assert.equal(await seen(), 404)
})

test('suspender: a partir da denúncia, vale para a conta e para o navegador, até reativar', async () => {
  const { call, reg, queue } = setup(true)
  const ana = await reg('ana'), beto = await reg('beto'), adm = await reg('admin1')
  await call('POST', '/api/friends', { name: 'ana' }, beto)
  await call('POST', '/api/friends', { name: 'beto' }, ana)
  await queue('A', ana)
  await queue('B', beto)
  await call('POST', '/api/report', { code: 'SALAA', qid: 'A', reason: 'ofensa', text: 'xingou' }, ana)
  const [f] = (await call('GET', '/api/feedback', undefined, adm)).data.list
  const url = '/api/admin/suspensions'
  const ok = { report: f.id, days: 7, reason: 'Ofendeu o oponente.' }

  for (const [m, b] of [['GET'], ['POST', ok], ['DELETE']] as const) assert.equal((await call(m, url, b, beto)).status, 403)
  assert.equal((await call('POST', url, ok)).status, 401)
  for (const bad of [{ ...ok, days: 3 }, { ...ok, reason: ' ' }]) assert.equal((await call('POST', url, bad, adm)).status, 400)
  for (const bad of [{ ...ok, report: 'fb:x' }, { days: 7, reason: 'teste', user: 'ninguem' }]) assert.equal((await call('POST', url, bad, adm)).status, 404)
  assert.equal((await call('POST', url, { days: 7, reason: 'teste', user: 'admin1' }, adm)).status, 403)
  assert.equal((await call('GET', '/api/me', undefined, beto)).data.suspended, undefined)

  const r = await call('POST', url, ok, adm)
  assert.equal(r.status, 200)
  const [s] = r.data.list
  assert.deepEqual([s.user, s.name, s.reason, s.browsers], ['beto', 'N-B', 'Ofendeu o oponente', 1])
  assert.ok(Math.abs(s.until - Date.now() - 7 * 86400_000) < 60_000)
  assert.equal((await call('GET', '/api/feedback', undefined, adm)).data.list[0].done, true)

  // Fora da fila com a conta, sem a conta no mesmo navegador e com outra conta nele.
  const caio = await reg('caio')
  const denied = await call('POST', '/api/queue', { id: 'B2', name: 'x', mode: 'virtual', code: 'SALAB2', cid: 'cid-novo' }, beto)
  assert.equal(denied.status, 403)
  assert.match(denied.data.error, /^Sua conta está suspensa até .*Motivo: Ofendeu o oponente\.$/)
  assert.match((await queue('B')).error, /^Este navegador está suspenso/)
  assert.match((await queue('B', caio)).error, /^Este navegador/)
  // O navegador novo que a conta suspensa usou também ficou de fora.
  assert.equal((await call('POST', '/api/queue', { id: 'B3', mode: 'virtual', code: 'SALAB3', cid: 'cid-novo' })).status, 403)
  // Quem só dividiu o navegador joga normalmente em outro.
  assert.equal((await queue('C', caio)).status, 'waiting')

  // Não alcança ninguém, mas segue com a conta.
  for (const [p, b] of [['/api/friends', { name: 'caio' }], ['/api/friends/invite', { to: 'ana', code: 'ABCD' }], ['/api/decks/share', { to: 'ana', deck: { name: 'x', cards: {} } }], ['/api/leagues', { name: 'L', weeks: 4, perPair: 1 }], ['/api/photo', { data: 'x' }]] as const)
    assert.equal((await call('POST', p, b, beto)).status, 403, p)
  assert.equal((await call('POST', '/api/friends/invite', { to: 'beto', code: 'ABCD' }, ana)).status, 200)
  assert.equal((await call('PUT', '/api/decks', { decks: [] }, beto)).status, 200)
  const me = (await call('GET', '/api/me', undefined, beto)).data.suspended
  assert.deepEqual([me.reason, me.until, me.account], ['Ofendeu o oponente', s.until, true])

  // Suspender de novo troca o prazo, sem repetir; reativar libera na hora.
  const again = (await call('POST', url, { user: 'Beto', days: 0, reason: 'De novo' }, adm)).data.list
  assert.deepEqual([again.length, again[0].until, again[0].browsers], [1, null, 2])
  assert.deepEqual((await call('DELETE', `${url}?id=${encodeURIComponent(again[0].id)}`, undefined, adm)).data.list, [])
  assert.equal((await call('DELETE', `${url}?id=x`, undefined, adm)).status, 404)
  assert.equal((await queue('B', beto)).status, 'matched')
})

test('suspender: sem conta, prazo vencido, conta apagada e quem já estava na fila', async (ctx) => {
  const { call, reg, queue } = setup(true)
  const ana = await reg('ana'), beto = await reg('beto'), adm = await reg('admin1')
  const url = '/api/admin/suspensions'
  const suspend = (b: object) => call('POST', url, { days: 1, reason: 'Trapaceou', ...b }, adm)
  await queue('A', ana)
  await queue('V')
  await call('POST', '/api/report', { code: 'SALAA', qid: 'A', reason: 'trapaca' }, ana)
  const [f] = (await call('GET', '/api/feedback', undefined, adm)).data.list
  assert.deepEqual((await suspend({ report: f.id })).data.list.map((s: { user: null; name: string }) => [s.user, s.name]), [[null, 'N-V']])
  assert.match((await queue('V')).error, /^Este navegador/)
  // Sala por código sem conta: não dá para saber quem é.
  await call('POST', '/api/report', { name: 'Zé', reason: 'trapaca' }, ana)
  const ze = (await call('GET', '/api/feedback', undefined, adm)).data.list.find((x: { report: { name: string } }) => x.report.name === 'Zé')
  assert.equal((await suspend({ report: ze.id })).status, 400)

  // Já esperando na fila: sai em até um minuto.
  await queue('A')
  assert.equal((await queue('B', beto)).status, 'waiting')
  await suspend({ user: 'beto' })
  assert.equal((await queue('B')).status, 'waiting')
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  for (let i = 0; i < 4; i++) {
    ctx.mock.timers.tick(16_000)
    if (i < 3) assert.equal((await queue('B')).status, 'waiting')
  }
  assert.match((await queue('B')).error, /^Sua conta/)
  ctx.mock.timers.reset()

  // Apagar a conta não limpa a suspensão do navegador, e o nome da conta some.
  assert.equal((await call('POST', '/api/me/delete', { confirm: 'beto', pass: 'segredo1' }, beto)).status, 200)
  assert.match((await queue('B')).error, /^Este navegador/)
  await db.pg.exec("update suspensions set until = now() - interval '1 minute'")
  assert.equal((await queue('B')).status, 'waiting')
  assert.deepEqual((await call('GET', url, undefined, adm)).data.list, [])
  await db.pg.exec('select daily_cleanup()')
  assert.equal((await db.pg.query('select 1 from suspensions')).rows.length, 0)
})

test('suspensão com o banco fora do ar não para a fila', async () => {
  const { queue } = setup(true)
  await db.pg.exec('alter function suspension_check(text, text) rename to fora_do_ar')
  try {
    assert.equal((await queue('A')).status, 'waiting')
  } finally {
    await db.pg.exec('alter function fora_do_ar(text, text) rename to suspension_check')
  }
})

test('suspenso não abre nem entra em salas abertas', async (ctx) => {
  const { call, reg } = setup(true)
  const beto = await reg('beto'), adm = await reg('admin1')
  const room = (path: string, id: string, h = {}, extra = {}) => call('POST', `/api/rooms${path}`, { id, name: `N-${id}`, mode: 'virtual', code: `SALA${id}`, cid: `cid-${id}`, avoid: [], ...extra }, h)
  await room('', 'A')
  await room('', 'B', beto)
  const [a, b] = (await room('/list', 'C')).data.rooms
  assert.deepEqual([a.name, b.name], ['N-A', 'N-B'])
  await call('POST', '/api/admin/suspensions', { user: 'beto', days: 1, reason: 'Trapaceou' }, adm)
  const denied = await room('/join', 'B', beto, { room: a.id })
  assert.equal(denied.status, 403)
  assert.match(denied.data.error, /^Sua conta está suspensa/)
  assert.equal((await room('/join', 'B', {}, { room: a.id })).status, 403, 'nem sem a conta, no mesmo navegador')
  // A sala que ele já tinha aberto sai da lista em até um minuto.
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.now() + 61_000 })
  assert.equal((await room('', 'B', beto)).status, 403)
  assert.deepEqual((await room('/list', 'C')).data.rooms.map((r: { name: string }) => r.name), ['N-A'])
  assert.equal((await room('/join', 'C', {}, { room: a.id })).status, 200)
})
