import type { Env, KV } from '../core/env.ts'
import { randomB64 } from '../core/crypto.ts'
import { K } from './keys.ts'
import { getJson, putJson } from './store.ts'

export type User = {
  name: string
  salt: string
  hash: string
  created: number
  /** Redes sociais ligadas à conta (ex.: { google: "<id do Google>" }). Conta só social não tem senha útil. */
  social?: Record<string, string>
}
const SESSION_TTL = 60 * 60 * 24 * 60 // 60 dias

export const getUser = (db: KV, name: string) => getJson<User | null>(db, K.user(name), null)
export const userExists = async (db: KV, name: string) => !!(await db.get(K.user(name)))
export const saveUser = (db: KV, u: User) => putJson(db, K.user(u.name), u)

export async function newSession(db: KV, user: string) {
  const token = randomB64(32)
  await db.put(K.session(token), user, { expirationTtl: SESSION_TTL })
  return token
}
export const dropSession = (db: KV, token: string) => db.delete(K.session(token))
/** Conta logada pelo cabeçalho "Authorization: Bearer <token>". */
export async function sessionUser(env: Env, req: Request) {
  const m = (req.headers.get('authorization') ?? '').match(/^Bearer (.+)$/)
  if (!m) return null
  return env.DB.get(K.session(m[1]))
}

/** Contas que leem os bugs e sugestões (variável ADMINS no wrangler.jsonc). */
export const isAdmin = (env: Env, user: string) =>
  (env.ADMINS ?? 'felipeavp').split(',').map((x) => x.trim().toLowerCase()).includes(user)
