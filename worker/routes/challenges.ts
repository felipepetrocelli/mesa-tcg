import { cleanBoard, MAX_SEND, MAX_TITLE } from '../../shared/challenge.ts'
import { DAILY_EVENTS, type DailyEvent } from '../../shared/daily.ts'
import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { newCode, normUser } from '../core/validate.ts'
import { challengeEvent, createChallenge, getChallenge, listChallenges, removeChallenge, sendChallenge } from '../db/challenges.ts'
import { K } from '../db/keys.ts'
import { rateLimit } from '../db/store.ts'
import { sessionUser } from '../db/users.ts'
import { sendPush } from '../services/push.ts'
import { notSuspended } from './safety.ts'

const CODE = '([A-Z0-9]{6})'
const NOT_FOUND = 'Não achei esse desafio. Ele pode ter sido apagado.'

export const publicRoutes: Route<Ctx>[] = [
  {
    // Aberto para quem tem o link, mesmo sem conta; o placar só vai para quem participa.
    method: 'GET',
    path: new RegExp(`^/api/challenges/${CODE}$`),
    handler: async ({ req, env, params }) => {
      const challenge = await getChallenge(env.DB, params[0], await sessionUser(env, req))
      return challenge ? json({ challenge }) : fail(NOT_FOUND, 404)
    },
  },
]

/** Desafios que um jogador monta e manda para os amigos. O app confere antes se a mesa tem solução; o servidor só guarda e avisa. */
export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/challenges', handler: async ({ env, user }) => json({ challenges: await listChallenges(env.DB, user) }) },
  {
    method: 'POST',
    path: '/api/challenges',
    handler: notSuspended(async ({ req, env, user }) => {
      const b = await body<{ title: string; board: unknown }>(req)
      const title = String(b.title ?? '').trim().slice(0, MAX_TITLE)
      if (!title) return fail('Dê um nome para o desafio.')
      const board = cleanBoard(b.board)
      if (!board) return fail('Mesa inválida.')
      if (!(await rateLimit(env.DB, K.rate('chrate', user), 20))) return fail('Muitos desafios criados seguidos. Espere um pouco.', 429)
      for (let i = 0; i < 5; i++) {
        const code = newCode()
        const problem = await createChallenge(env.DB, code, user, title, board)
        if (problem === null) return json({ challenge: await getChallenge(env.DB, code, user) })
        if (problem) return fail(problem)
      }
      return fail('Não consegui criar o desafio. Tente de novo.', 500)
    }),
  },
  {
    method: 'POST',
    path: new RegExp(`^/api/challenges/${CODE}/send$`),
    handler: notSuspended(async ({ req, env, user, params, origin }) => {
      const list = (await body<{ to: unknown }>(req)).to
      const to = Array.isArray(list) ? [...new Set(list.map(normUser))].filter(Boolean) : []
      if (!to.length || to.length > MAX_SEND) return fail('Escolha para quem mandar.')
      const c = await getChallenge(env.DB, params[0], user)
      if (!c || c.author !== user) return fail(NOT_FOUND, 404)
      const added = await sendChallenge(env.DB, c.code, user, to)
      const got = await Promise.all(
        added.map((u) => sendPush(env.DB, [`user:${u}`], { title: 'Desafio de um amigo', body: `${user} montou uma jogada para você resolver: "${c.title}".`, url: `/?desafio=${c.code}`, tag: `desafio-${c.code}` }, origin).catch(() => 0)),
      )
      return json({ challenge: await getChallenge(env.DB, c.code, user), added: added.length, pushed: got.filter(Boolean).length })
    }),
  },
  {
    method: 'POST',
    path: new RegExp(`^/api/challenges/${CODE}/event$`),
    handler: notSuspended(async ({ req, env, user, params, origin }) => {
      const b = await body<{ kind: DailyEvent; tries: number }>(req)
      if (!DAILY_EVENTS.includes(b.kind!)) return fail('Formato inválido.')
      const tries = Math.max(0, Math.min(999, Math.floor(Number(b.tries)) || 0))
      const r = await challengeEvent(env.DB, params[0], user, b.kind!, tries)
      if (!r) return fail(NOT_FOUND, 404)
      if (r.first) {
        const n = r.play.tries
        // Um aviso que falha não pode derrubar o resultado, que já foi gravado.
        await sendPush(env.DB, [`user:${r.author}`], { title: 'Seu desafio foi resolvido', body: `${user} resolveu "${r.title}" em ${n} ${n === 1 ? 'tentativa' : 'tentativas'}.`, url: `/?desafio=${params[0]}`, tag: `desafio-${params[0]}-${user}` }, origin).catch(() => 0)
      }
      return json({ play: r.play })
    }),
  },
  {
    // Quem criou apaga para todos; quem recebeu tira da própria lista.
    method: 'DELETE',
    path: new RegExp(`^/api/challenges/${CODE}$`),
    handler: async ({ env, user, params }) => ((await removeChallenge(env.DB, params[0], user)) ? json({ ok: true }) : fail(NOT_FOUND, 404)),
  },
]
