import { emptyGoals, type GoalState } from '../../shared/goals.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'
import { getJson, putJson } from './store.ts'

/** Campos criados depois entram com o valor inicial. */
export const getGoals = async (db: Db, user: string): Promise<GoalState> => ({
  ...emptyGoals(),
  ...(db.sql2 ? await db.sql2<Partial<GoalState> | null>('goals_get', { p_name: user }) : await getJson<Partial<GoalState>>(db, K.goals(user), {})),
})
export const saveGoals = (db: Db, user: string, s: GoalState): Promise<unknown> =>
  db.sql2 ? db.sql2('goals_save', { p_name: user, p_state: s }) : putJson(db, K.goals(user), s)
