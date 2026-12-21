import type { KV } from '../core/env.ts'

/** Lê um JSON do KV (ou o valor padrão). */
export async function getJson<T>(db: KV, key: string, fallback: T): Promise<T> {
  const raw = await db.get(key)
  return raw ? (JSON.parse(raw) as T) : fallback
}
export const putJson = (db: KV, key: string, value: unknown, ttl?: number) =>
  db.put(key, JSON.stringify(value), ttl ? { expirationTtl: ttl } : undefined)

/** Limite simples por hora: devolve false se já passou de `max`. */
export async function rateLimit(db: KV, key: string, max: number, ttl = 3600) {
  const n = Number((await db.get(key)) ?? 0)
  if (n >= max) return false
  await db.put(key, String(n + 1), { expirationTtl: ttl })
  return true
}
