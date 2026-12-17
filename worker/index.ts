import { dropSub, okEndpoint, publicKey, saveSub, sendPush, takeInbox } from './push'

/**
 * API de contas da Mesa TCG (Cloudflare Worker + KV).
 * Contas com usuário e senha; os decks de cada conta ficam salvos no KV.
 * O resto do site (pasta dist) é servido como arquivos estáticos.
 */
type KV = {
  get(key: string): Promise<string | null>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
  list(opts: { prefix: string; limit?: number; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>
}
type DONamespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } }
type Env = { ADMINS?: string; DB: KV; ASSETS: { fetch(req: Request): Promise<Response> }; MATCH: DONamespace; TOURNEY: DONamespace; STATS: DONamespace }
type DOState = { storage: { get<T>(k: string): Promise<T | undefined>; put(k: string, v: unknown): Promise<void>; delete(k: string): Promise<boolean>; list<T>(o: { prefix: string }): Promise<Map<string, T>> } }
type MatchRow = { at: number; won: boolean; quick: boolean; opp: string; leader: string; oppLeader: string; deck: string; turns: number }
type Profile = { user: string; points: number; wins: number; losses: number; rankedWins: number; rankedLosses: number; recent: MatchRow[]; season?: string; sPoints?: number; sWins?: number; sLosses?: number; leaders?: Record<string, { w: number; l: number }> }
type Champ = { season: string; top: RankRow[] }
/** Temporada do ranking: o mês em Brasília (ex.: 2026-12). */
const seasonOf = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 7)
type RankRow = { user: string; points: number; wins: number; losses: number }
type User = { name: string; salt: string; hash: string; created: number }

/** Contas que leem os bugs e sugestões (variável ADMINS no wrangler.jsonc, separadas por vírgula). */
const isAdmin = (env: Env, user: string) => (env.ADMINS ?? 'felipeavp').split(',').map((x) => x.trim().toLowerCase()).includes(user)

const SESSION_TTL = 60 * 60 * 24 * 60 // 60 dias
const MAX_DECKS_BYTES = 400_000

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization, x-cid',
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

import { extractDeckText } from './deckText'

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
  const text = extractDeckText(html)
  if (!text) return fail('Não achei a lista de cartas nessa página. Use o botão de copiar/exportar lista do site e cole o texto aqui.', 422)
  return json({ text })
}

