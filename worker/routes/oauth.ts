import { hashPass, randomB64 } from '../core/crypto.ts'
import { json, query } from '../core/http.ts'
import type { Ctx, Route } from '../core/router.ts'
import { normUser } from '../core/validate.ts'
import { K } from '../db/keys.ts'
import { getJson, putJson } from '../db/store.ts'
import { createUser, newSession, socialAccount, userExists } from '../db/users.ts'
import { PROVIDERS, type SocialProfile } from '../services/oauth.ts'

const STATE_TTL = 600
type Pending = { back: string }

const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store' } })
const callbackUrl = (origin: string, id: string) => `${origin}/api/oauth/${id}/callback`
/** Só volta para um caminho do próprio site (evita redirecionar para outro domínio). */
const safeBack = (b: string | null) => (b && /^\/(?![/\\])[^\s\\]*$/.test(b) ? b : '/')

/** Nome de conta a partir do e-mail ou do nome (ex.: "felipe.p"), sem repetir um que já existe. */
async function freeName(db: Ctx['env']['DB'], p: SocialProfile) {
  const base = normUser((p.email?.split('@')[0] ?? p.name ?? 'jogador').normalize('NFD').replace(/[^a-zA-Z0-9._-]/g, '')).slice(0, 18).padEnd(3, '0')
  if (!(await userExists(db, base))) return base
  for (let i = 0; i < 20; i++) {
    const n = `${base}${Math.floor(100 + Math.random() * 9900)}`
    if (!(await userExists(db, n))) return n
  }
  return `${base.slice(0, 12)}${randomB64(6).toLowerCase().replace(/[^a-z0-9]/g, '')}`.slice(0, 24)
}

/** Acha a conta ligada a essa pessoa na rede social, ou cria uma nova (sem senha: a senha é aleatória). */
export async function accountFor(env: Ctx['env'], provider: string, p: SocialProfile) {
  const existing = await socialAccount(env.DB, provider, p.sub)
  if (existing) return existing
  const name = await freeName(env.DB, p)
  const salt = randomB64(16)
  const created = await createUser(env.DB, { name, salt, hash: await hashPass(randomB64(24), salt), created: Date.now(), social: { [provider]: p.sub } })
  if (!created) throw new Error('Não consegui criar a conta. Tente de novo.')
  return name
}

export const publicRoutes: Route<Ctx>[] = [
  // Quais redes sociais estão ligadas (o app só mostra os botões dessas).
  { method: 'GET', path: '/api/oauth/providers', handler: ({ env }) => json(Object.fromEntries(Object.values(PROVIDERS).map((p) => [p.id, p.enabled(env)]))) },
  {
    method: 'GET',
    path: /^\/api\/oauth\/([a-z]+)\/start$/,
    handler: async ({ req, env, origin, params }) => {
      const p = PROVIDERS[params[0]]
      if (!p?.enabled(env)) return redirect(`/#loginerro=${encodeURIComponent('Login social não configurado.')}`)
      const state = randomB64(24)
      await putJson(env.DB, K.oauthState(state), { back: safeBack(query(req, 'back')) } satisfies Pending, STATE_TTL)
      return redirect(p.authUrl(env, callbackUrl(origin, p.id), state))
    },
  },
  {
    method: 'GET',
    path: /^\/api\/oauth\/([a-z]+)\/callback$/,
    handler: async ({ req, env, origin, params }) => {
      const p = PROVIDERS[params[0]]
      const state = query(req, 'state') ?? ''
      const code = query(req, 'code')
      const pending = state ? await getJson<Pending | null>(env.DB, K.oauthState(state), null) : null
      if (state) await env.DB.delete(K.oauthState(state))
      const back = pending?.back ?? '/'
      const err = (m: string) => redirect(`${back}#loginerro=${encodeURIComponent(m)}`)
      if (!p?.enabled(env) || !pending) return err('O login demorou demais ou veio de outro lugar. Tente de novo.')
      if (!code) return err('Login cancelado.')
      try {
        const user = await accountFor(env, p.id, await p.profile(env, code, callbackUrl(origin, p.id)))
        const token = await newSession(env.DB, user)
        // O token vai no "#" do endereço: não aparece em logs de servidor; o app guarda e limpa o endereço.
        return redirect(`${back}#login=${encodeURIComponent(token)}&user=${encodeURIComponent(user)}`)
      } catch (e) {
        return err((e as Error).message)
      }
    },
  },
]
