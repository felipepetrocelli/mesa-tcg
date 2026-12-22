import type { Env } from '../core/env.ts'
import { K } from '../db/keys.ts'
import type { Sql } from '../db/sql.ts'
import { getJson, putJson } from '../db/store.ts'
import { sendPush } from './push.ts'

/**
 * Backup diário do Supabase (o plano gratuito não tem). A cópia fica no KV da Cloudflare, que é privado e de outra empresa:
 * se o Supabase tiver problema, os dados continuam lá. Contém resumos de senha: nunca devolva o conteúdo por uma rota.
 */
export const KEEP_DAYS = 14
const TTL = KEEP_DAYS * 86400
/** O KV aceita até 25 MB por valor. */
const MAX_BYTES = 24_000_000

/** Último backup automático ou manual, para o painel do admin. */
export type BackupInfo = { at: number; ok: boolean; error?: string }
export type Backup = { id: string; at: number; kind: 'diario' | 'manual' | 'antes' }

function need(env: Env): Sql {
  if (!env.DB.sql2) throw new Error('o backup só funciona depois que tudo estiver no Supabase.')
  return env.DB.sql2
}

export async function createBackup(env: Env, kind: Backup['kind']): Promise<Backup> {
  const data = await need(env).text('backup_dump')
  if (!data.startsWith('{')) throw new Error('o banco devolveu uma cópia vazia.')
  if (new Blob([data]).size > MAX_BYTES) throw new Error('os dados passaram do tamanho máximo do backup (24 MB).')
  const at = Date.now()
  const id = `${at}:${kind}`
  await env.DB.put(K.backup(id), data, { expirationTtl: TTL })
  await putJson(env.DB, K.backupInfo, { at, ok: true } satisfies BackupInfo)
  return { id, at, kind }
}

export async function listBackups(env: Env) {
  const { keys } = await env.DB.list({ prefix: K.backup('') })
  const list = keys.map((k): Backup => {
    const id = k.name.slice(K.backup('').length)
    const [at, kind] = id.split(':')
    return { id, at: Number(at), kind: kind as Backup['kind'] }
  })
  return { ready: !!env.DB.sql2, days: KEEP_DAYS, info: await getJson<BackupInfo | null>(env.DB, K.backupInfo, null), list: list.sort((a, b) => b.at - a.at) }
}

/** Volta o banco inteiro para a cópia. Antes guarda o estado atual, para dar para desfazer. */
export async function restoreBackup(env: Env, id: string) {
  const sql = need(env)
  const data = await env.DB.get(K.backup(id))
  if (!data) throw new Error('essa cópia não existe mais.')
  await createBackup(env, 'antes')
  await sql.text('backup_restore', `{"p_data":${data}}`)
  // Quem apagou a conta depois da cópia não pode voltar.
  const { keys } = await env.DB.list({ prefix: K.erased('') })
  for (const { name } of keys) if (Number(await env.DB.get(name)) > Number(id.split(':')[0])) await sql('account_delete', { p_name: name.slice(K.erased('').length) })
}

/** Rotina diária: apaga o que venceu e guarda a cópia. Se falhar, avisa os admins no aparelho. */
export async function daily(open: () => Promise<Env>, raw: Env, origin: string) {
  try {
    const env = await open()
    await env.DB.sql?.('daily_cleanup')
    if (env.DB.sql2) await createBackup(env, 'diario')
  } catch (e) {
    const error = (e as Error).message
    await putJson(raw.DB, K.backupInfo, { at: Date.now(), ok: false, error } satisfies BackupInfo)
    const admins = (raw.ADMINS ?? '').split(',').map((x) => `user:${x.trim().toLowerCase()}`)
    await sendPush(raw.DB, admins, { title: 'O backup de hoje falhou', body: `Veja em Bugs e sugestões, Banco de dados. Motivo: ${error}`, url: '/', tag: 'backup' }, origin)
  }
}
