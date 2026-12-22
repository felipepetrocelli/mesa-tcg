import { hashCode, hashPass, randomB64, randomCode, sameStr } from '../core/crypto.ts'
import { body, clientIp, fail, json } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { cleanCode, normUser, USER_RE } from '../core/validate.ts'
import { eraseAccount } from '../db/erase.ts'
import { K } from '../db/keys.ts'
import { rateLimit } from '../db/store.ts'
import { getSuspension } from '../db/suspensions.ts'
import { createUser, dropAllSessions, dropSession, getUser, isAdmin, newSession, updateUser, userExists } from '../db/users.ts'

const RESET_TTL = 24 * 60 * 60
/** Aceita o código com ou sem traços, em maiúsculas ou minúsculas. */
const codeHash = (code: unknown) => hashCode(cleanCode(code, 40))
const badPass = (pass: string) => pass.length < 6 || pass.length > 200

/** Confere a senha, com trava de 15 minutos depois de 10 erros. Devolve a resposta de erro, ou null se estiver certa. */
async function checkPass(env: Ctx['env'], user: string, pass: string, msg: string) {
  const lockKey = K.loginFails(user)
  const fails = Number((await env.DB.get(lockKey)) ?? 0)
  if (fails >= 10) return fail('Muitas tentativas. Espere 15 minutos e tente de novo.', 429)
  const u = await getUser(env.DB, user)
  if (!u || !sameStr(await hashPass(pass, u.salt), u.hash)) {
    await env.DB.put(lockKey, String(fails + 1), { expirationTtl: 15 * 60 })
    return fail(msg, 401)
  }
  if (fails) await env.DB.delete(lockKey)
  return null
}

/** Cadastro e login com usuário e senha, com trava depois de muitas tentativas erradas. */
async function registerOrLogin({ req, env, path }: Ctx) {
  const b = await body<{ user: string; pass: string }>(req)
  const user = normUser(b.user)
  const pass = typeof b.pass === 'string' ? b.pass : ''
  if (!USER_RE.test(user)) return fail('Usuário deve ter de 3 a 24 letras, números, ponto, traço ou sublinhado.')
  if (badPass(pass)) return fail('A senha deve ter pelo menos 6 caracteres.')

  if (path === '/api/register') {
    const salt = randomB64(16)
    const recovery = randomCode()
    const created = await createUser(env.DB, { name: user, salt, hash: await hashPass(pass, salt), created: Date.now(), recovery: await codeHash(recovery) })
    if (!created) return fail('Esse usuário já existe. Escolha outro ou entre.', 409)
    return json({ user, token: await newSession(env.DB, user), recovery })
  }

  const wrong = await checkPass(env, user, pass, 'Usuário ou senha incorretos.')
  if (wrong) return wrong
  return json({ user, token: await newSession(env.DB, user) })
}

/**
 * Esqueci a senha: troca a senha com o código de recuperação do jogador ou com o temporário do admin.
 * O código usado deixa de valer, as sessões abertas caem e a resposta traz um código novo.
 */
async function resetPassword({ req, env }: Ctx) {
  const b = await body<{ user: string; code: string; pass: string }>(req)
  const user = normUser(b.user)
  const pass = typeof b.pass === 'string' ? b.pass : ''
  if (badPass(pass)) return fail('A senha deve ter pelo menos 6 caracteres.')
  if (!(await rateLimit(env.DB, K.rate('rcrate', clientIp(req)), 20))) return fail('Muitas tentativas. Tente de novo daqui a uma hora.', 429)
  const u = USER_RE.test(user) ? await getUser(env.DB, user) : null
  const given = await codeHash(b.code)
  const temp = u ? await env.DB.get(K.resetCode(user)) : null
  if (!u || !((u.recovery && sameStr(given, u.recovery)) || (temp && sameStr(given, temp)))) return fail('Usuário ou código incorretos.', 401)
  const salt = randomB64(16)
  const recovery = randomCode()
  await updateUser(env.DB, { ...u, salt, hash: await hashPass(pass, salt), recovery: await codeHash(recovery) })
  await dropAllSessions(env.DB, user)
  await env.DB.delete(K.resetCode(user))
  await env.DB.delete(K.loginFails(user))
  return json({ user, token: await newSession(env.DB, user), recovery })
}

export const publicRoutes: Route<Ctx>[] = [
  { method: 'POST', path: '/api/register', handler: registerOrLogin },
  { method: 'POST', path: '/api/login', handler: registerOrLogin },
  { method: 'POST', path: '/api/reset', handler: resetPassword },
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
  { method: '*', path: '/api/me', handler: async ({ env, user }) => {
    const u = await getUser(env.DB, user)
    return json({ user, admin: isAdmin(env, user), recovery: !!u?.recovery, social: !!u?.social, suspended: (await getSuspension(env.DB, user)) ?? undefined })
  } },
  {
    // Apaga a conta de vez. Conta de rede social não tem senha para conferir: basta digitar o nome.
    method: 'POST',
    path: '/api/me/delete',
    handler: async ({ req, env, user }) => {
      const b = await body<{ confirm: string; pass: string }>(req)
      // O nome de um admin livre para cadastro daria o painel a quem o pegasse.
      if (isAdmin(env, user)) return fail('A conta de quem cuida do app não pode ser apagada por aqui.', 403)
      if (normUser(b.confirm) !== user) return fail('Digite o nome da sua conta para confirmar.')
      const u = await getUser(env.DB, user)
      if (!u) return fail('Conta não encontrada.', 404)
      if (!u.social) {
        const wrong = await checkPass(env, user, typeof b.pass === 'string' ? b.pass : '', 'Senha incorreta.')
        // 403 em vez de 401: a sessão continua valendo, só a senha digitada está errada.
        if (wrong) return wrong.status === 401 ? fail('Senha incorreta.', 403) : wrong
      }
      await eraseAccount(env, u)
      return json({ ok: true })
    },
  },
  {
    // Gera um código de recuperação novo para a própria conta (o anterior deixa de valer).
    method: 'POST',
    path: '/api/recovery',
    handler: async ({ env, user }) => {
      const u = await getUser(env.DB, user)
      if (!u) return fail('Conta não encontrada.', 404)
      const recovery = randomCode()
      await updateUser(env.DB, { ...u, recovery: await codeHash(recovery) })
      return json({ recovery })
    },
  },
  {
    // Admin: código temporário para quem perdeu a senha e o código de recuperação.
    method: 'POST',
    path: '/api/admin/reset',
    handler: async ({ req, env, user }) => {
      if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
      const target = normUser((await body<{ user: string }>(req)).user)
      if (!USER_RE.test(target) || !(await userExists(env.DB, target))) return fail('Essa conta não existe. Confira o usuário.', 404)
      const code = randomCode()
      await env.DB.put(K.resetCode(target), await codeHash(code), { expirationTtl: RESET_TTL })
      return json({ user: target, code })
    },
  },
]
