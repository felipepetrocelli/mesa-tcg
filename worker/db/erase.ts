import type { Block } from '../../shared/reports.ts'
import type { Env, KV } from '../core/env.ts'
import { forgetRanked } from '../durable/ranked.ts'
import { forgetSeen } from '../durable/stats.ts'
import { KEEP_DAYS } from '../services/backup.ts'
import { listFeedback, saveFeedback } from './feedback.ts'
import { forgetHighlights } from './highlights.ts'
import { K } from './keys.ts'
import { dropPhoto } from './looks.ts'
import { kvOnly } from './open.ts'
import type { Champ, RankRow } from './profiles.ts'
import { getJson, putJson } from './store.ts'
import { dropAllSessions, type User } from './users.ts'
import { forgetVersus } from './versus.ts'

/** Teto de listas de amigos conferidas: o Worker aceita no máximo 1000 operações de KV por pedido. */
const MAX_FRIEND_LISTS = 400

/** Tudo o que é guardado só para a conta, uma chave por conta. Dado novo da conta ⇒ acrescente aqui (no Supabase, `on delete cascade` já resolve). */
const accountKeys = (u: string) => [K.decks(u), K.collection(u), K.deckInbox(u), K.friends(u), K.blocks(u), K.profile(u), K.goals(u), K.feedbackSeen(u), K.loginFails(u), K.resetCode(u), K.pushUser(u), K.rate('invrate', u), K.rate('dsrate', u), K.rate('lgrate', u), K.rate('phrate', u), K.rate('hlrate', u), K.rate('mtrate', u), K.rate('grrate', u), K.rate('chrate', u)]

async function keysWith(db: KV, prefix: string, max: number) {
  const out: string[] = []
  let cursor: string | undefined
  do {
    const r = await db.list({ prefix, cursor })
    out.push(...r.keys.map((k) => k.name))
    cursor = r.list_complete ? undefined : r.cursor
  } while (cursor && out.length < max)
  return out.slice(0, max)
}

/** Tira a conta das listas que juntam várias: rankings, campeões e listas de amigos e de bloqueados dos outros. */
async function leaveSharedLists(db: KV, user: string) {
  for (const key of [K.ranking, ...(await keysWith(db, K.seasonRanking(''), 100))]) {
    const list = await getJson<RankRow[]>(db, key, [])
    if (list.some((r) => r.user === user)) await putJson(db, key, list.filter((r) => r.user !== user))
  }
  const champs = await getJson<Champ[]>(db, K.champions, [])
  if (champs.some((c) => c.top.some((r) => r.user === user)))
    await putJson(db, K.champions, champs.map((c) => ({ ...c, top: c.top.filter((r) => r.user !== user) })))
  await Promise.all(
    (await keysWith(db, K.blocks(''), MAX_FRIEND_LISTS)).map(async (key) => {
      const list = await getJson<Block[]>(db, key, [])
      if (list.some((b) => b.user === user)) await putJson(db, key, list.filter((b) => b.user !== user))
    }),
  )
  await Promise.all(
    (await keysWith(db, K.friends(''), MAX_FRIEND_LISTS)).map(async (key) => {
      const list = await getJson<string[]>(db, key, [])
      if (list.includes(user)) await putJson(db, key, list.filter((x) => x !== user))
    }),
  )
}

/**
 * Apaga a conta de vez. As sessões caem primeiro (outra aba aberta não salva nada de volta) e o cadastro
 * sai por último: se algo falhar no meio, a pessoa ainda consegue entrar e tentar de novo.
 */
export async function eraseAccount(env: Env, u: User) {
  // O KV é limpo mesmo com o Supabase ligado: lá fica a cópia de antes da mudança.
  const db = kvOnly(env.DB)
  await dropAllSessions(db, u.name)
  await leaveSharedLists(db, u.name)
  await forgetVersus(db, u.name)
  // As mensagens de bugs e sugestões ficam, sem dizer de quem são.
  await Promise.all(
    (await listFeedback(db))
      .filter((f) => f.user === u.name || f.reported === u.name)
      .map((f) => saveFeedback(db, f.user === u.name ? { ...f, user: null, contact: '' } : { ...f, reported: null })),
  )
  await forgetHighlights(env.DB, u.name)
  await forgetSeen(env, u.name)
  await forgetRanked(env, u.name)
  await Promise.all(accountKeys(u.name).map((k) => db.delete(k)))
  await Promise.all(Object.entries(u.social ?? {}).map(([provider, sub]) => db.delete(K.social(provider, sub))))
  await db.delete(K.user(u.name))
  // Antes de apagar: se um backup for restaurado depois, a conta não volta.
  await db.put(K.erased(u.name), String(Date.now()), { expirationTtl: KEEP_DAYS * 86400 })
  // A imagem fica no KV: sai antes da linha que diz qual é.
  if (env.DB.sql) await dropPhoto(env.DB, u.name)
  await env.DB.sql?.('account_delete', { p_name: u.name })
}
