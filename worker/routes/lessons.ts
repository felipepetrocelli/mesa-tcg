import { isCardId } from '../../shared/games.ts'
import { DRILLS, type LessonLog } from '../../shared/lessons.ts'
import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { syncLessons } from '../db/lessons.ts'

/** Líderes por pedido (hoje são 20 aulas). */
const MAX_LEADERS = 200

/** Progresso das aulas por líder. Situação feita não se desfaz: juntar é só somar. */
export const authRoutes: Route<AuthCtx>[] = [
  {
    // Guarda o que o navegador tem ({} só para ler) e devolve o da conta.
    method: 'POST',
    path: '/api/lessons',
    handler: async ({ req, env, user }) => {
      const { done } = await body<{ done: Record<string, unknown> }>(req)
      if (!done || typeof done !== 'object' || Array.isArray(done)) return fail('Formato inválido.')
      const log: LessonLog = {}
      for (const [leader, l] of Object.entries(done).slice(0, MAX_LEADERS)) if (isCardId(leader, 'onepiece') && Array.isArray(l)) log[leader] = DRILLS.filter((d) => l.includes(d))
      return json({ done: await syncLessons(env.DB, user, log) })
    },
  },
]
