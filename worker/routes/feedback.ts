import { ERROR_ID, isOldChunk } from '../../shared/errors.ts'
import { randomB64 } from '../core/crypto.ts'
import { body, clientIp, fail, json } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { addError, listErrors, removeError, setErrorDone, unreadErrors } from '../db/errors.ts'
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
  {
    // Erro avisado sozinho pelo app (src/features/account/errorReport.ts). Não guarda quem mandou.
    method: 'POST',
    path: '/api/errors',
    handler: async ({ req, env }) => {
      const b = await body<Record<string, unknown>>(req)
      const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
      const message = text(b.message, 300)
      if (!message || isOldChunk({ message })) return fail('Aviso inválido.')
      if (!(await rateLimit(env.DB, K.rate('errrate', clientIp(req)), 20))) return fail('Muitos avisos seguidos.', 429)
      await addError(env.DB, {
        message,
        stack: text(b.stack, 2000),
        screen: text(b.screen, 40),
        browser: text(b.browser, 250),
        build: /^\d{13}$/.test(String(b.build)) ? String(b.build) : '0',
        commit: /^[0-9a-f]{7,40}$/.test(String(b.commit)) ? String(b.commit) : '',
        crash: b.crash === true,
      })
      return json({ ok: true })
    },
  },
]

export const authRoutes: Route<AuthCtx>[] = [
  {
    // Quantas mensagens e erros automáticos chegaram depois da última vez que o admin abriu "Recebidas" e quantas fotos esperam aprovação.
    method: 'GET',
    path: '/api/feedback/unread',
    handler: async ({ env, user }) => {
      if (!isAdmin(env, user)) return json({ unread: 0, photos: 0 })
      return json({ unread: (await unreadFeedback(env.DB, user)) + (await unreadErrors(env.DB, user)), photos: await photosWaiting(env.DB) })
    },
  },
  {
    method: 'GET',
    path: '/api/feedback',
    handler: async ({ env, user }) => {
      if (!isAdmin(env, user)) return fail(ADMIN_ONLY, 403)
      await markFeedbackSeen(env.DB, user)
      return json({ list: await listFeedback(env.DB), errors: await listErrors(env.DB) })
    },
  },
  {
    method: 'PUT',
    path: '/api/feedback',
    handler: async ({ req, env, user }) => {
      if (!isAdmin(env, user)) return fail(ADMIN_ONLY, 403)
      const b = await body<{ id: string; done: boolean; remove: boolean }>(req)
      if (b.id?.startsWith(ERROR_ID)) {
        if (b.remove) await removeError(env.DB, b.id)
        else if (!(await setErrorDone(env.DB, b.id, !!b.done))) return fail('Erro não encontrado.', 404)
        return json({ ok: true })
      }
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
