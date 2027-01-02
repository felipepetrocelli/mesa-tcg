import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { OFFICIAL_ART } from '../../shared/games.ts'
import { PACE } from '../durable/cardPhotos.ts'
import { makeEnv } from './fakes.ts'

const real = globalThis.fetch
Object.assign(PACE, { gap: 1, pause: 10, most: 1000, patience: 60, lease: 30 })
afterEach(() => {
  globalThis.fetch = real
  OFFICIAL_ART.yugioh = true
})
/** Imita a fonte das fotos e guarda os pedidos feitos. */
function source(answer: (code: string) => Response) {
  const seen: string[] = []
  globalThis.fetch = (async (u: string | URL | Request) => {
    seen.push(String(u))
    await new Promise((ok) => setTimeout(ok, 2))
    return answer(/(\d+)\.jpg$/.exec(String(u))![1])
  }) as typeof fetch
  return { seen }
}
const jpg = (body: BodyInit = 'foto') => new Response(body, { headers: { 'content-type': 'image/jpeg' } })
const url = (code: string | number) => `/api/yugioh/img/${code}`

test('foto de Yu-Gi-Oh!: baixa uma vez só, mesmo com dois pedidos juntos', async () => {
  const { seen } = source(() => jpg())
  const { call, DB } = makeEnv()
  DB.get = () => Promise.reject(new Error('a foto não pode abrir o banco'))
  const [a, b] = await Promise.all([call('GET', url(2511)), call('GET', url('00002511'))])
  assert.deepEqual([a.status, a.data, b.status], [200, 'foto', 200])
  assert.equal((await call('GET', url(2511))).data, 'foto')
  assert.deepEqual(seen, ['https://images.ygoprodeck.com/images/cards/2511.jpg'])
})

test('foto de Yu-Gi-Oh!: carta sem foto na fonte (404 ou o verso no lugar) não vira foto e não é pedida de novo', async () => {
  const { seen } = source((code) => (code === '1' ? new Response('', { status: 404 }) : jpg(new Uint8Array(328_690))))
  const { call } = makeEnv()
  for (const code of [1, 2, 1, 2]) assert.equal((await call('GET', url(code))).status, 404)
  assert.equal(seen.length, 2)
})

test('foto de Yu-Gi-Oh!: tela cheia de cartas: um pedido por foto, com intervalo entre eles', async () => {
  const { seen } = source(() => jpg())
  const { call } = makeEnv()
  const t0 = Date.now()
  const all = await Promise.all(Array.from({ length: 20 }, (_, i) => call('GET', url(i + 1))))
  assert.ok(all.every((r) => r.status === 200))
  assert.equal(seen.length, 20)
  assert.ok(Date.now() - t0 >= 15)
})

test('foto de Yu-Gi-Oh!: quem ia baixar sumiu: a vez passa para o próximo', async () => {
  source(() => jpg())
  const { call, env } = makeEnv()
  const store = env.PHOTOS.get('yugioh')
  assert.equal((await store.fetch(new Request('https://photos/5'))).status, 202)
  assert.equal((await call('GET', url(5))).status, 200)
})

test('foto de Yu-Gi-Oh!: a fonte recusa por um tempo e depois volta: todas as fotos chegam', async () => {
  let no = 3
  source(() => (no-- > 0 ? new Response('', { status: 429 }) : jpg()))
  const { call } = makeEnv()
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => call('GET', url(i + 1))))
  assert.deepEqual([...new Set(all.map((r) => r.status))], [200])
})

test('foto de Yu-Gi-Oh!: fonte fora do ar: para de insistir e responde sem foto', async () => {
  const { seen } = source(() => new Response('', { status: 500 }))
  const { call } = makeEnv()
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => call('GET', url(i + 1))))
  assert.ok(all.every((r) => r.status === 502 || r.status === 503))
  assert.ok(seen.length <= 30, `${seen.length} pedidos`)
})

test('foto de Yu-Gi-Oh!: endereço inválido e fotos desligadas não chegam à fonte', async () => {
  const { seen } = source(() => jpg())
  const { call } = makeEnv()
  for (const bad of ['k19092', '..%2Fback', '1234567890']) assert.notEqual((await call('GET', url(bad))).status, 200)
  OFFICIAL_ART.yugioh = false
  assert.equal((await call('GET', url(2511))).status, 410)
  assert.equal(seen.length, 0)
})
