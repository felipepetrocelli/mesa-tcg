import type { Look, PhotoStatus, PublicAvatar } from '../../shared/look.ts'
import { K } from './keys.ts'
import type { Db } from './open.ts'

/** Aparência do jogador. Nasceu depois da mudança para o Supabase: no KV fica só a imagem da foto (photo:<id>). */
const sql = (db: Db) => {
  if (!db.sql) throw new Error('personalizar a mesa precisa do banco de dados novo.')
  return db.sql
}

export type LookRow = Look & { photoId: string | null; status: PhotoStatus | null }
export type PhotoRow = { id: string; user: string; at: number }

export const getLook = (db: Db, user: string) => sql(db)<LookRow | null>('look_get', { p_name: user })
export const saveLook = (db: Db, user: string, look: Look) => sql(db)('look_save', { p_name: user, p_look: look })
export const getAvatars = (db: Db, users: string[]) => sql(db)<Record<string, PublicAvatar>>('avatars_get', { p_names: users })

/** Imagem em base64 (JPEG). */
export const photoData = (db: Db, id: string) => db.get(K.photo(id))
export const isPhotoPublic = (db: Db, id: string) => sql(db)<boolean>('photo_public', { p_id: id })

export async function setPhoto(db: Db, user: string, id: string, data: string, status: 'pending' | 'ok') {
  await db.put(K.photo(id), data)
  const old = await sql(db)<string | null>('photo_set', { p_name: user, p_id: id, p_status: status })
  if (old) await db.delete(K.photo(old))
}
export async function dropPhoto(db: Db, user: string) {
  const old = await sql(db)<string | null>('photo_set', { p_name: user, p_id: null, p_status: null })
  if (old) await db.delete(K.photo(old))
}

export const listPhotos = (db: Db) => sql(db)<{ pending: PhotoRow[]; ok: PhotoRow[] }>('photos_list')
export const photosWaiting = async (db: Db) => (db.sql ? db.sql<number>('photos_waiting') : 0)
/** Conta dona da foto, ou null se ela já trocou de foto. */
export async function decidePhoto(db: Db, id: string, ok: boolean) {
  const user = await sql(db)<string | null>('photo_decide', { p_id: id, p_ok: ok })
  if (user && !ok) await db.delete(K.photo(id))
  return user
}
