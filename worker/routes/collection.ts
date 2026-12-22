import { fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { cleanCollection, getCollection, MAX_COLLECTION_BYTES, saveCollection } from '../db/collection.ts'

/** Coleção da conta: quantas cópias o jogador tem de cada carta. */
export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/collection', handler: async ({ env, user }) => json(await getCollection(env.DB, user)) },
  {
    method: 'PUT',
    path: '/api/collection',
    handler: async ({ req, env, user }) => {
      const text = await req.text()
      if (text.length > MAX_COLLECTION_BYTES) return fail('Cartas demais para salvar.', 413)
      let b: { base?: unknown; cards?: unknown } | null
      try {
        b = JSON.parse(text)
      } catch {
        return fail('Formato inválido.')
      }
      if (!b || !b.cards || typeof b.cards !== 'object' || Array.isArray(b.cards)) return fail('Formato inválido.')
      const cur = await getCollection(env.DB, user)
      // Outro aparelho salvou depois da versão que este conhecia: não apaga, devolve a atual para juntar.
      if (cur.updated > (Number(b.base) || 0)) return json({ conflict: true, ...cur })
      const updated = Math.max(Date.now(), cur.updated + 1)
      await saveCollection(env.DB, user, { updated, cards: cleanCollection(b.cards as Record<string, unknown>) })
      return json({ updated })
    },
  },
]
