import { body, fail, json } from '../core/http.ts'
import type { Ctx, Route } from '../core/router.ts'
import { cleanId } from '../core/validate.ts'
import { sessionUser } from '../db/users.ts'
import { dropSub, okEndpoint, publicKey, saveSub, takeInbox } from '../services/push.ts'

/** Avisos com o app fechado (Web Push): aparelho por navegador (cid) e por conta. */
async function subscribe({ req, env, path }: Ctx) {
  const b = await body<{ endpoint: string; cid: string }>(req)
  if (!okEndpoint(b.endpoint)) return fail('Aparelho inválido.')
  const cid = cleanId(b.cid).slice(0, 20)
  const u = await sessionUser(env, req)
  const keys = [cid ? `cid:${cid}` : '', u ? `user:${u}` : ''].filter(Boolean)
  for (const k of keys) await (path === '/api/push/sub' ? saveSub(env.DB, k, b.endpoint) : dropSub(env.DB, k, b.endpoint))
  return json({ ok: true })
}

export const publicRoutes: Route<Ctx>[] = [
  { method: 'GET', path: '/api/push/key', handler: async ({ env }) => json({ key: await publicKey(env.DB) }) },
  { method: 'POST', path: '/api/push/sub', handler: subscribe },
  { method: 'POST', path: '/api/push/unsub', handler: subscribe },
  {
    method: 'POST',
    path: '/api/push/inbox',
    handler: async ({ req, env }) => {
      const b = await body<{ endpoint: string }>(req)
      if (!okEndpoint(b.endpoint)) return json({ msgs: [] })
      return json({ msgs: await takeInbox(env.DB, b.endpoint) })
    },
  },
]
