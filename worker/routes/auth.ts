import { hashPass, randomB64, sameStr } from '../core/crypto.ts'
import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { normUser, USER_RE } from '../core/validate.ts'
import { K } from '../db/keys.ts'
import { dropSession, getUser, isAdmin, newSession, saveUser, userExists } from '../db/users.ts'

/** Cadastro e login com usuário e senha, com trava depois de muitas tentativas erradas. */
async function registerOrLogin({ req, env, path }: Ctx) {
  const b = await body<{ user: string; pass: string }>(req)
  const user = normUser(b.user)
  const pass = typeof b.pass === 'string' ? b.pass : ''
  if (!USER_RE.test(user)) return fail('Usuário deve ter de 3 a 24 letras, números, ponto, traço ou sublinhado.')
  if (pass.length < 6 || pass.length > 200) return fail('A senha deve ter pelo menos 6 caracteres.')

  if (path === '/api/register') {
    if (await userExists(env.DB, user)) return fail('Esse usuário já existe. Escolha outro ou entre.', 409)
    const salt = randomB64(16)
    await saveUser(env.DB, { name: user, salt, hash: await hashPass(pass, salt), created: Date.now() })
    return json({ user, token: await newSession(env.DB, user) })
  }

  const lockKey = K.loginFails(user)
  const fails = Number((await env.DB.get(lockKey)) ?? 0)
  if (fails >= 10) return fail('Muitas tentativas. Espere 15 minutos e tente de novo.', 429)
  const u = await getUser(env.DB, user)
  if (!u || !sameStr(await hashPass(pass, u.salt), u.hash)) {
    await env.DB.put(lockKey, String(fails + 1), { expirationTtl: 15 * 60 })
    return fail('Usuário ou senha incorretos.', 401)
  }
  if (fails) await env.DB.delete(lockKey)
  return json({ user, token: await newSession(env.DB, user) })
}

export const publicRoutes: Route<Ctx>[] = [
  { method: 'POST', path: '/api/register', handler: registerOrLogin },
  { method: 'POST', path: '/api/login', handler: registerOrLogin },
]

export const authRoutes: Route<AuthCtx>[] = [
  {
    method: 'POST',
    path: '/api/logout',
    handler: async ({ req, env }) => {
      await dropSession(env.DB, (req.headers.get('authorization') ?? '').slice(7))
      return json({ ok: true })
    },
  },
  { method: '*', path: '/api/me', handler: ({ env, user }) => json({ user, admin: isAdmin(env, user) }) },
]
