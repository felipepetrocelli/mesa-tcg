import { baseId, cleanNote, NOTES_BATCH, type Note } from '../../shared/notes.ts'
import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { CARD_RE } from '../core/validate.ts'
import { syncNotes } from '../db/notes.ts'

/** Uma linha do pedido, ou nulo se veio torta. */
function readRow(r: unknown): Note | null {
  const { foe, mine, text, rev } = (r ?? {}) as Partial<Record<keyof Note, unknown>>
  if (typeof foe !== 'string' || !CARD_RE.test(foe) || typeof mine !== 'string' || (mine && !CARD_RE.test(mine))) return null
  if (typeof text !== 'string' || !Number.isSafeInteger(rev) || (rev as number) < 0) return null
  return { foe: baseId(foe), mine: baseId(mine), text: cleanNote(text), rev: rev as number }
}

/** Anotações por confronto. Só a própria conta lê e escreve. */
export const authRoutes: Route<AuthCtx>[] = [
  {
    // Guarda o que mudou no navegador ([] só para ler) e devolve todas as da conta.
    method: 'POST',
    path: '/api/notes',
    handler: async ({ req, env, user }) => {
      const { notes } = await body<{ notes: unknown }>(req)
      if (!Array.isArray(notes) || notes.length > NOTES_BATCH) return fail('Formato inválido.')
      const rows = notes.map(readRow)
      if (rows.includes(null)) return fail('Formato inválido.')
      return json({ notes: await syncNotes(env.DB, user, rows as Note[]) })
    },
  },
]
