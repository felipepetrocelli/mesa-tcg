/**
 * Supabase (Postgres). O Worker só chama as funções de supabase/migrations pela API HTTP do Supabase
 * (/rest/v1/rpc/<função>), com a chave secreta. As tabelas não são acessadas direto.
 */
export type Sql = {
  <T = null>(fn: string, args?: Record<string, unknown>): Promise<T>
  /** Manda e recebe o JSON como texto, sem abrir: para o backup, que é grande. */
  text(fn: string, json?: string): Promise<string>
}

/** O Postgres não aceita o caractere nulo nem meio emoji (sobra de texto cortado no tamanho máximo). */
const clean = (_: string, v: unknown) => (typeof v === 'string' ? v.replaceAll('\0', '').replace(/\p{Surrogate}/gu, '\uFFFD') : v)

export function supabase(url: string, key: string): Sql {
  const headers: Record<string, string> = { 'content-type': 'application/json', apikey: key }
  // Chave antiga (service_role) é um JWT e vai também no Authorization; a nova (sb_secret_...) só no apikey.
  if (!key.startsWith('sb_')) headers.authorization = `Bearer ${key}`
  const text = async (fn: string, json = '{}', ms = 60_000) => {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: json, signal: AbortSignal.timeout(ms) })
    const text = await r.text()
    if (r.ok) return text
    console.error(`Supabase ${fn}: ${r.status} ${text.slice(0, 500)}`)
    let e: { code?: string; message?: string } = {}
    try {
      e = JSON.parse(text)
    } catch {
      /* erro sem JSON (ex.: projeto pausado) */
    }
    // P0001 = mensagem escrita por nós (raise exception). As outras não ajudam o jogador; na cópia, ajudam o admin a achar o dado com defeito.
    throw new Error(e.message && (e.code === 'P0001' || fn.startsWith('import_')) ? e.message : 'o banco de dados não respondeu. Tente de novo.')
  }
  const call = async <T>(fn: string, args: Record<string, unknown> = {}) => {
    const out = await text(fn, JSON.stringify(args, clean), 10_000)
    return (out ? JSON.parse(out) : null) as T
  }
  return Object.assign(call, { text: (fn: string, json?: string) => text(fn, json) })
}
