import { gameQuery, toGame } from '../../shared/games.ts'
import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { cleanCode, modeProblem, normUser } from '../core/validate.ts'
import { hasBlocked } from '../db/blocks.ts'
import { K } from '../db/keys.ts'
import { addFriend, areFriends, getFriends, removeFriend } from '../db/social.ts'
import { rateLimit } from '../db/store.ts'
import { getVersus } from '../db/versus.ts'
import { userExists } from '../db/users.ts'
import { lastSeen } from '../durable/stats.ts'
import { sendPush } from '../services/push.ts'
import { ofGame } from '../services/reminders.ts'
import { notSuspended } from './safety.ts'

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
      return json({ versus: await getVersus(env.DB, user, list) })
    },
  },
  {
    method: 'POST',
    path: '/api/friends',
    handler: notSuspended(async ({ req, env, user, origin }) => {
      const list = await getFriends(env.DB, user)
      const name = normUser((await body<{ name: string }>(req)).name)
      if (!name || name === user) return fail('Nome de conta inválido.')
      if (!(await userExists(env.DB, name))) return fail('Não achei essa conta. Confira o nome.', 404)
      if (list.includes(name)) return json({ ok: true })
      if (list.length >= 100) return fail('Lista de amigos cheia (100).')
      if (await hasBlocked(env.DB, user, name)) return fail('Você bloqueou essa conta. Desbloqueie antes de adicionar.', 403)
      if (await hasBlocked(env.DB, name, user)) return fail('Não dá para adicionar essa conta.', 403)
      await addFriend(env.DB, user, name)
      await sendPush(env.DB, [`user:${name}`], { title: 'Novo amigo', body: `${user} adicionou você como amigo no Playmat Live.`, url: '/?amigos=1', tag: `amigo-${user}` }, origin)
      return json({ ok: true })
    }),
  },
  {
    method: 'DELETE',
    path: '/api/friends',
    handler: async ({ req, env, user }) => {
      const name = normUser(query(req, 'u'))
      await removeFriend(env.DB, user, name)
      return json({ ok: true })
    },
  },
  {
    method: 'POST',
    path: '/api/friends/invite',
    handler: notSuspended(async ({ req, env, user, origin }) => {
      const b = await body<{ to: string; code: string; mode: string; game: string }>(req)
      const to = normUser(b.to)
      const code = cleanCode(b.code, 12)
      if (!to || !code) return fail('Convite inválido.')
      const gone = b.mode === 'virtual' && modeProblem(env, b.mode)
      if (gone) return fail(gone)
      if (!(await areFriends(env.DB, user, to))) return fail('Só dá para convidar amigos.', 403)
      if (!(await rateLimit(env.DB, K.rate('invrate', user), 30))) return fail('Muitos convites seguidos. Espere um pouco.', 429)
      const game = toGame(b.game)
      const modo = b.mode === 'fisico' || game !== 'onepiece' ? 'com cartas físicas' : b.mode === 'virtual' ? 'com deck digital' : ''
      const sent = await sendPush(env.DB, [`user:${to}`], { title: 'Convite para jogar', body: `${user} chamou você para uma partida${ofGame(game)} ${modo}. Toque para entrar na sala.`, url: `/?sala=${code}${gameQuery(game)}`, tag: `convite-${user}` }, origin)
      return json({ sent })
    }),
  },
]
