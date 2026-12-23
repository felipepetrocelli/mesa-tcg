/**
 * Avisos com o app fechado (Web Push).
 * O push vai SEM conteúdo (só o "toque" com a assinatura VAPID); o service worker, ao acordar,
 * busca o texto em /api/push/inbox. Assim não precisa criptografar a mensagem.
 * As chaves VAPID são criadas pelo próprio Worker na primeira vez e ficam no KV ("vapid").
 */
export type PushKV = {
  get(key: string): Promise<string | null>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
}
/** `text` com {quando} e `at`: o aparelho escreve a hora no fuso dele; `body` é o texto pronto, para service worker antigo. */
export type PushMsg = { title: string; body: string; url?: string; tag?: string; text?: string; at?: number }
type Keys = { pub: string; jwk: JsonWebKey }

const SUB_TTL = 60 * 60 * 24 * 120 // 120 dias
const INBOX_TTL = 60 * 60 * 24 // 1 dia
const MAX_SUBS = 5

const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const enc = (s: string) => new TextEncoder().encode(s)

async function keys(db: PushKV): Promise<Keys> {
  const raw = await db.get('vapid')
  if (raw) return JSON.parse(raw) as Keys
  const kp = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair
  const pub = b64u((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer)
  const jwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey
  const k = { pub, jwk }
  await db.put('vapid', JSON.stringify(k))
  return k
}

export async function publicKey(db: PushKV) {
  return (await keys(db)).pub
}

async function hashEndpoint(ep: string) {
  return b64u(await crypto.subtle.digest('SHA-256', enc(ep))).slice(0, 32)
}

/** Guarda o aparelho (endpoint do push) para uma chave: "cid:<navegador>" ou "user:<conta>". */
export async function saveSub(db: PushKV, key: string, endpoint: string) {
  const k = `push:${key}`
  const list = (JSON.parse((await db.get(k)) ?? '[]') as string[]).filter((e) => e !== endpoint)
  list.unshift(endpoint)
  await db.put(k, JSON.stringify(list.slice(0, MAX_SUBS)), { expirationTtl: SUB_TTL })
}
export async function dropSub(db: PushKV, key: string, endpoint: string) {
  const k = `push:${key}`
  const list = JSON.parse((await db.get(k)) ?? '[]') as string[]
  const next = list.filter((e) => e !== endpoint)
  if (next.length !== list.length) await db.put(k, JSON.stringify(next), { expirationTtl: SUB_TTL })
}

/** O service worker acordou: entrega (e apaga) as mensagens guardadas para esse aparelho. */
export async function takeInbox(db: PushKV, endpoint: string): Promise<PushMsg[]> {
  const k = `pin:${await hashEndpoint(endpoint)}`
  const raw = await db.get(k)
  if (!raw) return []
  await db.delete(k)
  return JSON.parse(raw) as PushMsg[]
}

async function vapidAuth(db: PushKV, endpoint: string, origin: string) {
  const k = await keys(db)
  const key = await crypto.subtle.importKey('jwk', k.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const head = b64u(enc(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const body = b64u(enc(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: origin })))
  const sig = b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc(`${head}.${body}`)))
  return `vapid t=${head}.${body}.${sig}, k=${k.pub}`
}

/** Manda o aviso para todos os aparelhos das chaves dadas. Devolve quantos aparelhos receberam. */
export async function sendPush(db: PushKV, targets: string[], msg: PushMsg, origin: string) {
  let sent = 0
  const seen = new Set<string>()
  for (const t of targets) {
    const list = JSON.parse((await db.get(`push:${t}`)) ?? '[]') as string[]
    for (const ep of list) {
      if (seen.has(ep)) continue
      seen.add(ep)
      const ik = `pin:${await hashEndpoint(ep)}`
      const box = (JSON.parse((await db.get(ik)) ?? '[]') as PushMsg[]).filter((m) => !msg.tag || m.tag !== msg.tag)
      box.push(msg)
      await db.put(ik, JSON.stringify(box.slice(-10)), { expirationTtl: INBOX_TTL })
      try {
        const r = await fetch(ep, { method: 'POST', headers: { TTL: String(INBOX_TTL), Urgency: 'high', 'Content-Length': '0', Authorization: await vapidAuth(db, ep, origin) } })
        if (r.status === 404 || r.status === 410) await dropSub(db, t, ep)
        else if (r.ok) sent++
      } catch {
        /* serviço de push fora do ar: a mensagem fica na caixa até amanhã */
      }
    }
  }
  return sent
}

/** Só endpoints de serviços de push conhecidos (evita usar o Worker para chamar qualquer endereço). */
export function okEndpoint(ep: unknown): ep is string {
  if (typeof ep !== 'string' || ep.length > 800) return false
  try {
    const u = new URL(ep)
    return u.protocol === 'https:' && /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|push\.apple\.com|notify\.windows\.com)$/.test(u.hostname)
  } catch {
    return false
  }
}
