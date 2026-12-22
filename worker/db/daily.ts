import type { DailyAccount, DailyEvent, DailyPlay, DailyRanking } from '../../shared/daily.ts'
import type { Db } from './open.ts'

/** Desafio do dia na conta. Nasceu depois da mudança para o Supabase, então não tem caminho no KV. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('o desafio na conta precisa do banco de dados novo.')
  return db.sql
}

/** Junta o progresso do navegador ao da conta e devolve o resultado. */
export const syncDaily = (db: Db, user: string, n: number, play: Pick<DailyPlay, 'tries' | 'hint' | 'seen'> | null, days: number[]) =>
  sql(db)<DailyAccount>('daily_sync', { p_name: user, p_n: n, p_play: play, p_days: days })
export const dailyEvent = (db: Db, user: string, n: number, kind: DailyEvent, tries: number) =>
  sql(db)<DailyAccount>('daily_event', { p_name: user, p_n: n, p_kind: kind, p_tries: tries })
export const dailyRank = (db: Db, n: number, user: string | null, friends: boolean) =>
  sql(db)<DailyRanking>('daily_rank', { p_n: n, p_name: user, p_friends: friends })
