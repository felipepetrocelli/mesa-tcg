// Site de teste com a API de verdade (worker/) num Postgres em memória. Imprime o endereço quando está pronto.
// Uso: node e2e/api-server.mjs [data ISO do relógio do servidor]
import { serveDist } from './lib.mjs'

const real = Date.now
if (process.argv[2]) {
  const ahead = Date.parse(process.argv[2]) - real()
  Date.now = () => real() + ahead
}
const { makeEnv } = await import('../worker/test/fakes.ts')
const { startSupabase, SUPABASE } = await import('../worker/test/supabase.ts')
await startSupabase()
const t = makeEnv(SUPABASE)
t.DB.data.set('db:mode', 'supabase2')

const site = await serveDist({ api: true, env: t.env })
console.log(site.url)
