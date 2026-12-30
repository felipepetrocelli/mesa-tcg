import type { Note } from '../../shared/notes.ts'
import type { Db } from './open.ts'

/** Grava as anotações que mudaram e devolve todas as da conta. Nasceu depois da mudança para o Supabase: não tem caminho no KV. */
export function syncNotes(db: Db, user: string, rows: Note[]) {
  if (!db.sql) throw new Error('as anotações na conta precisam do banco de dados novo.')
  return db.sql<Note[]>('notes_sync', { p_name: user, p_rows: rows })
}
