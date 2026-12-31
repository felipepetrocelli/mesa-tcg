import type { Db } from '../db/open.ts'

/** Tipos do ambiente da Cloudflare (bindings do wrangler.jsonc). */
export type KV = {
  get(key: string): Promise<string | null>
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>
  delete(key: string): Promise<void>
  list(opts: { prefix: string; limit?: number; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>
}
export type DONamespace = { idFromName(name: string): unknown; get(id: unknown): { fetch(req: Request): Promise<Response> } }
export type DOState = {
  storage: {
    get<T>(k: string): Promise<T | undefined>
    put(k: string, v: unknown): Promise<void>
    delete(k: string): Promise<boolean>
    /** Alarme: chama alarm() do objeto na hora marcada (ms). Só existe um por objeto. */
    getAlarm(): Promise<number | null>
    setAlarm(at: number): Promise<void>
    list<T>(o: { prefix: string }): Promise<Map<string, T>>
  }
}
export type Env = {
  /** Contas que leem os bugs e sugestões (separadas por vírgula). */
  ADMINS?: string
  /** Login com Google (opcional): sem essas duas variáveis o botão "Entrar com Google" não aparece. */
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  /** API oficial de Riftbound; só existe depois que a Riot aprovar o app (docs/riftbound.md). */
  RIOT_API_KEY?: string
  /** '1' aceita partida com deck digital. Só os testes ligam (worker/test/fakes.ts): em produção fica sem, por causa dos direitos autorais. */
  DIGITAL?: string
  /** Supabase (banco dos dados permanentes): endereço em wrangler.jsonc, chave secreta no painel da Cloudflare. */
  SUPABASE_URL?: string
  SUPABASE_SECRET_KEY?: string
  /** Nas rotas já vem aberto por db/open.ts (com `sql` quando o Supabase está ligado). */
  DB: Db
  ASSETS: { fetch(req: Request): Promise<Response> }
  MATCH: DONamespace
  TOURNEY: DONamespace
  STATS: DONamespace
  RANKED: DONamespace
  /** Cópia das fotos de Yu-Gi-Oh!. */
  PHOTOS: DONamespace
}
