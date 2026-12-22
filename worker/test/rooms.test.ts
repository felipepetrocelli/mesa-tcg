import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playerKeys, type Block } from '../../shared/reports.ts'
import { makeEnv } from './fakes.ts'

type Item = { id: string; name: string; mode: string; secs: number }
const auth = (token: string) => ({ authorization: `Bearer ${token}` })

function setup() {
  const t = makeEnv()
  const reg = async (user: string) => auth((await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string)
  const who = (id: string, avoid: string[] = []) => ({ id, name: `N-${id}`, mode: 'virtual', cid: `cid-${id}`, avoid, user: 'mentira' })
  const open = (id: string, h = {}, avoid: string[] = [], extra = {}) => t.call('POST', '/api/rooms', { ...who(id, avoid), code: `SALA${id}`, ...extra }, h)
  const list = async (id: string, h = {}, avoid: string[] = []) => (await t.call('POST', '/api/rooms/list', who(id, avoid), h)).data.rooms as Item[]
  const join = (id: string, room: string, h = {}, avoid: string[] = [], extra = {}) => t.call('POST', '/api/rooms/join', { ...who(id, avoid), room, ...extra }, h)
  const close = async (id: string) => (await t.call('DELETE', `/api/rooms?id=${id}`)).data.opp as string | null
  return { ...t, reg, open, list, join, close }
}

test('sala aberta: aparece, um entra e os outros não veem mais', async () => {
  const { open, list, join, close } = setup()
  assert.equal((await open('A')).status, 200)
  await open('F', {}, [], { mode: 'fisico' })
  assert.deepEqual(await list('A').then((l) => l.map((r) => r.name)), ['N-F'], 'a minha sala não aparece para mim')
  const rooms = await list('B')
  assert.deepEqual(rooms.map((r) => [r.name, r.mode]), [['N-A', 'virtual'], ['N-F', 'fisico']])
  assert.ok(!/SALA|cid-|"A"/.test(JSON.stringify(rooms)), 'a lista não revela o código da sala nem o número secreto do dono')
  await open('A') // renovar não muda a sala
  assert.equal((await list('B'))[0].id, rooms[0].id)

  assert.equal((await join('B', rooms[1].id)).status, 400, 'outro modo')
  const r = await join('B', rooms[0].id)
  assert.deepEqual([r.status, r.data], [200, { code: 'SALAA', opp: 'N-A' }])
  assert.equal((await join('C', rooms[0].id)).status, 409)
  await open('A')
  assert.deepEqual((await list('C')).map((x) => x.name), ['N-F'])
  assert.equal(await close('A'), 'N-B')
  assert.equal(await close('A'), null)
})

test('quem desiste devolve a sala; dono que some sai da lista', async (ctx) => {
  const { open, list, join, close } = setup()
  ctx.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 })
  await open('A')
  const [a] = await list('B')
  await join('B', a.id)
  assert.deepEqual(await list('C'), [])
  ctx.mock.timers.tick(31_000)
  assert.equal((await list('C'))[0].secs, 31)
  // Depois disso, quem entrar pelo código é outra pessoa: o dono não recebe o nome de quem desistiu.
  assert.equal(await close('A'), null)
  await open('A')
  await open('D')
  const [x, y] = await list('B')
  await join('B', x.id)
  await join('B', y.id)
  assert.deepEqual((await list('C')).map((r) => r.id), [x.id], 'um jogador segura uma sala por vez')
  ctx.mock.timers.tick(76_000)
  assert.deepEqual(await list('C'), [])
})

test('bloqueio vale na lista e na entrada, para os dois lados', async () => {
  const { call, reg, open, list, join } = setup()
  const ana = await reg('ana'), beto = await reg('beto')
  await open('A', ana)
  const [room] = await list('B', beto)
  await join('B', room.id, beto)
  // Os dois se encontraram pela lista: a denúncia e o bloqueio são confirmados pelo servidor.
  const b = (await call('POST', '/api/blocks', { code: 'SALAA', qid: 'A' }, ana)).data.block as Block
  assert.deepEqual([b.user, b.name], ['beto', 'N-B'])
  assert.equal((await call('POST', '/api/blocks', { code: 'SALAA', qid: 'Z' }, ana)).status, 404)

  await open('A2', ana, playerKeys(b))
  const [seen] = await list('C')
  assert.equal(seen.name, 'N-A2')
  assert.deepEqual(await list('B2', beto), [], 'o bloqueado não vê a sala')
  assert.equal((await join('B2', seen.id, beto)).status, 409, 'nem entra sabendo o número dela')
  assert.deepEqual(await list('B'), [], 'sair da conta no mesmo navegador não adianta')

  await open('B3', beto)
  assert.deepEqual((await list('A3', ana, playerKeys(b))).map((r) => r.name).includes('N-B3'), false, 'quem bloqueou não vê a sala do bloqueado')
  assert.ok((await list('C')).some((r) => r.name === 'N-B3'))
})

test('pedidos inválidos', async () => {
  const { call, open, list } = setup()
  assert.equal((await open('')).status, 400)
  assert.equal((await open('A', {}, [], { code: 'X' })).status, 400)
  assert.equal((await call('GET', '/api/rooms')).status, 400)
  assert.equal((await open('A', {}, [], { name: '  ' })).status, 200)
  assert.equal((await list('B'))[0].name, 'Jogador')
})
