/**
 * API de contas da Mesa TCG (Cloudflare Worker + KV).
 * Contas com usuário e senha; os decks de cada conta ficam salvos no KV.
 * O resto do site (pasta dist) é servido como arquivos estáticos.
 */
type KV = {
  get(key: string): Promise<string | null>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}
type Env = { DB: KV; ASSETS: { fetch(req: Request): Promise<Response> } }
type User = { name: string; salt: string; hash: string; created: number }

const SESSION_TTL = 60 * 60 * 24 * 60 // 60 dias
const MAX_DECKS_BYTES = 400_000

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...cors } })
const fail = (msg: string, status = 400) => json({ error: msg }, status)

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))
const randomB64 = (n: number) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g, (c) => (c === '+' ? '-' : c === '/' ? '_' : ''))

async function hashPass(pass: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256)
  return b64(bits)
}
function sameStr(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
const normUser = (u: unknown) => (typeof u === 'string' ? u.trim().toLowerCase() : '')

async function newSession(env: Env, user: string) {
  const token = randomB64(32)
  await env.DB.put(`session:${token}`, user, { expirationTtl: SESSION_TTL })
  return token
}
async function sessionUser(env: Env, req: Request) {
  const m = (req.headers.get('authorization') ?? '').match(/^Bearer (.+)$/)
  if (!m) return null
  return env.DB.get(`session:${m[1]}`)
}

async function api(req: Request, env: Env, path: string): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })

  if ((path === '/api/register' || path === '/api/login') && req.method === 'POST') {
    const body = (await req.json().catch(() => ({}))) as { user?: string; pass?: string }
    const user = normUser(body.user)
    const pass = typeof body.pass === 'string' ? body.pass : ''
    if (!/^[a-z0-9._-]{3,24}$/.test(user)) return fail('Usuário deve ter de 3 a 24 letras, números, ponto, traço ou sublinhado.')
    if (pass.length < 6 || pass.length > 200) return fail('A senha deve ter pelo menos 6 caracteres.')

    if (path === '/api/register') {
      if (await env.DB.get(`user:${user}`)) return fail('Esse usuário já existe. Escolha outro ou entre.', 409)
      const salt = randomB64(16)
      const u: User = { name: user, salt, hash: await hashPass(pass, salt), created: Date.now() }
      await env.DB.put(`user:${user}`, JSON.stringify(u))
      return json({ user, token: await newSession(env, user) })
    }

    // Login, com trava depois de muitas tentativas erradas.
    const lockKey = `fails:${user}`
    const fails = Number((await env.DB.get(lockKey)) ?? 0)
    if (fails >= 10) return fail('Muitas tentativas. Espere 15 minutos e tente de novo.', 429)
    const raw = await env.DB.get(`user:${user}`)
    const u = raw ? (JSON.parse(raw) as User) : null
    if (!u || !sameStr(await hashPass(pass, u.salt), u.hash)) {
      await env.DB.put(lockKey, String(fails + 1), { expirationTtl: 15 * 60 })
      return fail('Usuário ou senha incorretos.', 401)
    }
    if (fails) await env.DB.delete(lockKey)
    return json({ user, token: await newSession(env, user) })
  }

  const user = await sessionUser(env, req)
  if (!user) return fail('Sessão expirada. Entre de novo.', 401)

  if (path === '/api/logout' && req.method === 'POST') {
    const token = (req.headers.get('authorization') ?? '').slice(7)
    await env.DB.delete(`session:${token}`)
    return json({ ok: true })
  }
  if (path === '/api/me') return json({ user })
  if (path === '/api/decks' && req.method === 'GET') {
    const raw = await env.DB.get(`decks:${user}`)
    return json({ decks: raw ? JSON.parse(raw) : [] })
  }
  if (path === '/api/decks' && req.method === 'PUT') {
    const text = await req.text()
    if (text.length > MAX_DECKS_BYTES) return fail('Decks demais para salvar.', 413)
    let body: { decks?: unknown }
    try {
      body = JSON.parse(text)
    } catch {
      return fail('Formato inválido.')
    }
    if (!Array.isArray(body.decks)) return fail('Formato inválido.')
    await env.DB.put(`decks:${user}`, JSON.stringify(body.decks))
    return json({ ok: true })
  }
  return fail('Não encontrado.', 404)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req, env, url.pathname)
      } catch (e) {
        return fail(`Erro no servidor: ${(e as Error).message}`, 500)
      }
    }
    return env.ASSETS.fetch(req)
  },
}
