import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { cleanCode, normUser } from '../core/validate.ts'
import { K } from '../db/keys.ts'
import { getFriends, saveFriends } from '../db/social.ts'
import { rateLimit } from '../db/store.ts'
import { getVersus } from '../db/versus.ts'
import { userExists } from '../db/users.ts'
import { lastSeen } from '../durable/stats.ts'
import { sendPush } from '../services/push.ts'

/** Amigos: lista da conta, quem está online e convite para jogar (chega como aviso no aparelho do amigo). */
export const authRoutes: Route<AuthCtx>[] = [
  {
    method: 'GET',
    path: '/api/friends',
    handler: async ({ env, user }) => {
      const list = await getFriends(env.DB, user)
      const seen = await lastSeen(env, list)
      return json({ friends: list.map((u) => ({ user: u, seen: seen[u] ?? 0 })) })
    },
  },
  {
    // Placar contra cada amigo da lista (partidas online terminadas com os dois logados).
    method: 'GET',
    path: '/api/friends/versus',
    handler: async ({ env, user }) => {
      const list = await getFriends(env.DB, user)
      const rows = await Promise.all(list.map(async (u) => [u, await getVersus(env.DB, user, u)] as const))
      return json({ versus: Object.fromEntries(rows) })
    },
  },
  {
    method: 'POST',
    path: '/api/friends',
    handler: async ({ req, env, user, origin }) => {
      const list = await getFriends(env.DB, user)
      const name = normUser((await body<{ name: string }>(req)).name)
      if (!name || name === user) return fail('Nome de conta inválido.')
      if (!(await userExists(env.DB, name))) return fail('Não achei essa conta. Confira o nome.', 404)
      if (list.includes(name)) return json({ ok: true })
      if (list.length >= 100) return fail('Lista de amigos cheia (100).')
      await saveFriends(env.DB, user, [...list, name])
      await sendPush(env.DB, [`user:${name}`], { title: 'Novo amigo', body: `${user} adicionou você como amigo no Playmat Live.`, url: '/?amigos=1', tag: `amigo-${user}` }, origin)
      return json({ ok: true })
    },
  },
  {
    method: 'DELETE',
    path: '/api/friends',
    handler: async ({ req, env, user }) => {
      const name = normUser(query(req, 'u'))
      await saveFriends(env.DB, user, (await getFriends(env.DB, user)).filter((x) => x !== name))
      return json({ ok: true })
    },
  },
  {
    method: 'POST',
    path: '/api/friends/invite',
    handler: async ({ req, env, user, origin }) => {
      const b = await body<{ to: string; code: string; mode: string }>(req)
      const to = normUser(b.to)
      const code = cleanCode(b.code, 12)
      if (!to || !code) return fail('Convite inválido.')
      const mine = await getFriends(env.DB, user)
      const theirs = await getFriends(env.DB, to)
      if (!mine.includes(to) && !theirs.includes(user)) return fail('Só dá para convidar amigos.', 403)
      if (!(await rateLimit(env.DB, K.rate('invrate', user), 30))) return fail('Muitos convites seguidos. Espere um pouco.', 429)
      const modo = b.mode === 'fisico' ? 'com cartas físicas' : b.mode === 'virtual' ? 'com deck digital' : ''
      const sent = await sendPush(env.DB, [`user:${to}`], { title: 'Convite para jogar', body: `${user} chamou você para uma partida ${modo}. Toque para entrar na sala.`, url: `/?sala=${code}`, tag: `convite-${user}` }, origin)
      return json({ sent })
    },
  },
]
