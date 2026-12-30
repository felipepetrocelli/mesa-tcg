import type { GameId } from '../../shared/games.ts'
import type { Meetup, MeetupMode } from '../../shared/meetups.ts'
import type { Db } from './open.ts'

/** Agenda de partidas entre amigos. Nasceu depois da mudança para o Supabase, então não tem caminho no KV. */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('a agenda precisa do banco de dados novo.')
  return db.sql
}
type Result = { meetup: Meetup; error?: undefined } | { meetup?: undefined; error: string }

/** `error` vazio: código já usado, tente outro. */
export const addMeetup = (db: Db, id: string, host: string, guest: string, mode: MeetupMode, at: number, game: GameId) =>
  sql(db)<Result>('meetup_add', { p_id: id, p_host: host, p_guest: guest, p_mode: mode, p_at: at, p_game: game })
export const listMeetups = (db: Db, user: string) => sql(db)<Meetup[]>('meetup_list', { p_name: user })
/** null: o horário mudou, foi desmarcada ou não é essa conta quem responde. */
export const acceptMeetup = (db: Db, id: string, user: string, at: number) => sql(db)<Meetup | null>('meetup_accept', { p_id: id, p_name: user, p_at: at })
export const moveMeetup = (db: Db, id: string, user: string, at: number) => sql(db)<Result>('meetup_move', { p_id: id, p_name: user, p_at: at })
/** Devolve a partida como estava; null: já não existia. */
export const removeMeetup = (db: Db, id: string, user: string) => sql(db)<Meetup | null>('meetup_remove', { p_id: id, p_name: user })
/** null: fora do horário, sem resposta ou desmarcada. */
export const enterMeetup = (db: Db, id: string, user: string) => sql(db)<(Meetup & { host: boolean; call: boolean }) | null>('meetup_enter', { p_id: id, p_name: user })

/** Lembrete vencido para uma pessoa. `start`: está na hora (senão, faltam 30 minutos ou menos). */
export type Reminder = { to: string; with: string; at: number; id: string; start: boolean; game?: GameId }
export const dueReminders = async (db: Db) => (db.sql ? db.sql<Reminder[]>('meetup_due', {}) : [])
