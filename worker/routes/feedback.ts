import { randomB64 } from '../core/crypto.ts'
import { body, clientIp, fail, json } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { listFeedback, markFeedbackSeen, removeFeedback, saveFeedback, setFeedbackDone, unreadFeedback, type Feedback } from '../db/feedback.ts'
import { K } from '../db/keys.ts'
import { photosWaiting } from '../db/looks.ts'
import { rateLimit } from '../db/store.ts'
import { isAdmin, sessionUser } from '../db/users.ts'

const ADMIN_ONLY = 'Só para quem cuida do app.'

/** Bugs e sugestões dos jogadores: qualquer um manda; só os admins leem. */
export const publicRoutes: Route<Ctx>[] = [
  {
    method: 'POST',
    path: '/api/feedback',
    handler: async ({ req, env }) => {
      const b = await body<{ kind: string; text: string; contact: string; info: string }>(req)
      const text = String(b.text ?? '').trim().slice(0, 3000)
      if (text.length < 5) return fail('Escreva um pouco mais (pelo menos 5 letras).')
      if (!(await rateLimit(env.DB, K.rate('fbrate', clientIp(req)), 15))) return fail('Muitas mensagens seguidas. Tente de novo daqui a uma hora.', 429)
      const at = Date.now()
      const row: Feedback = {
        id: K.feedback(at, randomB64(4)),
        at,
        kind: b.kind === 'bug' ? 'bug' : 'ideia',
        text,
        contact: String(b.contact ?? '').slice(0, 120),
        info: String(b.info ?? '').slice(0, 600),
        user: (await sessionUser(env, req)) ?? null,
        done: false,
      }
      await saveFeedback(env.DB, row)
      return json({ ok: true })
    },
  },
]

export const authRoutes: Route<AuthCtx>[] = [
  {
    // Quantas mensagens chegaram depois da última vez que o admin abriu "Recebidas" e quantas fotos esperam aprovação.
    method: 'GET',
    path: '/api/feedback/unread',
    handler: async ({ env, user }) => {
      if (!isAdmin(env, user)) return json({ unread: 0, photos: 0 })
      return json({ unread: await unreadFeedback(env.DB, user), photos: await photosWaiting(env.DB) })
    },
  },
  {
    method: 'GET',
    path: '/api/feedback',
    handler: async ({ env, user }) => {
      if (!isAdmin(env, user)) return fail(ADMIN_ONLY, 403)
      await markFeedbackSeen(env.DB, user)
      return json({ list: await listFeedback(env.DB) })
    },
  },
  {
    method: 'PUT',
    path: '/api/feedback',
    handler: async ({ req, env, user }) => {
      if (!isAdmin(env, user)) return fail(ADMIN_ONLY, 403)
      const b = await body<{ id: string; done: boolean; remove: boolean }>(req)
      if (!b.id?.startsWith(K.feedbackPrefix)) return fail('Mensagem inválida.')
      if (b.remove) {
        await removeFeedback(env.DB, b.id)
        return json({ ok: true })
      }
      if (!(await setFeedbackDone(env.DB, b.id, !!b.done))) return fail('Mensagem não encontrada.', 404)
      return json({ ok: true })
    },
  },
]
