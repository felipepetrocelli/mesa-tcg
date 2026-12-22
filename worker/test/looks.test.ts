import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../index.ts'
import { makeEnv } from './fakes.ts'
import { startSupabase, SUPABASE } from './supabase.ts'

const auth = (token: string) => ({ authorization: `Bearer ${token}` })
let db: Awaited<ReturnType<typeof startSupabase>>
before(async () => {
  db = await startSupabase()
})
after(() => db.stop())
beforeEach(() => db.pg.exec('delete from accounts;'))

function setup() {
  const t = makeEnv(SUPABASE)
  t.DB.data.set('db:mode', 'supabase2')
  const reg = async (user: string) => auth((await t.call('POST', '/api/register', { user, pass: 'segredo1' })).data.token as string)
  const avatars = async (u: string) => (await t.call('GET', `/api/avatars?u=${u}`)).data.avatars as Record<string, string>
  const photo = (id: string) => worker.fetch(new Request(`https://app.test/api/photo?id=${encodeURIComponent(id)}`), t.env as never)
  const images = () => [...t.DB.data.keys()].filter((k) => k.startsWith('photo:'))
  return { ...t, reg, avatars, photo, images }
}
/** Bytes com começo e fim de JPEG; `x` diferencia uma foto da outra. */
const jpeg = (x: number, size = 500) => {
  const b = new Uint8Array(size).fill(x)
  b.set([0xff, 0xd8, 0xff, 0xe0])
  b.set([0xff, 0xd9], size - 2)
  return Buffer.from(b).toString('base64')
}

test('aparência: salva na conta e ignora o que não existe', async () => {
  const { call, reg, avatars } = setup()
  const ana = await reg('ana')
  assert.deepEqual((await call('GET', '/api/look', undefined, ana)).data, { look: null, status: null, photo: null })
  await call('PUT', '/api/look', { mat: 'noite', back: 'sol', avatar: 'polvo' }, ana)
  assert.deepEqual((await call('GET', '/api/look', undefined, ana)).data.look, { mat: 'noite', back: 'sol', avatar: 'polvo' })
  assert.deepEqual(await avatars('ana,beto,ANA,"x'), { ana: 'polvo' })
  // Nome inventado vira o padrão, e "foto" sem ter foto também.
  assert.deepEqual((await call('PUT', '/api/look', { mat: 'x"><img>', back: 3, avatar: 'foto' }, ana)).data.look, { mat: '', back: '', avatar: '' })
  assert.deepEqual(await avatars('ana'), {})
  assert.equal((await call('PUT', '/api/look', { mat: 'noite' })).status, 401)
})

test('foto: só aparece para os outros depois de aprovada, e some quando é retirada', async () => {
  const { call, reg, avatars, photo, images, DB } = setup()
  const ana = await reg('ana'), beto = await reg('beto'), adm = await reg('admin1')
  assert.equal((await call('POST', '/api/photo', { data: `data:image/jpeg;base64,${jpeg(1)}` }, ana)).data.status, 'pending')
  const mine = (await call('GET', '/api/look', undefined, ana)).data
  assert.deepEqual([mine.look.avatar, mine.status, mine.photo], ['foto', 'pending', `data:image/jpeg;base64,${jpeg(1)}`])
  const id = images()[0].slice('photo:'.length)
  assert.deepEqual(await avatars('ana'), {})
  assert.equal((await photo(id)).status, 404)

  assert.equal((await call('GET', '/api/admin/photos', undefined, beto)).status, 403)
  assert.equal((await call('PUT', '/api/admin/photos', { id, ok: true }, ana)).status, 403)
  assert.equal((await call('GET', '/api/feedback/unread', undefined, adm)).data.photos, 1)
  assert.equal((await call('GET', '/api/feedback/unread', undefined, beto)).data.photos, 0)
  const list = (await call('GET', '/api/admin/photos', undefined, adm)).data
  assert.deepEqual([list.pending[0].id, list.pending[0].user, list.pending[0].photo, list.ok.length], [id, 'ana', mine.photo, 0])

  assert.equal((await call('PUT', '/api/admin/photos', { id, ok: true }, adm)).status, 200)
  assert.deepEqual(await avatars('ana'), { ana: `foto:${id}` })
  const r = await photo(id)
  assert.deepEqual([r.status, r.headers.get('content-type'), r.headers.get('x-content-type-options')], [200, 'image/jpeg', 'nosniff'])
  assert.equal(Buffer.from(await r.arrayBuffer()).toString('base64'), jpeg(1))

  // Tirar do ar: a imagem é apagada e a figura volta ao padrão.
  assert.equal((await call('PUT', '/api/admin/photos', { id, ok: false }, adm)).status, 200)
  assert.deepEqual([await avatars('ana'), images(), (await photo(id)).status], [{}, [], 404])
  const after = (await call('GET', '/api/look', undefined, ana)).data
  assert.deepEqual([after.look.avatar, after.status, after.photo], ['', 'refused', null])
  assert.equal(DB.data.has('push:user:admin1'), false)
})

test('foto: trocar depois de aprovada exige aprovar de novo, e a aprovação vale só para a imagem conferida', async () => {
  const { call, reg, avatars, images } = setup()
  const ana = await reg('ana'), adm = await reg('admin1')
  await call('POST', '/api/photo', { data: jpeg(1) }, ana)
  const first = images()[0].slice(6)
  await call('PUT', '/api/admin/photos', { id: first, ok: true }, adm)
  await call('POST', '/api/photo', { data: jpeg(2) }, ana)
  assert.deepEqual(await avatars('ana'), {})
  assert.equal(images().length, 1, 'a imagem antiga é apagada')
  assert.equal((await call('PUT', '/api/admin/photos', { id: first, ok: true }, adm)).status, 404)
  assert.deepEqual(await avatars('ana'), {})

  // Escolher outra figura enquanto espera não publica a foto; tirar a foto apaga a imagem.
  await call('PUT', '/api/look', { avatar: 'bau' }, ana)
  await call('PUT', '/api/admin/photos', { id: images()[0].slice(6), ok: true }, adm)
  assert.deepEqual(await avatars('ana'), { ana: 'bau' })
  await call('DELETE', '/api/photo', undefined, ana)
  assert.deepEqual([images(), await avatars('ana')], [[], { ana: 'bau' }])

  // A de quem cuida do site não espera ninguém.
  assert.equal((await call('POST', '/api/photo', { data: jpeg(3) }, adm)).data.status, 'ok')
  assert.match((await avatars('admin1')).admin1, /^foto:/)
})

test('foto: recusa o que não é JPEG pequeno, limita envios e some com a conta', async () => {
  const { call, reg, images } = setup()
  const ana = await reg('ana')
  for (const data of ['', 'não é base64', Buffer.from('<svg onload=alert(1)>'.repeat(20)).toString('base64'), jpeg(1, 41_000)])
    assert.equal((await call('POST', '/api/photo', { data }, ana)).status, 400)
  assert.equal((await call('POST', '/api/photo', { data: jpeg(1) })).status, 401)
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/api/photo', { data: jpeg(i) }, ana)).status, 200)
  assert.equal((await call('POST', '/api/photo', { data: jpeg(1) }, ana)).status, 429)
  assert.equal(images().length, 1)
  assert.equal((await call('POST', '/api/me/delete', { confirm: 'ana', pass: 'segredo1' }, ana)).status, 200)
  assert.deepEqual(images(), [])
  assert.equal((await db.pg.query('select * from looks')).rows.length, 0)
})
