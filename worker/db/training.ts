import type { TrainGame } from '../../shared/training.ts'
import type { Db } from './open.ts'

/** Treino de confronto na conta. Nasceu depois da mudança para o Supabase, então não tem caminho no KV. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('o treino na conta precisa do banco de dados novo.')
  return db.sql
}

/** Da mais nova para a mais antiga. */
export const getTraining = (db: Db, user: string) => sql(db)<TrainGame[]>('training_get', { p_name: user })
export const addTraining = (db: Db, user: string, rows: TrainGame[]) => sql(db)('training_add', { p_name: user, p_rows: rows })
/** ids null: apaga todas. */
export const removeTraining = (db: Db, user: string, ids: string[] | null) => sql(db)('training_remove', { p_name: user, p_ids: ids })
