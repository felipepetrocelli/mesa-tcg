/** Supabase de mentira: Postgres de verdade em memória (PGlite) com as migrações do projeto, atrás do mesmo endereço HTTP. */
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const DIR = new URL('../../supabase/migrations/', import.meta.url)
export const SUPABASE = { SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEY: 'sb_secret_teste' }

export async function startSupabase() {
  const pg = await PGlite.create()
  // Papéis e permissões padrão que o Supabase já traz prontos.
  await pg.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`)
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.sql')).sort()) await pg.exec(readFileSync(new URL(f, DIR), 'utf8'))

  const real = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = String(input)
    if (!url.startsWith(SUPABASE.SUPABASE_URL)) return real(input, init)
    if (new Headers(init?.headers).get('apikey') !== SUPABASE.SUPABASE_SECRET_KEY) return new Response('{}', { status: 401 })
    const fn = url.split('/rest/v1/rpc/')[1]
    const args = JSON.parse(String(init?.body)) as Record<string, unknown>
    const names = Object.keys(args)
    try {
      const rows = await pg.transaction(async (tx) => {
        await tx.exec('set local role service_role')
        const types = await tx.query<{ t: Record<string, string> }>(
          `select coalesce(json_object_agg(n, format_type(t, null)), '{}') as t from pg_proc, unnest(proargnames, proargtypes::oid[]) as a (n, t) where proname = $1`, [fn])
        const vals = names.map((n) => (/^json/.test(types.rows[0].t[n]) ? JSON.stringify(args[n]) : args[n] === null ? null : String(args[n])))
        // Tudo entra como texto e é convertido no banco, como faz a API do Supabase.
        return (await tx.query<{ r: string | null }>(`select to_json(public.${fn}(${names.map((n, i) => `${n} => $${i + 1}::text::${types.rows[0].t[n]}`).join(', ')}))::text as r`, vals)).rows
      })
      return new Response(rows[0]?.r ?? 'null')
    } catch (e) {
      const { code, message } = e as { code?: string; message: string }
      return new Response(JSON.stringify({ code, message }), { status: 400 })
    }
  }
  return { pg, stop: async () => { globalThis.fetch = real; await pg.close() } }
}
