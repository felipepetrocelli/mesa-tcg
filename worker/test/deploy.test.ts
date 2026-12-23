/** Aviso de versão que não entrou no ar: só com token assinado pelo GitHub para o main deste repositório. */
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { makeEnv } from './fakes.ts'

const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
const b64u = (x: string | ArrayBuffer) => Buffer.from(x as string).toString('base64url')
const good = () => ({ iss: 'https://token.actions.githubusercontent.com', aud: 'playmat-live', repository: 'felipepetrocelli/mesa-tcg', ref: 'refs/heads/main', exp: Date.now() / 1000 + 300 })

test('aviso de publicação: confere a assinatura do GitHub e chega aos admins', async (t) => {
  const make = () => crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>
  const [github, other] = await Promise.all([make(), make()])
  const jwk = await crypto.subtle.exportKey('jwk', github.publicKey)
  const pushed: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url.endsWith('/.well-known/jwks')) return Response.json({ keys: [{ ...jwk, kid: 'k1' }] })
    pushed.push(url)
    return new Response(null, { status: 201 })
  })
  const sign = async (claims: object, key = github.privateKey, head: object = { alg: 'RS256', kid: 'k1' }) => {
    const data = `${b64u(JSON.stringify(head))}.${b64u(JSON.stringify(claims))}`
    return `${data}.${b64u(await crypto.subtle.sign(RSA, key, Buffer.from(data)))}`
  }
  const { call, DB } = makeEnv()
  DB.data.set('push:user:admin1', JSON.stringify(['https://fcm.googleapis.com/adm']))
  DB.data.set('push:user:ana', JSON.stringify(['https://fcm.googleapis.com/ana']))
  const send = (token: string) => call('POST', '/api/deploy/alert', { title: 'Chat no grupo (#60)', failed: true }, { authorization: `Bearer ${token}` })

  const bad = [
    '', 'a.b.c',
    await sign(good(), other.privateKey),
    await sign(good(), github.privateKey, { alg: 'none', kid: 'k1' }),
    await sign(good(), github.privateKey, { alg: 'RS256', kid: 'outra' }),
    await sign({ ...good(), repository: 'outro/repo' }),
    await sign({ ...good(), ref: 'refs/pull/9/merge' }),
    await sign({ ...good(), aud: 'outro' }),
    await sign({ ...good(), exp: Date.now() / 1000 - 5 }),
  ]
  for (const [i, token] of bad.entries()) assert.equal((await send(token)).status, 403, `token ruim ${i}`)
  assert.deepEqual(pushed, [])

  assert.deepEqual(await send(await sign(good())), { status: 200, data: { sent: 1 } })
  assert.deepEqual(pushed, ['https://fcm.googleapis.com/adm'])
  const box = [...DB.data].find(([k]) => k.startsWith('pin:'))![1]
  assert.match(box, /Chat no grupo \(#60\)\. A Cloudflare deu erro/)
})

test('vigia da publicação: entrou no ar, deu erro ou demorou', async (t) => {
  let commit = 'velho'
  let checks: object[] = []
  let alerts: { title: string; failed: boolean }[] = []
  const srv = createServer((req, res) => {
    let b = ''
    req.on('data', (d) => (b += d)).on('end', () => {
      if (req.url!.startsWith('/api/deploy/alert')) alerts.push(JSON.parse(b))
      const out = req.url!.startsWith('/version.json') ? { commit } : req.url!.includes('/check-runs') ? { check_runs: checks } : { value: 'tok', sent: 1 }
      res.end(JSON.stringify(out))
    })
  })
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
  t.after(() => srv.close())
  const at = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`
  const run = (limit: number) =>
    new Promise<number>((r) => {
      const env = { ...process.env, SHA: 'novo', TITLE: 'Chat\n\ndetalhe', REPO: 'a/b', SITE: at, API: at, EVERY_MS: '20', LIMIT_MS: String(limit), GRACE_MS: '300', ACTIONS_ID_TOKEN_REQUEST_URL: `${at}/id?x=1` }
      execFile(process.execPath, ['scripts/watch-deploy.mjs'], { env }, (e) => r(e ? Number(e.code) : 0))
    })
  const cf = (id: number, status: string, conclusion: string | null) => ({ id, status, conclusion, app: { slug: 'cloudflare-workers-and-pages' } })

  // Os testes do GitHub falharem não é a Cloudflare falhar.
  checks = [{ id: 9, status: 'completed', conclusion: 'failure', app: { slug: 'github-actions' } }]
  assert.equal(await run(100), 1)
  assert.deepEqual(alerts, [{ title: 'Chat', failed: false }])

  alerts = []
  checks = [cf(1, 'completed', 'failure')]
  assert.equal(await run(60_000), 1)
  assert.deepEqual(alerts, [{ title: 'Chat', failed: true }])

  // Falhou só a prévia de um branch no mesmo commit: a publicação entra logo depois.
  alerts = []
  setTimeout(() => (commit = 'novo'), 100)
  assert.equal(await run(60_000), 0)
  assert.deepEqual(alerts, [])
  commit = 'velho'

  // Falhou, mas tentaram de novo: vale a tentativa mais nova.
  alerts = []
  checks = [cf(1, 'completed', 'failure'), cf(2, 'in_progress', null)]
  setTimeout(() => (commit = 'novo'), 400)
  assert.equal(await run(60_000), 0)
  assert.deepEqual(alerts, [])
})
