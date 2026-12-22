import type { Env, KV } from '../core/env.ts'
import type { Feedback } from './feedback.ts'
import { K } from './keys.ts'
import { getMode, sqlFrom } from './open.ts'
import type { Sql } from './sql.ts'
import type { Learned } from './learned.ts'
import type { Losses } from './versus.ts'
import { getJson } from './store.ts'

/**
 * Cópia do KV para o Supabase, em passos pequenos (o Worker tem limite de operações por pedido).
 * O KV não é alterado: até o último passo de cada parte dá para cancelar sem perder nada.
 * São duas partes (veja db/open.ts); a segunda só começa com a primeira ligada.
 */
const PART1 = ['accounts', 'social', 'seasons', 'feedback', 'finish'] as const
const PART2 = ['goals', 'collections', 'versus', 'learned', 'finish2'] as const
type Phase = (typeof PART1)[number] | (typeof PART2)[number]
export const isPhase = (p: string): p is Phase => [...PART1, ...PART2].some((x) => x === p)
export type Step = { phase: Phase; cursor?: string }
export type Summary = Record<'live' | 'live2', boolean> & Record<'accounts' | 'decks' | 'friendships' | 'feedback' | 'goals' | 'collections' | 'versus' | 'fixes', number>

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
  const first: Phase = mode.name === 'kv' || mode.name === 'copying' ? PART1[0] : PART2[0]
  return { configured: !!sql, mode: mode.name, first, wait: mode.since ? Math.max(0, mode.since + SETTLE_MS - Date.now()) : 0, summary: sql ? await sql<Summary>('db_summary') : null }
}

export async function start(env: Env) {
  const mode = await getMode(env.DB)
  if (mode.name === 'supabase2') throw new Error('o site já usa o Supabase.')
  const first = mode.name === 'kv' || mode.name === 'copying'
  await need(env)(first ? 'import_guard' : 'import2_guard')
  if (mode.name === 'kv' || mode.name === 'supabase') await env.DB.put(K.dbMode, `${first ? 'copying' : 'copying2'}:${Date.now()}`)
}

export async function cancel(env: Env) {
  const { live, live2 } = await need(env)<Summary>('db_summary')
  const mode = (await getMode(env.DB)).name
  if (mode === 'copying' && !live) await env.DB.delete(K.dbMode)
  else if (mode === 'copying2' && !live2) await env.DB.put(K.dbMode, 'supabase')
  else throw new Error('não há cópia para cancelar.')
}

async function page(kv: KV, prefix: string, cursor?: string) {
  const r = await kv.list({ prefix, limit: PAGE, cursor })
  return { names: r.keys.map((k) => k.name), next: r.list_complete ? undefined : r.cursor }
}
/** O que vem depois do prefixo, em todas as chaves dele. */
async function namesOf(kv: KV, prefix: string) {
  const out: string[] = []
  let cursor: string | undefined
  do {
    const r = await kv.list({ prefix, cursor })
    out.push(...r.keys.map((k) => k.name.slice(prefix.length)))
    cursor = r.list_complete ? undefined : r.cursor
  } while (cursor)
  return out
}

/** Roda um passo e devolve o próximo (null = terminou e o Supabase está ligado). */
export async function run(env: Env, step: Step): Promise<Step | null> {
  const kv = env.DB
  const sql = need(env)
  const mode = await getMode(kv)
  if (mode.name !== (PART1.some((p) => p === step.phase) ? 'copying' : 'copying2')) throw new Error('a cópia não foi iniciada.')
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
  if (step.phase === 'goals' || step.phase === 'collections') {
    if (step.phase === 'goals' && !step.cursor) await sql('import2_reset')
    const prefix = step.phase === 'goals' ? K.goals('') : K.collection('')
    const { names, next } = await page(kv, prefix, step.cursor)
    const rows = await Promise.all(names.map(async (key) => ({ user: key.slice(prefix.length), data: await getJson(kv, key, null) })))
    await sql(step.phase === 'goals' ? 'import_goals' : 'import_collections', { p_rows: rows.filter((r) => r.data) })
    return then(next, step.phase === 'goals' ? 'collections' : 'versus')
  }
  if (step.phase === 'versus') {
    const { names, next } = await page(kv, K.versusPrefix, step.cursor)
    const rows = await Promise.all(
      names.map(async (key) => {
        const [loser, winner] = key.slice(K.versusPrefix.length).split(':')
        return { loser, winner, ...(await getJson<Losses>(kv, key, { n: 0, last: [] })) }
      }),
    )
    await sql('import_versus', { p_rows: rows })
    return then(next, 'learned')
  }
  if (step.phase === 'learned') {
    await sql('import_card_fixes', { p_rows: await getJson<Learned[]>(kv, K.learned, []) })
    return { phase: 'finish2' }
  }
  if (step.phase === 'finish2') {
    if (!(await sql<Summary>('db_summary')).live2) {
      const [goals, collections, versus, learned] = await Promise.all([namesOf(kv, K.goals('')), namesOf(kv, K.collection('')), namesOf(kv, K.versusPrefix), getJson<Learned[]>(kv, K.learned, [])])
      await sql('import2_finish', { p_goals: goals, p_collections: collections, p_versus: versus.map((x) => x.split(':')), p_fixes: new Set(learned.map((r) => r.f)).size })
    }
    await kv.put(K.dbMode, 'supabase2')
    return null
  }
  // Se o último passo caiu entre ligar o banco e gravar o modo, só falta gravar o modo.
  if (!(await sql<Summary>('db_summary')).live) await sql('import_finish', { p_accounts: (await namesOf(kv, K.user(''))).length })
  await kv.put(K.dbMode, 'supabase')
  return null
}
