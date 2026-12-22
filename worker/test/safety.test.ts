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
beforeEach(() => db.pg.exec('delete from feedback; delete from accounts;'))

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
    assert.deepEqual([ok.kind, ok.reported, ok.text, ok.report], ['denuncia', 'beto', 'mostrou o que não devia', { reason: 'camera', name: 'N-B', code: 'SALAA', verified: true }])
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
