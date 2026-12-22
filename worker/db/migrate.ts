import type { Env, KV } from '../core/env.ts'
import type { Feedback } from './feedback.ts'
import { K } from './keys.ts'
import { getMode, sqlFrom } from './open.ts'
import type { Sql } from './sql.ts'
import { getJson } from './store.ts'

/**
 * Cópia do KV para o Supabase, em passos pequenos (o Worker tem limite de operações por pedido).
 * O KV não é alterado: até o último passo dá para cancelar sem perder nada.
 */
export type Step = { phase: 'accounts' | 'social' | 'seasons' | 'feedback' | 'finish'; cursor?: string }
export type Summary = { live: boolean; accounts: number; decks: number; friendships: number; feedback: number }

/** Uma gravação no KV pode levar 60 s para valer em todo lugar. Só copia depois disso. */
export const SETTLE_MS = 65_000
const PAGE = 40

function need(env: Env): Sql {
  const sql = sqlFrom(env)
  if (!sql) throw new Error('falta a chave do Supabase na Cloudflare.')
  return sql
}

export async function status(env: Env) {
  const mode = await getMode(env.DB)
  const sql = sqlFrom(env)
  return { configured: !!sql, mode: mode.name, wait: mode.name === 'copying' ? Math.max(0, mode.since + SETTLE_MS - Date.now()) : 0, summary: sql ? await sql<Summary>('db_summary') : null }
}

export async function start(env: Env) {
  const mode = await getMode(env.DB)
  if (mode.name === 'supabase') throw new Error('o site já usa o Supabase.')
  await need(env)('import_guard')
  if (mode.name === 'kv') await env.DB.put(K.dbMode, `copying:${Date.now()}`)
}

export async function cancel(env: Env) {
  const live = (await need(env)<Summary>('db_summary')).live
  if ((await getMode(env.DB)).name !== 'copying' || live) throw new Error('não há cópia para cancelar.')
  await env.DB.delete(K.dbMode)
}

async function page(kv: KV, prefix: string, cursor?: string) {
  const r = await kv.list({ prefix, limit: PAGE, cursor })
  return { names: r.keys.map((k) => k.name), next: r.list_complete ? undefined : r.cursor }
}
async function countAccounts(kv: KV) {
  let n = 0
  let cursor: string | undefined
  do {
    const r = await kv.list({ prefix: K.user(''), cursor })
    n += r.keys.length
    cursor = r.list_complete ? undefined : r.cursor
  } while (cursor)
  return n
}

/** Roda um passo e devolve o próximo (null = terminou e o Supabase está ligado). */
export async function run(env: Env, step: Step): Promise<Step | null> {
  const kv = env.DB
  const sql = need(env)
  const mode = await getMode(kv)
  if (mode.name !== 'copying') throw new Error('a cópia não foi iniciada.')
  if (Date.now() < mode.since + SETTLE_MS) throw new Error('espere um minuto antes de copiar.')
  const then = (cursor: string | undefined, next: Step['phase']): Step => (cursor ? { phase: step.phase, cursor } : { phase: next })

  if (step.phase === 'accounts') {
    if (!step.cursor) await sql('import_reset')
    const { names, next } = await page(kv, K.user(''), step.cursor)
    const rows = await Promise.all(
      names.map(async (key) => {
        const u = key.slice(K.user('').length)
        const [user, profile, decks, seen] = await Promise.all([getJson(kv, key, null), getJson(kv, K.profile(u), null), getJson(kv, K.decks(u), []), kv.get(K.feedbackSeen(u))])
        return { user, profile, decks, feedbackSeen: seen ? Number(seen) : null }
      }),
    )
    await sql('import_accounts', { p_rows: rows })
    return then(next, 'social')
  }
  if (step.phase === 'social') {
    const { names, next } = await page(kv, K.user(''), step.cursor)
    const rows = await Promise.all(
      names.map(async (key) => {
        const user = key.slice(K.user('').length)
        const [friends, inbox] = await Promise.all([getJson(kv, K.friends(user), []), getJson(kv, K.deckInbox(user), [])])
        return { user, friends, inbox }
      }),
    )
    await sql('import_social', { p_rows: rows })
    return then(next, 'seasons')
  }
  if (step.phase === 'seasons') {
    const { names, next } = await page(kv, K.seasonRanking(''), step.cursor)
    for (const key of names) await sql('import_season', { p_season: key.slice(K.seasonRanking('').length), p_rows: await getJson(kv, key, []) })
    return then(next, 'feedback')
  }
  if (step.phase === 'feedback') {
    const { names, next } = await page(kv, K.feedbackPrefix, step.cursor)
    const rows = await Promise.all(names.map((key) => getJson<Feedback | null>(kv, key, null)))
    await sql('import_feedback', { p_rows: rows.filter(Boolean) })
    return then(next, 'finish')
  }
  // Se o último passo caiu entre ligar o banco e gravar o modo, só falta gravar o modo.
  if (!(await sql<Summary>('db_summary')).live) await sql('import_finish', { p_accounts: await countAccounts(kv) })
  await kv.put(K.dbMode, 'supabase')
  return null
}
