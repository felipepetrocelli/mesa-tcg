import type { Env } from '../core/env.ts'
import { randomB64 } from '../core/crypto.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

export type User = {
  name: string
  salt: string
  hash: string
  created: number
  /** Redes sociais ligadas à conta (ex.: { google: "<id do Google>" }). Conta só social não tem senha útil. */
  social?: Record<string, string>
  /** Hash do código de recuperação que o jogador guardou. Contas antigas só têm depois de gerar um. */
  recovery?: string
}
const SESSION_TTL = 60 * 60 * 24 * 60 // 60 dias

export const getUser = (db: Db, name: string) => db.sql ? db.sql<User | null>('account_get', { p_name: name }) : getJson<User | null>(db, K.user(name), null)
export const userExists = async (db: Db, name: string) => db.sql ? db.sql<boolean>('account_exists', { p_name: name }) : !!(await db.get(K.user(name)))
/** Cria a conta já ligada às redes sociais dela. Devolve false se o nome já existe. */
export async function createUser(db: Db, u: User) {
  if (db.sql) return db.sql<boolean>('account_create', { p_user: u })
  if (await userExists(db, u.name)) return false
  await putJson(db, K.user(u.name), u)
  for (const [provider, sub] of Object.entries(u.social ?? {})) await db.put(K.social(provider, sub), u.name)
  return true
}
/** Troca a senha e o código de recuperação. */
export async function updateUser(db: Db, u: User) {
  await (db.sql ? db.sql('account_update', { p_user: u }) : putJson(db, K.user(u.name), u))
}
/** Conta ligada a essa pessoa na rede social, se houver. */
export async function socialAccount(db: Db, provider: string, sub: string) {
  if (db.sql) return db.sql<string | null>('social_account', { p_provider: provider, p_sub: sub })
  const name = await db.get(K.social(provider, sub))
  return name && (await userExists(db, name)) ? name : null
}

export async function newSession(db: Db, user: string) {
  // A hora vai no próprio token (o valor salvo continua sendo só o nome da conta).
  const token = `${Date.now()}.${randomB64(32)}`
  await db.put(K.session(token), user, { expirationTtl: SESSION_TTL })
  return token
}
/** Derruba todas as sessões abertas até agora (depois de trocar a senha). */
export const dropAllSessions = (db: Db, user: string) => db.put(K.sessionsSince(user), String(Date.now()), { expirationTtl: SESSION_TTL })
export const dropSession = (db: Db, token: string) => db.delete(K.session(token))
/** Conta logada pelo cabeçalho "Authorization: Bearer <token>". */
export async function sessionUser(env: Env, req: Request) {
  const m = (req.headers.get('authorization') ?? '').match(/^Bearer (.+)$/)
  if (!m) return null
  const user = await env.DB.get(K.session(m[1]))
  if (!user) return null
  const since = Number((await env.DB.get(K.sessionsSince(user))) ?? 0)
  // Tokens antigos, sem a hora, contam como criados antes de qualquer troca de senha.
  const created = m[1].includes('.') ? Number(m[1].split('.')[0]) : 0
  return created < since ? null : user
}

/** Contas que leem os bugs e sugestões (variável ADMINS no wrangler.jsonc). */
export const isAdmin = (env: Env, user: string) =>
  (env.ADMINS ?? 'felipeavp').split(',').map((x) => x.trim().toLowerCase()).includes(user)
