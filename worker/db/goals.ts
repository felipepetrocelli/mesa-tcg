import type { KV } from '../core/env.ts'
import { emptyGoals, type GoalState } from '../../shared/goals.ts'
import { K } from './keys.ts'
import { getJson, putJson } from './store.ts'

/** Campos criados depois entram com o valor inicial. */
export const getGoals = async (db: KV, user: string): Promise<GoalState> => ({ ...emptyGoals(), ...(await getJson<Partial<GoalState>>(db, K.goals(user), {})) })
export const saveGoals = (db: KV, user: string, s: GoalState) => putJson(db, K.goals(user), s)
