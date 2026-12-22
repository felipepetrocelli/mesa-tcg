import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { cancel, run, start, status, type Step } from '../db/migrate.ts'
import { isAdmin } from '../db/users.ts'

const PHASES = new Set(['accounts', 'social', 'seasons', 'feedback', 'finish'])

/** Admin: mudança do banco de dados do KV para o Supabase (aba "Banco de dados"). */
async function database({ req, env, user }: AuthCtx) {
  if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
  if (req.method === 'GET') return json(await status(env))
  const b = await body<{ action: string; step: Step }>(req)
  if (b.action === 'start') await start(env)
  else if (b.action === 'cancel') await cancel(env)
  else if (b.action === 'run' && b.step && PHASES.has(b.step.phase)) return json({ next: await run(env, b.step) })
  else return fail('Pedido inválido.')
  return json(await status(env))
}

export const authRoutes: Route<AuthCtx>[] = [{ method: '*', path: '/api/admin/db', handler: database }]
