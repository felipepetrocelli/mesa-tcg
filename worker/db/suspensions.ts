import type { Suspension, SuspensionRow } from '../../shared/reports.ts'
import type { Db } from './open.ts'

/** Jogadores suspensos pelo admin. Nasceram depois da mudança para o Supabase, então não têm caminho no KV. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('as suspensões precisam do banco de dados novo.')
  return db.sql
}

/** Suspensão que vale agora para a conta ou o navegador. Se o banco falhar, deixa passar: uma falha não pode parar o jogo de todo mundo. */
export const getSuspension = async (db: Db, user: string | null, browser: string | null = null): Promise<Suspension | null> =>
  db.sql && (user || browser)
    ? db.sql<Suspension | null>('suspension_check', { p_name: user, p_browser: browser }).catch((e: Error) => {
        console.error(`Suspensão: ${e.message}`)
        return null
      })
    : null

export const addSuspension = (db: Db, row: { id: string; user: string | null; browser: string | null; name: string; reason: string; at: number; until: number | null }) =>
  sql(db)('suspension_add', { p_row: row })
export const listSuspensions = (db: Db) => sql(db)<SuspensionRow[]>('suspension_list')
export const removeSuspension = (db: Db, id: string) => sql(db)<boolean>('suspension_remove', { p_id: id })
