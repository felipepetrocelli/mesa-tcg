import type { LessonLog } from '../../shared/lessons.ts'
import type { Db } from './open.ts'

/** Junta o progresso das aulas do navegador ao da conta e devolve o resultado. Nasceu depois da mudança para o Supabase: não tem caminho no KV. */
export function syncLessons(db: Db, user: string, done: LessonLog) {
  if (!db.sql) throw new Error('as aulas na conta precisam do banco de dados novo.')
  return db.sql<LessonLog>('lessons_sync', { p_name: user, p_done: done })
}
