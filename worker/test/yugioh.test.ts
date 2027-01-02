import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { OFFICIAL_ART } from '../../shared/games.ts'
import { makeEnv } from './fakes.ts'

const real = globalThis.fetch
afterEach(() => {
  globalThis.fetch = real
  OFFICIAL_ART.yugioh = true
})
/** Imita a fonte das fotos e guarda os pedidos feitos. */
function source(answer: (code: string) => Response) {
  const seen: string[] = []
  let now = 0
  const most = { n: 0 }
  globalThis.fetch = (async (u: string | URL | Request) => {
    seen.push(String(u))
    most.n = Math.max(most.n, ++now)
    await new Promise((ok) => setTimeout(ok, 2))
    now--
    return answer(/(\d+)\.jpg$/.exec(String(u))![1])
  }) as typeof fetch
  return { seen, most }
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

test('foto de Yu-Gi-Oh!: poucos pedidos por vez, e pausa quando a fonte falha', async () => {
  const ok = source(() => jpg())
  const many = makeEnv()
  const all = await Promise.all(Array.from({ length: 20 }, (_, i) => many.call('GET', url(i + 1))))
  assert.ok(all.every((r) => r.status === 200))
  assert.equal(ok.most.n, 4)
  const bad = source(() => new Response('', { status: 429 }))
  const { call } = makeEnv()
  for (const code of [1, 2, 3]) assert.equal((await call('GET', url(code))).status, 502)
  assert.equal(bad.seen.length, 1)
})

test('foto de Yu-Gi-Oh!: endereço inválido e fotos desligadas não chegam à fonte', async () => {
  const { seen } = source(() => jpg())
  const { call } = makeEnv()
  for (const bad of ['k19092', '..%2Fback', '1234567890']) assert.notEqual((await call('GET', url(bad))).status, 200)
  OFFICIAL_ART.yugioh = false
  assert.equal((await call('GET', url(2511))).status, 410)
  assert.equal(seen.length, 0)
})
