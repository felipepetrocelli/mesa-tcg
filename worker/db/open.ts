import type { Env, KV } from '../core/env.ts'
import { K } from './keys.ts'
import { supabase, type Sql } from './sql.ts'

/**
 * Onde ficam os dados permanentes. A mudança do KV para o Supabase tem duas partes:
 *   1. contas, perfis, ranking, decks, amigos, feedback → as funções de db/*.ts escolhem o caminho por `db.sql`
 *   2. conquistas, coleção, placar entre amigos, correções do reconhecimento → `db.sql2`
 * Valor de db:mode:
 *   nada                  → tudo no KV (antes da mudança)
 *   "copying:<hora ms>"   → parte 1 só para leitura, enquanto o admin copia
 *   "supabase"            → parte 1 no Supabase, parte 2 no KV
 *   "copying2:<hora ms>"  → igual, com a parte 2 só para leitura
 *   "supabase2"           → tudo no Supabase; o KV fica só com o temporário (sessões, limites, avisos, replays)
 */
export type Db = KV & { sql?: Sql; sql2?: Sql }
export type Mode = { name: 'kv' | 'copying' | 'supabase' | 'copying2' | 'supabase2'; since: number }

/** Mudança de banco em andamento: nada permanente pode ser gravado. Vira resposta 503. */
export class Frozen extends Error {}

const FROZEN: Partial<Record<Mode['name'], string[]>> = {
  copying: ['user:', 'profile:', 'decks:', 'dinbox:', 'friends:', 'fb:', 'fbseen:', 'social:', 'ranking', 'champions'],
  copying2: ['goals:', 'coll:', 'versus:', 'learned:'],
}

export async function getMode(kv: KV): Promise<Mode> {
  const [name, since] = ((await kv.get(K.dbMode)) ?? 'kv').split(':')
  return { name: name as Mode['name'], since: Number(since ?? 0) }
}

export const sqlFrom = (env: Env): Sql | undefined =>
  env.SUPABASE_URL && env.SUPABASE_SECRET_KEY ? supabase(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY) : undefined

/** Só o KV, para as rotinas que mexem nas cópias antigas mesmo com o Supabase ligado. */
export const kvOnly = (db: Db): KV => ({ ...db, sql: undefined, sql2: undefined }) as KV

export async function openDb(env: Env): Promise<Db> {
  const kv = env.DB
  const mode = await getMode(kv)
  const check = (key: string) => {
    if (FROZEN[mode.name]?.some((p) => key.startsWith(p)))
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
  if (mode.name === 'supabase' || mode.name === 'copying2' || mode.name === 'supabase2') {
    db.sql = sqlFrom(env)
    // Nunca volta para o KV sozinho: lá os dados já estão velhos.
    if (!db.sql) throw new Error('falta configurar o banco de dados.')
    if (mode.name === 'supabase2') db.sql2 = db.sql
  }
  return db
}
