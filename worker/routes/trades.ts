import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { getTrades, setTrades } from '../db/trades.ts'
import { notSuspended } from './safety.ts'

const turnOn = notSuspended(async ({ env, user }) => {
  await setTrades(env.DB, user, true)
  return json(await getTrades(env.DB, user))
})

/** Trocas entre amigos. Vem desligada; só compara quem ligou, dos dois lados. */
export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/trades', handler: async ({ env, user }) => json(await getTrades(env.DB, user)) },
  {
    method: 'PUT',
    path: '/api/trades',
    handler: async (c) => {
      const { on } = await body<{ on: unknown }>(c.req)
      if (typeof on !== 'boolean') return fail('Formato inválido.')
      if (on) return turnOn(c)
      // Desligar vale sempre, até para conta suspensa.
      await setTrades(c.env.DB, c.user, false)
      return json({ on: false, friends: [] })
    },
  },
]