async function api(req: Request, env: Env, path: string): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  const origin = new URL(req.url).origin

  // Uso do app (sem dados pessoais): visitas, partidas por tipo, líderes, quem está online agora.
  // Com login, marca também a conta como online (para a lista de amigos).
  if (path === '/api/stats/hit' && req.method === 'POST') {
    const u = await sessionUser(env, req)
    return env.STATS.get(env.STATS.idFromName('uso')).fetch(new Request('https://s/hit', { method: 'POST', body: await req.text(), headers: u ? { 'x-user': u } : {} }))
  }

  // Avisos com o app fechado (Web Push).
  if (path === '/api/push/key' && req.method === 'GET') return json({ key: await publicKey(env.DB) })
  if ((path === '/api/push/sub' || path === '/api/push/unsub') && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { endpoint?: string; cid?: string }
    if (!okEndpoint(b.endpoint)) return fail('Aparelho inválido.')
    const cid = String(b.cid ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 20)
    const u = await sessionUser(env, req)
    const keysFor = [cid ? `cid:${cid}` : '', u ? `user:${u}` : ''].filter(Boolean)
    for (const k of keysFor) await (path === '/api/push/sub' ? saveSub(env.DB, k, b.endpoint) : dropSub(env.DB, k, b.endpoint))
    return json({ ok: true })
  }
  if (path === '/api/push/inbox' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { endpoint?: string }
    if (!okEndpoint(b.endpoint)) return json({ msgs: [] })
    return json({ msgs: await takeInbox(env.DB, b.endpoint) })
  }

  // Fila para achar oponente: um único Durable Object guarda quem está esperando.
  if (path === '/api/queue') {
    const stub = env.MATCH.get(env.MATCH.idFromName('fila'))
    return stub.fetch(req)
  }

  // Torneio entre amigos: cada torneio é um Durable Object (mudanças com controle de versão).
  if (path === '/api/tourney' && req.method === 'POST') {
    const body = await req.text()
    if (body.length > MAX_TOURNEY) return fail('Torneio grande demais.')
    for (let i = 0; i < 5; i++) {
      const code = tourneyCode()
      const stub = env.TOURNEY.get(env.TOURNEY.idFromName(code))
      const r = await stub.fetch(new Request(`https://t/${code}?create=1`, { method: 'PUT', body: JSON.stringify({ v: 0, data: JSON.parse(body) }) }))
      if (r.status !== 409) return r.ok ? json({ code }) : r
    }
    return fail('Não consegui criar o torneio. Tente de novo.', 500)
  }
  const tm = path.match(/^\/api\/tourney\/([A-Z0-9]{5})$/)
  if (tm) {
    const stub = env.TOURNEY.get(env.TOURNEY.idFromName(tm[1]))
    if (req.method !== 'PUT') return stub.fetch(new Request(`https://t/${tm[1]}`, { method: req.method }))
    // Rodada nova: aviso para os outros jogadores (mesmo com o app fechado).
    type TD = { name?: string; rounds?: unknown[]; status?: string; pids?: string[] }
    const before = (await (await stub.fetch(new Request(`https://t/${tm[1]}`))).json().catch(() => null)) as { data?: TD } | null
    const r = await stub.fetch(new Request(`https://t/${tm[1]}`, { method: 'PUT', body: await req.text() }))
    if (r.ok) {
      const after = (await r.clone().json().catch(() => null)) as { data?: TD } | null
      const a = after?.data, b = before?.data
      const nr = a?.rounds?.length ?? 0
      const me = (req.headers.get('x-cid') ?? '').replace(/[^a-z0-9]/gi, '')
      const to = (a?.pids ?? []).filter((p) => typeof p === 'string' && !p.startsWith('bot:') && p !== me).map((p) => `cid:${p.replace(/[^a-z0-9]/gi, '')}`)
      const url = `/?torneio=${tm[1]}`
      if (a && b && to.length) {
        if (nr > (b.rounds?.length ?? 0)) await sendPush(env.DB, to, { title: `Rodada ${nr} começou`, body: `Torneio "${a.name ?? ''}": sua mesa está pronta.`, url, tag: `t${tm[1]}` }, origin)
      }
    }
    return r
  }

  // Importar deck de um link de outro site: busca a página aqui (o navegador não pode, por CORS)
  // e devolve só o texto da lista de cartas.
  if (path === '/api/deckurl' && req.method === 'GET') return deckUrl(new URL(req.url).searchParams.get('u') ?? '')

  // Bugs e sugestões dos jogadores (qualquer um manda; só os admins leem).
  // Replay compartilhado por link (fica 180 dias).
  if (path === '/api/replay' && req.method === 'POST') {
    const raw = await req.text()
    if (raw.length > 900_000) return fail('Partida grande demais para compartilhar.')
    let m: { frames?: unknown[]; log?: unknown[] }
    try {
      m = JSON.parse(raw).match
    } catch {
      return fail('Dados inválidos.')
    }
    if (!m || !Array.isArray(m.frames) || !Array.isArray(m.log)) return fail('Dados inválidos.')
    const ip = req.headers.get('cf-connecting-ip') ?? 'x'
    const rk = `rprate:${ip}`
    const n = Number((await env.DB.get(rk)) ?? 0)
    if (n >= 30) return fail('Muitos compartilhamentos seguidos. Tente mais tarde.', 429)
    await env.DB.put(rk, String(n + 1), { expirationTtl: 3600 })
    const id = randomB64(6)
    await env.DB.put(`replay:${id}`, JSON.stringify(m), { expirationTtl: 60 * 60 * 24 * 180 })
    return json({ id })
  }
  if (path.startsWith('/api/replay/') && req.method === 'GET') {
    const raw = await env.DB.get(`replay:${path.slice(12).replace(/[^A-Za-z0-9_-]/g, '')}`)
    if (!raw) return fail('Replay não encontrado (pode ter expirado).', 404)
    return new Response(`{"match":${raw}}`, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400', ...cors } })
  }
  // Correções do reconhecimento compartilhadas: quem corrige uma carta na câmera ensina o app de todos.
  if (path === '/api/learned' && req.method === 'GET') {
    const raw = (await env.DB.get('learned:shared')) ?? '[]'
    return new Response(`{"entries":${raw}}`, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=900', ...cors } })
  }
  if (path === '/api/learned' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { id?: string; feat?: number[] }
    const id = String(b.id ?? '')
    const feat = Array.isArray(b.feat) ? b.feat : []
    if (!/^[A-Z0-9]{1,6}-\d{3}[A-Za-z0-9_]{0,6}$/.test(id) || feat.length < 100 || feat.length > 600 || !feat.every((x) => Number.isInteger(x) && x >= -128 && x <= 127)) return fail('Dados inválidos.')
    const ip = req.headers.get('cf-connecting-ip') ?? 'x'
    const rk = `lrnrate:${ip}`
    const n = Number((await env.DB.get(rk)) ?? 0)
    if (n >= 60) return fail('Muitas correções seguidas. Tente de novo mais tarde.', 429)
    await env.DB.put(rk, String(n + 1), { expirationTtl: 3600 })
    type Row = { id: string; f: string; at: number }
    const list = JSON.parse((await env.DB.get('learned:shared')) ?? '[]') as Row[]
    const f = btoa(String.fromCharCode(...feat.map((x) => x & 255)))
    // Até 4 exemplos por carta e 1000 no total (os mais novos ficam).
    const same = list.filter((r) => r.id === id)
    const drop = new Set(same.slice(3).map((r) => r.f))
    const next = [{ id, f, at: Date.now() }, ...list.filter((r) => !drop.has(r.f) && r.f !== f)].slice(0, 1000)
    await env.DB.put('learned:shared', JSON.stringify(next))
    return json({ ok: true })
  }
  if (path === '/api/feedback' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { kind?: string; text?: string; contact?: string; info?: string }
    const text = String(b.text ?? '').trim().slice(0, 3000)
    if (text.length < 5) return fail('Escreva um pouco mais (pelo menos 5 letras).')
    const ip = req.headers.get('cf-connecting-ip') ?? 'x'
    const rk = `fbrate:${ip}`
    const n = Number((await env.DB.get(rk)) ?? 0)
    if (n >= 15) return fail('Muitas mensagens seguidas. Tente de novo daqui a uma hora.', 429)
    await env.DB.put(rk, String(n + 1), { expirationTtl: 3600 })
    const at = Date.now()
    const id = `fb:${String(9e15 - at).padStart(16, '0')}:${randomB64(4)}`
    const row = {
      id,
      at,
      kind: b.kind === 'bug' ? 'bug' : 'ideia',
      text,
      contact: String(b.contact ?? '').slice(0, 120),
      info: String(b.info ?? '').slice(0, 600),
      user: (await sessionUser(env, req)) ?? null,
      done: false,
    }
    await env.DB.put(id, JSON.stringify(row))
    return json({ ok: true })
  }

  // Ranking da partida rápida e perfis (leitura pública).
  if (path === '/api/ranking' && req.method === 'GET') {
    const now = Date.now()
    const cur = seasonOf(now)
    const want = new URL(req.url).searchParams.get('season') ?? cur
    // Campeões: o top 3 de cada temporada que já acabou fica guardado.
    const champs: Champ[] = JSON.parse((await env.DB.get('champions')) ?? '[]')
    const prev = seasonOf(new Date(`${cur}-01T12:00:00Z`).getTime() - 5 * 86400_000)
    if (!champs.some((c) => c.season === prev)) {
      const pl: RankRow[] = JSON.parse((await env.DB.get(`ranking:${prev}`)) ?? '[]')
      if (pl.length) {
        champs.unshift({ season: prev, top: pl.slice(0, 3) })
        await env.DB.put('champions', JSON.stringify(champs.slice(0, 36)))
      }
    }
    const raw = want === 'all' ? await env.DB.get('ranking') : await env.DB.get(`ranking:${want.replace(/[^0-9-]/g, '')}`)
    return json({ list: raw ? JSON.parse(raw) : [], season: want === 'all' ? 'all' : want, current: cur, champions: champs })
  }
  if (path === '/api/profile' && req.method === 'GET') {
    const u = normUser(new URL(req.url).searchParams.get('u'))
    const raw = u ? await env.DB.get(`profile:${u}`) : null
    if (!raw) return fail('Perfil não encontrado.', 404)
    return json(JSON.parse(raw))
  }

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
  if (path === '/api/me') return json({ user, admin: isAdmin(env, user) })

  // Amigos: lista da conta, quem está online e convite para jogar (chega como aviso no aparelho do amigo).
  if (path === '/api/friends') {
    const fk = `friends:${user}`
    const list = JSON.parse((await env.DB.get(fk)) ?? '[]') as string[]
    if (req.method === 'GET') {
      const r = await env.STATS.get(env.STATS.idFromName('uso')).fetch(new Request(`https://s/seen?users=${encodeURIComponent(list.join(','))}`))
      const seen = (await r.json().catch(() => ({}))) as Record<string, number>
      return json({ friends: list.map((u) => ({ user: u, seen: seen[u] ?? 0 })) })
    }
    if (req.method === 'POST') {
      const b = (await req.json().catch(() => ({}))) as { name?: string }
      const name = normUser(b.name)
      if (!name || name === user) return fail('Nome de conta inválido.')
      if (!(await env.DB.get(`user:${name}`))) return fail('Não achei essa conta. Confira o nome.', 404)
      if (list.includes(name)) return json({ ok: true })
      if (list.length >= 100) return fail('Lista de amigos cheia (100).')
      await env.DB.put(fk, JSON.stringify([...list, name]))
      await sendPush(env.DB, [`user:${name}`], { title: 'Novo amigo', body: `${user} adicionou você como amigo no Playmat Live.`, url: '/?amigos=1', tag: `amigo-${user}` }, origin)
      return json({ ok: true })
    }
    if (req.method === 'DELETE') {
      const name = normUser(new URL(req.url).searchParams.get('u'))
      await env.DB.put(fk, JSON.stringify(list.filter((x) => x !== name)))
      return json({ ok: true })
    }
  }
  if (path === '/api/friends/invite' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { to?: string; code?: string; mode?: string }
    const to = normUser(b.to)
    const code = String(b.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
    if (!to || !code) return fail('Convite inválido.')
    const mine = JSON.parse((await env.DB.get(`friends:${user}`)) ?? '[]') as string[]
    const theirs = JSON.parse((await env.DB.get(`friends:${to}`)) ?? '[]') as string[]
    if (!mine.includes(to) && !theirs.includes(user)) return fail('Só dá para convidar amigos.', 403)
    const rk = `invrate:${user}`
    const n = Number((await env.DB.get(rk)) ?? 0)
    if (n >= 30) return fail('Muitos convites seguidos. Espere um pouco.', 429)
    await env.DB.put(rk, String(n + 1), { expirationTtl: 3600 })
    const modo = b.mode === 'fisico' ? 'com cartas físicas' : b.mode === 'virtual' ? 'com deck digital' : ''
    const sent = await sendPush(env.DB, [`user:${to}`], { title: 'Convite para jogar', body: `${user} chamou você para uma partida ${modo}. Toque para entrar na sala.`, url: `/?sala=${code}`, tag: `convite-${user}` }, origin)
    return json({ sent })
  }
  if (path === '/api/stats' && req.method === 'GET') {
    if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
    return env.STATS.get(env.STATS.idFromName('uso')).fetch(new Request(new URL('/api/stats', req.url)))
  }
  // Quantas mensagens chegaram depois da última vez que o admin abriu "Recebidas" (só lista as chaves, que já trazem a hora).
  if (path === '/api/feedback/unread' && req.method === 'GET') {
    if (!isAdmin(env, user)) return json({ unread: 0 })
    const seen = Number((await env.DB.get(`fbseen:${user}`)) ?? 0)
    const list = await env.DB.list({ prefix: 'fb:', limit: 300 })
    const unread = list.keys.filter((k) => 9e15 - Number(k.name.split(':')[1]) > seen).length
    return json({ unread })
  }
  if (path === '/api/feedback' && req.method === 'GET') {
    if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
    await env.DB.put(`fbseen:${user}`, String(Date.now()))
    const list = await env.DB.list({ prefix: 'fb:', limit: 300 })
    const rows = (await Promise.all(list.keys.map((k) => env.DB.get(k.name)))).filter((x): x is string => !!x).map((x) => JSON.parse(x))
    return json({ list: rows })
  }
  if (path === '/api/feedback' && req.method === 'PUT') {
    if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
    const b = (await req.json().catch(() => ({}))) as { id?: string; done?: boolean; remove?: boolean }
    if (!b.id?.startsWith('fb:')) return fail('Mensagem inválida.')
    if (b.remove) {
      await env.DB.delete(b.id)
      return json({ ok: true })
    }
    const raw = await env.DB.get(b.id)
    if (!raw) return fail('Mensagem não encontrada.', 404)
    await env.DB.put(b.id, JSON.stringify({ ...JSON.parse(raw), done: !!b.done }))
    return json({ ok: true })
  }
  if (path === '/api/result' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as Partial<MatchRow>
    const row: MatchRow = {
      at: Date.now(),
      won: !!b.won,
      quick: !!b.quick,
      opp: String(b.opp ?? '').slice(0, 24),
      leader: String(b.leader ?? '').slice(0, 16),
      oppLeader: String(b.oppLeader ?? '').slice(0, 16),
      deck: String(b.deck ?? '').slice(0, 40),
      turns: Math.max(0, Math.min(99, Number(b.turns) || 0)),
    }
    const raw = await env.DB.get(`profile:${user}`)
    const prof: Profile = raw ? JSON.parse(raw) : { user, points: 0, wins: 0, losses: 0, rankedWins: 0, rankedLosses: 0, recent: [] }
    if (row.won) prof.wins++
    else prof.losses++
    // Vitórias e derrotas por líder (todas as partidas online).
    if (/^[A-Z0-9]{1,6}-\d{3}/.test(row.leader)) {
      prof.leaders = prof.leaders ?? {}
      const L = (prof.leaders[row.leader] = prof.leaders[row.leader] ?? { w: 0, l: 0 })
      if (row.won) L.w++
      else L.l++
    }
    const season = seasonOf(row.at)
    if (prof.season !== season) Object.assign(prof, { season, sPoints: 0, sWins: 0, sLosses: 0 })
    if (row.quick) {
      // Ranking: só a partida rápida conta. Vitória +3 pontos; derrota tira 1 (nunca abaixo de 0).
      if (row.won) prof.rankedWins++
      else prof.rankedLosses++
      prof.points = Math.max(0, prof.points + (row.won ? 3 : -1))
      if (row.won) prof.sWins = (prof.sWins ?? 0) + 1
      else prof.sLosses = (prof.sLosses ?? 0) + 1
      prof.sPoints = Math.max(0, (prof.sPoints ?? 0) + (row.won ? 3 : -1))
    }
    prof.recent = [row, ...prof.recent].slice(0, 30)
    await env.DB.put(`profile:${user}`, JSON.stringify(prof))
    if (row.quick) {
      const sortR = (l: RankRow[]) => l.sort((a, b) => b.points - a.points || b.wins - a.wins || a.losses - b.losses).slice(0, 100)
      const rr = await env.DB.get('ranking')
      const list: RankRow[] = rr ? JSON.parse(rr) : []
      const me: RankRow = { user, points: prof.points, wins: prof.rankedWins, losses: prof.rankedLosses }
      await env.DB.put('ranking', JSON.stringify(sortR([me, ...list.filter((x) => x.user !== user)])))
      // Ranking da temporada (zera todo mês).
      const sk = `ranking:${season}`
      const sl: RankRow[] = JSON.parse((await env.DB.get(sk)) ?? '[]')
      const sm: RankRow = { user, points: prof.sPoints ?? 0, wins: prof.sWins ?? 0, losses: prof.sLosses ?? 0 }
      await env.DB.put(sk, JSON.stringify(sortR([sm, ...sl.filter((x) => x.user !== user)])))
    }
    return json(prof)
  }
  // Decks entre amigos: mandar um deck (caixa de recebidos) e ver os decks públicos de um amigo.
  const areFriends = async (a: string, b: string) => {
    const la = JSON.parse((await env.DB.get(`friends:${a}`)) ?? '[]') as string[]
    if (la.includes(b)) return true
    const lb = JSON.parse((await env.DB.get(`friends:${b}`)) ?? '[]') as string[]
    return lb.includes(a)
  }
  type SharedDeck = { id: string; from: string; at: number; deck: { name: string; leader: string | null; cards: Record<string, number> } }
  const cleanDeck = (d: unknown) => {
    const x = (d ?? {}) as { name?: unknown; leader?: unknown; cards?: unknown }
    const cards: Record<string, number> = {}
    if (x.cards && typeof x.cards === 'object')
      for (const [k, v] of Object.entries(x.cards as Record<string, unknown>).slice(0, 80)) if (/^[A-Z0-9]{1,6}-\d{3}[A-Za-z0-9_]{0,6}$/.test(k) && Number.isInteger(v) && (v as number) > 0 && (v as number) <= 50) cards[k] = v as number
    const leader = typeof x.leader === 'string' && /^[A-Z0-9]{1,6}-\d{3}[A-Za-z0-9_]{0,6}$/.test(x.leader) ? x.leader : null
    return { name: String(x.name ?? 'Deck').slice(0, 60), leader, cards }
  }
  if (path === '/api/decks/share' && req.method === 'POST') {
    const b = (await req.json().catch(() => ({}))) as { to?: string; deck?: unknown }
    const to = normUser(b.to)
    if (!to || to === user) return fail('Amigo inválido.')
    if (!(await areFriends(user, to))) return fail('Só dá para mandar deck para amigos.', 403)
    const rk = `dsrate:${user}`
    const n = Number((await env.DB.get(rk)) ?? 0)
    if (n >= 30) return fail('Muitos decks enviados seguidos. Espere um pouco.', 429)
    await env.DB.put(rk, String(n + 1), { expirationTtl: 3600 })
    const deck = cleanDeck(b.deck)
    const k = `dinbox:${to}`
    const box = JSON.parse((await env.DB.get(k)) ?? '[]') as SharedDeck[]
    box.unshift({ id: randomB64(6), from: user, at: Date.now(), deck })
    await env.DB.put(k, JSON.stringify(box.slice(0, 30)), { expirationTtl: 60 * 60 * 24 * 30 })
    await sendPush(env.DB, [`user:${to}`], { title: 'Deck recebido', body: `${user} mandou o deck "${deck.name}" para você. Abra em Meus decks → Amigos.`, url: '/', tag: `deck-${user}` }, origin)
    return json({ ok: true })
  }
  if (path === '/api/decks/inbox') {
    const k = `dinbox:${user}`
    const box = JSON.parse((await env.DB.get(k)) ?? '[]') as SharedDeck[]
    if (req.method === 'DELETE') {
      const id = new URL(req.url).searchParams.get('id')
      await env.DB.put(k, JSON.stringify(box.filter((x) => x.id !== id)), { expirationTtl: 60 * 60 * 24 * 30 })
      return json({ ok: true })
    }
    return json({ decks: box })
  }
  if (path === '/api/decks/friend' && req.method === 'GET') {
    const u = normUser(new URL(req.url).searchParams.get('u'))
    if (!u || !(await areFriends(user, u))) return fail('Só dá para ver decks de amigos.', 403)
    const all = JSON.parse((await env.DB.get(`decks:${u}`)) ?? '[]') as { public?: boolean }[]
    return json({ decks: all.filter((d) => d && d.public).map(cleanDeck) })
  }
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

const MAX_TOURNEY = 64_000
const TCODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
function tourneyCode() {
  const b = crypto.getRandomValues(new Uint8Array(5))
  // Sem "L" no começo: esses são torneios locais (arquivo).
  let s = Array.from(b, (x) => TCODE[x % TCODE.length]).join('')
  if (s[0] === 'L') s = 'K' + s.slice(1)
  return s
}

/** Um torneio: guarda { v, data } e só aceita mudança feita sobre a versão atual. */
type DayStats = { users: number; ev: Record<string, number>; leaders: Record<string, number>; modes: Record<string, number> }
const STAT_EVENTS = new Set(['visit', 'room', 'join', 'quick', 'solo', 'bot', 'tourney'])
/** Contadores de uso por dia (Durable Object único). Guarda só um número aleatório por navegador, nada pessoal. */
export class Stats {
  state: DOState
  constructor(state: DOState) {
    this.state = state
  }
  async fetch(req: Request): Promise<Response> {
    const now = Date.now()
    const day = (t: number) => new Date(t - 3 * 3600_000).toISOString().slice(0, 10) // dia em Brasília
    if (new URL(req.url).pathname === '/seen') {
      const out: Record<string, number> = {}
      for (const u of (new URL(req.url).searchParams.get('users') ?? '').split(',').filter(Boolean).slice(0, 100)) {
        const t = await this.state.storage.get<number>(`ou:${u}`)
        if (t) out[u] = t
      }
      return json(out)
    }
    if (req.method === 'GET') {
      const days: { day: string; s: DayStats }[] = []
      for (let i = 0; i < 30; i++) {
        const d = day(now - i * 86400_000)
        const s = await this.state.storage.get<DayStats>(`d:${d}`)
        if (s) days.push({ day: d, s })
      }
      // Online agora: navegadores que deram sinal nos últimos 6 minutos (os antigos são apagados).
      let online = 0
      for (const [k, t] of await this.state.storage.list<number>({ prefix: 'on:' })) {
        if (now - t > 6 * 60_000) await this.state.storage.delete(k)
        else online++
      }
      return json({ online, days })
    }
    const b = (await req.json().catch(() => ({}))) as { cid?: string; ev?: string; leader?: string; mode?: string }
    const cid = String(b.cid ?? '').slice(0, 40)
    if (!cid) return fail('Pedido inválido.')
    await this.state.storage.put(`on:${cid}`, now)
    const xu = req.headers.get('x-user')
    if (xu) await this.state.storage.put(`ou:${xu}`, now)
    const ev = String(b.ev ?? '')
    if (ev === 'online' || !STAT_EVENTS.has(ev)) return json({ ok: true })
    const d = day(now)
    const key = `d:${d}`
    const s = (await this.state.storage.get<DayStats>(key)) ?? { users: 0, ev: {}, leaders: {}, modes: {} }
    const uk = `u:${d}:${cid}`
    if (!(await this.state.storage.get<number>(uk))) {
      s.users++
      await this.state.storage.put(uk, 1)
    }
    s.ev[ev] = (s.ev[ev] ?? 0) + 1
    const leader = String(b.leader ?? '')
    if (ev !== 'visit' && /^[A-Z0-9]{1,6}-\d{3}$/.test(leader)) s.leaders[leader] = (s.leaders[leader] ?? 0) + 1
    if (ev !== 'visit' && (b.mode === 'fisico' || b.mode === 'virtual')) s.modes[b.mode] = (s.modes[b.mode] ?? 0) + 1
    await this.state.storage.put(key, s)
    return json({ ok: true })
  }
}

export class Tournament {
  state: DOState
  constructor(state: DOState) {
    this.state = state
  }
  async fetch(req: Request): Promise<Response> {
    const cur = await this.state.storage.get<{ v: number; data: unknown }>('t')
    if (req.method === 'GET') return cur ? json(cur) : fail('Torneio não encontrado. Confira o código.', 404)
    if (req.method !== 'PUT') return fail('Método inválido.', 405)
    const body = await req.text()
    if (body.length > MAX_TOURNEY) return fail('Torneio grande demais.')
    const b = JSON.parse(body) as { v?: number; data?: unknown }
    const create = new URL(req.url).searchParams.has('create')
    if (create ? !!cur : !cur) return fail(create ? 'Código em uso.' : 'Torneio não encontrado.', create ? 409 : 404)
    if (cur && b.v !== cur.v) return json(cur, 409)
    if (!b.data || typeof b.data !== 'object') return fail('Torneio inválido.')
    const next = { v: (cur?.v ?? 0) + 1, data: b.data }
    await this.state.storage.put('t', next)
    return json(next)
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
