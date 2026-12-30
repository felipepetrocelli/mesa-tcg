import type { Trades } from '../../shared/trades.ts'
import type { Db } from './open.ts'

/** Trocas entre amigos. Nasceu depois da mudança para o Supabase: não tem caminho no KV. A comparação é feita no banco. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('as trocas precisam do banco de dados novo.')
  return db.sql
}
export const getTrades = (db: Db, user: string) => sql(db)<Trades>('trades_get', { p_name: user })
export const setTrades = (db: Db, user: string, on: boolean) => sql(db)('trades_set', { p_name: user, p_on: on })
