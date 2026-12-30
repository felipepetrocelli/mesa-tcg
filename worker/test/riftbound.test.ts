import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { makeEnv } from './fakes.ts'

const real = globalThis.fetch
afterEach(() => void (globalThis.fetch = real))
const card = (id: string, url: string) => ({ id, name: `Carta ${id}`, type: 'Unit', faction: 'fury', stats: { energy: 1 }, art: { fullURL: url } })
const content = { sets: [{ id: 'TST', name: 'Teste', cards: [card('tst-001', 'https://cdn.rgpub.io/1.png'), card('tst-002', 'https://outro-site.com/2.png')] }] }
/** Imita a Riot e guarda os pedidos feitos. */
function riot(status = 200) {
  const seen: { url: string; key: string | null }[] = []
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(u), key: new Headers(init?.headers).get('x-riot-token') })
    if (String(u).includes('api.riotgames.com')) return new Response(JSON.stringify(content), { status })
    return new Response('foto', { headers: { 'content-type': 'image/png' } })
  }) as typeof fetch
  return seen
}

test('riftbound: sem a chave da Riot não sai carta nem foto', async () => {
  const seen = riot()
  const { call } = makeEnv()
  assert.equal((await call('GET', '/api/riftbound/cards')).status, 503)
  assert.equal((await call('GET', '/api/riftbound/img/rift:tst-001')).status, 503)
  assert.equal(seen.length, 0)
})

test('riftbound: com a chave, busca uma vez por dia e só repassa foto da Riot', async () => {
  const seen = riot()
  const { call, DB } = makeEnv({ RIOT_API_KEY: 'chave' })
  const r = await call('GET', '/api/riftbound/cards')
  assert.equal(r.status, 200)
  assert.deepEqual(r.data.cards.map((c: { id: string }) => c.id), ['rift:tst-001', 'rift:tst-002'])
  assert.ok(!JSON.stringify(r.data).includes('chave') && !JSON.stringify(r.data).includes('https:'))
  assert.equal(seen[0].key, 'chave')
  await call('GET', '/api/riftbound/cards')
  assert.equal(seen.length, 1)
  assert.equal((await call('GET', '/api/riftbound/img/rift%3Atst-001')).status, 200)
  // A chave nunca vai junto com o pedido da foto.
  assert.deepEqual(seen[1], { url: 'https://cdn.rgpub.io/1.png', key: null })
  for (const bad of ['rift%3Atst-002', 'rift%3Atst-999', '__proto__', '%E0%A4%A']) assert.equal((await call('GET', `/api/riftbound/img/${bad}`)).status, 404)
  assert.equal(seen.length, 2)
  // Riot fora do ar: vale o último catálogo.
  DB.data.set('riftbound:cards', JSON.stringify({ ...JSON.parse(DB.data.get('riftbound:cards')!), at: 0 }))
  riot(500)
  assert.equal((await call('GET', '/api/riftbound/cards')).data.cards.length, 2)
})

test('riftbound: Riot fora do ar e nada guardado', async () => {
  riot(403)
  assert.equal((await makeEnv({ RIOT_API_KEY: 'chave' }).call('GET', '/api/riftbound/cards')).status, 502)
})
