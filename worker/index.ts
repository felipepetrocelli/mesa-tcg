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
type DONamespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } }
type Env = { DB: KV; ASSETS: { fetch(req: Request): Promise<Response> }; MATCH: DONamespace }
type User = { name: string; salt: string; hash: string; created: number }

const SESSION_TTL = 60 * 60 * 24 * 60 // 60 dias
const MAX_DECKS_BYTES = 400_000

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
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

const DECK_SITES = [
  'limitlesstcg.com',
  'egmanevents.com',
  'onepiecetopdecks.com',
  'gumgum.gg',
  'onepiece.gg',
  'dotgg.gg',
  'tcgstacked.com',
  'oplaytcg.com',
  'optcgsim.com',
  'onepiecetcgdb.com',
  'tcgplayer.com',
]

/** Tira as tags do HTML, mantendo uma linha por bloco. */
function htmlToText(html: string) {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/div|\/li|\/tr|\/p|\/h\d|\/a)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
}

async function deckUrl(u: string): Promise<Response> {
  let url: URL
  try {
    url = new URL(u)
  } catch {
    return fail('Link inválido.')
  }
  const host = url.hostname.toLowerCase()
  if (url.protocol !== 'https:' || !DECK_SITES.some((d) => host === d || host.endsWith('.' + d)))
    return fail(`Ainda não leio links de ${host}. Use o botão de copiar/exportar lista do site e cole o texto aqui.`)
  let html: string
  try {
    const r = await fetch(url.toString(), { headers: { 'user-agent': 'Mozilla/5.0 (PlaymatLive deck import)', accept: 'text/html,*/*' }, redirect: 'follow' })
    if (!r.ok) return fail(`O site respondeu ${r.status}.`, 502)
    html = (await r.text()).slice(0, 3_000_000)
  } catch {
    return fail('Não consegui abrir esse link.', 502)
  }
  const ID = '[A-Z]{1,4}\\d{0,2}-\\d{3}'
  // Lista no formato do simulador já embutida na página ("4xOP01-016").
  const sim = [...html.matchAll(new RegExp('(?<![\\w-])(\\d{1,2})x(' + ID + ')(?![\\w-])', 'g'))]
  const simTotal = sim.reduce((a, m) => a + Number(m[1]), 0)
  if (simTotal >= 40 && simTotal <= 60) return json({ text: sim.map((m) => `${m[1]}x${m[2]}`).join('\n'), how: 'sim' })
  const text = htmlToText(html)
  // Linhas com quantidade e código; se o nome e a quantidade vierem em linhas separadas, junta.
  const lines = text.split('\n')
  const out: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (new RegExp(ID).test(l) && /^\d{1,2}\b/.test(l)) out.push(l)
    else if (/^\d{1,2}$/.test(l) && i + 1 < lines.length) {
      const near = lines.slice(i + 1, i + 4).join(' ')
      if (new RegExp(ID).test(near)) out.push(`${l} ${near}`)
    }
  }
  if (out.length < 3) return fail('Não achei a lista de cartas nessa página. Use o botão de copiar/exportar lista do site e cole o texto aqui.', 422)
  return json({ text: out.join('\n'), how: 'lines' })
}

async function api(req: Request, env: Env, path: string): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })

  // Fila para achar oponente: um único Durable Object guarda quem está esperando.
  if (path === '/api/queue') {
    const stub = env.MATCH.get(env.MATCH.idFromName('fila'))
    return stub.fetch(req)
  }

  // Importar deck de um link de outro site: busca a página aqui (o navegador não pode, por CORS)
  // e devolve só o texto da lista de cartas.
  if (path === '/api/deckurl' && req.method === 'GET') return deckUrl(new URL(req.url).searchParams.get('u') ?? '')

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

type Waiting = { id: string; name: string; mode: string; code: string; ts: number; matched?: { name: string } }
/** Fila de partidas rápidas (em memória; quem não renova em 20 s sai da fila). */
export class Matchmaker {
  list = new Map<string, Waiting>()
  async fetch(req: Request): Promise<Response> {
    const now = Date.now()
    for (const [k, w] of this.list) if (now - w.ts > 20_000) this.list.delete(k)
    const url = new URL(req.url)
    if (req.method === 'DELETE') {
      this.list.delete(url.searchParams.get('id') ?? '')
      return json({ ok: true })
    }
    if (req.method === 'GET') return json({ waiting: [...this.list.values()].filter((w) => !w.matched).length })
    const b = (await req.json().catch(() => ({}))) as Partial<Waiting>
    const id = String(b.id ?? '').slice(0, 40)
    const name = String(b.name ?? 'Jogador').slice(0, 24)
    const mode = b.mode === 'fisico' ? 'fisico' : 'virtual'
    const code = String(b.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
    if (!id || code.length < 4) return fail('Pedido inválido.')
    const me = this.list.get(id)
    // Alguém me escolheu: eu crio a sala com o meu código.
    if (me?.matched) {
      this.list.delete(id)
      return json({ status: 'matched', role: 'host', code: me.code, opp: me.matched.name })
    }
    // Tem alguém esperando no mesmo modo: entro na sala dele.
    const other = [...this.list.values()].find((w) => w.id !== id && !w.matched && w.mode === mode)
    if (other) {
      other.matched = { name }
      other.ts = now
      this.list.delete(id)
      return json({ status: 'matched', role: 'guest', code: other.code, opp: other.name })
    }
    this.list.set(id, { id, name, mode, code: me?.code ?? code, ts: now })
    return json({ status: 'waiting', waiting: [...this.list.values()].filter((w) => !w.matched).length })
  }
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
