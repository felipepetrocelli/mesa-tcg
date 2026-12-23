import type { Challenge, ChallengePlay, ChallengeSummary } from '../../shared/challenge.ts'
import type { DailyEvent, Puzzle } from '../../shared/daily.ts'
import type { Db } from './open.ts'

/** Desafios entre amigos. Nasceram depois da mudança para o Supabase, então não têm caminho no KV. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('os desafios entre amigos precisam do banco de dados novo.')
  return db.sql
}

/** null: criado; '': código já usado; senão, a mensagem para o jogador. */
export const createChallenge = (db: Db, code: string, author: string, title: string, board: Puzzle) =>
  sql(db)<string | null>('challenge_create', { p_code: code, p_author: author, p_title: title, p_board: board })
/** Quem recebeu agora: só amigos que ainda não tinham o desafio. */
export const sendChallenge = (db: Db, code: string, by: string, to: string[]) => sql(db)<string[]>('challenge_send', { p_code: code, p_by: by, p_to: to })
/** null: não existe, ou há bloqueio entre os dois. */
export const getChallenge = (db: Db, code: string, user: string | null) => sql(db)<Challenge | null>('challenge_get', { p_code: code, p_name: user })
export const listChallenges = (db: Db, user: string) => sql(db)<ChallengeSummary[]>('challenge_list', { p_name: user })
/** first: acabou de resolver. null: não existe ou é da própria pessoa. */
export const challengeEvent = (db: Db, code: string, user: string, kind: DailyEvent, tries: number) =>
  sql(db)<{ play: ChallengePlay; first: boolean; author: string; title: string } | null>('challenge_event', { p_code: code, p_name: user, p_kind: kind, p_tries: tries })
export const removeChallenge = (db: Db, code: string, user: string) => sql(db)<boolean>('challenge_remove', { p_code: code, p_name: user })
