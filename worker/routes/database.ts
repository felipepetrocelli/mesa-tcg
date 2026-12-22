import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { cancel, isPhase, run, start, status, type Step } from '../db/migrate.ts'
import { isAdmin } from '../db/users.ts'
import { createBackup, listBackups, restoreBackup } from '../services/backup.ts'

/** Admin: mudança do banco de dados do KV para o Supabase (aba "Banco de dados"). */
async function database({ req, env, user }: AuthCtx) {
  if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
  if (req.method === 'GET') return json(await status(env))
  const b = await body<{ action: string; step: Step }>(req)
  if (b.action === 'start') await start(env)
  else if (b.action === 'cancel') await cancel(env)
  else if (b.action === 'run' && b.step && isPhase(b.step.phase)) return json({ next: await run(env, b.step) })
  else return fail('Pedido inválido.')
  return json(await status(env))
}

/** Admin: cópias diárias do banco. O conteúdo nunca sai por aqui, só a lista. */
async function backup({ req, env, user }: AuthCtx) {
  if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
  if (req.method === 'GET') return json(await listBackups(env))
  const b = await body<{ action: string; id: string }>(req)
  if (b.action === 'create') await createBackup(env, 'manual')
  else if (b.action === 'restore' && typeof b.id === 'string') await restoreBackup(env, b.id)
  else return fail('Pedido inválido.')
  return json(await listBackups(env))
}

export const authRoutes: Route<AuthCtx>[] = [
  { method: '*', path: '/api/admin/db', handler: database },
  { method: '*', path: '/api/admin/backup', handler: backup },
]
