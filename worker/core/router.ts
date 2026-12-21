import type { Env } from './env.ts'

/** Contexto de cada pedido: o que as rotas precisam. */
export type Ctx = { req: Request; env: Env; path: string; origin: string; params: string[] }
/** Rota já com a conta logada. */
export type AuthCtx = Ctx & { user: string }
type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | '*'
export type Route<C> = { method: Method; path: string | RegExp; handler: (c: C) => Promise<Response> | Response }

/** Acha a primeira rota que bate com método e caminho; devolve null se nenhuma bater. */
export function match<C extends Ctx>(routes: Route<C>[], c: Omit<C, 'params'>): Promise<Response> | Response | null {
  for (const r of routes) {
    if (r.method !== '*' && r.method !== c.req.method) continue
    if (typeof r.path === 'string') {
      if (r.path === c.path) return r.handler({ ...c, params: [] } as unknown as C)
    } else {
      const m = c.path.match(r.path)
      if (m) return r.handler({ ...c, params: m.slice(1) } as unknown as C)
    }
  }
  return null
}
