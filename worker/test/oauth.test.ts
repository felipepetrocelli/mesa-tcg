import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeEnv } from './fakes.ts'

const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')

test('login com Google desligado sem as credenciais', async () => {
  const { call } = makeEnv()
  assert.deepEqual((await call('GET', '/api/oauth/providers')).data, { google: false })
  const r = await call('GET', '/api/oauth/google/start')
  assert.equal(r.status, 302)
})

test('login com Google: cria conta, depois reaproveita a mesma', async (t) => {
  const { call, env, DB } = makeEnv()
  Object.assign(env, { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec' })
  assert.deepEqual((await call('GET', '/api/oauth/providers')).data, { google: true })
  // Já existe "ana": a conta nova do Google não pode tomar o nome.
  await call('POST', '/api/register', { user: 'ana', pass: 'segredo1' })

  const realFetch = globalThis.fetch
  t.after(() => (globalThis.fetch = realFetch))
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token')
    const form = new URLSearchParams(String(init.body))
    assert.equal(form.get('client_secret'), 'sec')
    assert.equal(form.get('redirect_uri'), 'https://app.test/api/oauth/google/callback')
    const idt = `${enc({ alg: 'RS256' })}.${enc({ aud: 'cid', sub: 'g-123', email: 'Ana@gmail.com', email_verified: true, name: 'Ana' })}.sig`
    return new Response(JSON.stringify({ id_token: idt }), { status: 200 })
  }) as typeof fetch

  const login = async () => {
    const { default: worker } = await import('../index.ts')
    const start = await worker.fetch(new Request('https://app.test/api/oauth/google/start?back=/deck'), env as never)
    const loc = new URL(start.headers.get('location')!)
    assert.equal(loc.host, 'accounts.google.com')
    const state = loc.searchParams.get('state')!
    const cb = await worker.fetch(new Request(`https://app.test/api/oauth/google/callback?code=abc&state=${state}`), env as never)
    const to = cb.headers.get('location')!
    assert.match(to, /^\/deck#login=/)
    const h = new URLSearchParams(to.split('#')[1])
    return { token: h.get('login')!, user: h.get('user')! }
  }
  const a = await login()
  assert.match(a.user, /^ana\d+$/)
  assert.deepEqual((await call('GET', '/api/me', undefined, { authorization: `Bearer ${a.token}` })).data, { user: a.user, admin: false, recovery: false, social: true })
  const b = await login()
  assert.equal(b.user, a.user)
  assert.equal(DB.data.get('social:google:g-123'), a.user)
})

test('login com Google: estado inválido e destino externo', async () => {
  const { env } = makeEnv()
  Object.assign(env, { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec' })
  const { default: worker } = await import('../index.ts')
  const cb = await worker.fetch(new Request('https://app.test/api/oauth/google/callback?code=x&state=falso'), env as never)
  assert.match(cb.headers.get('location')!, /^\/#loginerro=/)
  for (const back of ['//mal.com', '/\\mal.com', 'https://mal.com']) {
    const s = await worker.fetch(new Request(`https://app.test/api/oauth/google/start?back=${encodeURIComponent(back)}`), env as never)
    const state = new URL(s.headers.get('location')!).searchParams.get('state')!
    const cb2 = await worker.fetch(new Request(`https://app.test/api/oauth/google/callback?state=${state}`), env as never)
    assert.match(cb2.headers.get('location')!, /^\/#loginerro=/)
  }
})
