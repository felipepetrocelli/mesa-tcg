import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

// Service worker (public/sw.js): o que fica guardado no aparelho.
function sw(answer: (url: string) => Response) {
  const stores = new Map<string, Map<string, Response>>()
  const on: Record<string, (e: object) => void> = {}
  const open = async (n: string) => {
    const m = stores.get(n) ?? stores.set(n, new Map()).get(n)!
    return { match: async (k: string) => m.get(k)?.clone(), put: async (k: string, r: Response) => void m.set(k, r), keys: async () => [...m.keys()], delete: async (k: string) => m.delete(k) }
  }
  let calls = 0
  runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    self: { addEventListener: (t: string, f: (e: object) => void) => (on[t] = f), location: { origin: 'https://site' } },
    location: { origin: 'https://site' },
    caches: { open, delete: async () => true },
    fetch: async (r: string | { url: string }) => (calls++, answer(typeof r === 'string' ? r : r.url)),
    URL, setTimeout,
  })
  return {
    calls: () => calls,
    async get(url: string, destination = '') {
      const wait: Promise<unknown>[] = []
      let res: Promise<Response> | undefined
      on.fetch({ request: { url, method: 'GET', destination }, respondWith: (p: Promise<Response>) => (res = p), waitUntil: (p: Promise<unknown>) => wait.push(p) })
      const out = await res
      await Promise.all(wait)
      return out
    },
  }
}
const html = () => new Response('<html>', { headers: { 'content-type': 'text/html' } })

test('fotos das cartas de qualquer jogo ficam no aparelho', async () => {
  for (const game of ['onepiece', 'pokemon']) {
    const s = sw(() => new Response('foto', { headers: { 'content-type': 'image/webp' } }))
    const url = `https://static.dotgg.gg/${game}/card/x-1.webp`
    await s.get(url, 'image')
    assert.equal(await (await s.get(url, 'image'))!.text(), 'foto')
    assert.equal(s.calls(), 1)
  }
})

test('dados dos outros jogos: guarda o arquivo, nunca a página inicial no lugar dele', async () => {
  let ok = false
  const s = sw(() => (ok ? new Response('{}', { headers: { 'content-type': 'application/json' } }) : html()))
  const url = 'https://site/pokemon/index.json'
  assert.equal(await (await s.get(url))!.text(), '<html>')
  ok = true
  assert.equal(await (await s.get(url))!.text(), '{}')
  ok = false
  // Da cópia; a resposta errada que chegou por trás não substitui o arquivo.
  for (let i = 0; i < 2; i++) assert.equal(await (await s.get(url))!.text(), '{}')
})
