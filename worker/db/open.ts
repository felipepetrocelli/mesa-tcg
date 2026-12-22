import type { Env, KV } from '../core/env.ts'
import { K } from './keys.ts'
import { supabase, type Sql } from './sql.ts'

/**
 * Onde ficam os dados permanentes (contas, perfis, ranking, decks, amigos, feedback):
 *   sem valor em db:mode   → KV (antes da mudança)
 *   "copying:<hora ms>"    → KV só para leitura, enquanto o admin copia para o Supabase
 *   "supabase"             → Supabase; o KV fica só com o temporário (sessões, limites, avisos, replays)
 * As funções de db/*.ts escolhem o caminho por `db.sql`.
 */
export type Db = KV & { sql?: Sql }
export type Mode = { name: 'kv' | 'copying' | 'supabase'; since: number }

/** Mudança de banco em andamento: nada permanente pode ser gravado. Vira resposta 503. */
export class Frozen extends Error {}

const PERMANENT = ['user:', 'profile:', 'decks:', 'dinbox:', 'friends:', 'fb:', 'fbseen:', 'social:', 'ranking', 'champions']

export async function getMode(kv: KV): Promise<Mode> {
  const [name, since] = ((await kv.get(K.dbMode)) ?? 'kv').split(':')
  return { name: name as Mode['name'], since: Number(since ?? 0) }
}

export const sqlFrom = (env: Env): Sql | undefined =>
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY ? supabase(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY) : undefined

/** Só o KV, para as rotinas que mexem nas cópias antigas mesmo com o Supabase ligado. */
export const kvOnly = (db: Db): KV => ({ ...db, sql: undefined }) as KV

export async function openDb(env: Env): Promise<Db> {
  const kv = env.DB
  const mode = await getMode(kv)
  const check = (key: string) => {
    if (mode.name === 'copying' && PERMANENT.some((p) => key.startsWith(p)))
      throw new Frozen('Estamos melhorando o banco de dados. Tente de novo em alguns minutos.')
  }
  const db: Db = {
    get: (key) => kv.get(key),
    list: (opts) => kv.list(opts),
    put: async (key, value, opts) => {
      check(key)
      await kv.put(key, value, opts)
    },
    delete: async (key) => {
      check(key)
      await kv.delete(key)
    },
  }
  if (mode.name === 'supabase') {
    db.sql = sqlFrom(env)
    // Nunca volta para o KV sozinho: lá os dados já estão velhos.
    if (!db.sql) throw new Error('falta configurar o banco de dados.')
  }
  return db
}
