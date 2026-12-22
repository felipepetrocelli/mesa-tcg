import { TRAIN_BATCH, type TrainGame } from '../../shared/training.ts'
import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { CARD_RE } from '../core/validate.ts'
import { addTraining, getTraining, removeTraining } from '../db/training.ts'

const LEVELS = ['easy', 'normal', 'hard']
const ID_RE = /^[\w-]{3,40}$/
const leader = (x: unknown) => (typeof x === 'string' && CARD_RE.test(x) ? x : undefined)

/** Limpa uma partida vinda do app; null se não der para usar. */
function cleanGame(x: unknown, now: number): TrainGame | null {
  const g = (x ?? {}) as Partial<TrainGame>
  const at = Number(g.at)
  if (typeof g.id !== 'string' || !ID_RE.test(g.id) || !(at > 0) || (g.result !== 'win' && g.result !== 'loss')) return null
  return {
    id: g.id,
    at: Math.floor(Math.min(at, now)),
    deck: String(g.deck ?? '').slice(0, 80),
    leader: leader(g.leader),
    oppDeck: String(g.oppDeck ?? '').slice(0, 80),
    oppLeader: leader(g.oppLeader),
    result: g.result,
    turns: Math.max(0, Math.min(99, Math.floor(Number(g.turns)) || 0)),
    level: LEVELS.includes(g.level ?? '') ? g.level! : 'normal',
    first: g.first === true,
  }
}

/** Partidas do "Treinar um confronto" guardadas na conta. */
export const authRoutes: Route<AuthCtx>[] = [
  {
    // Guarda as novas (nenhuma, só para ler) e devolve todas.
    method: 'POST',
    path: '/api/training',
    handler: async ({ req, env, user }) => {
      const { games } = await body<{ games: unknown[] }>(req)
      if (!Array.isArray(games)) return fail('Partidas inválidas.')
      if (games.length > TRAIN_BATCH) return fail('Partidas demais de uma vez.')
      const now = Date.now()
      const rows = games.map((g) => cleanGame(g, now)).filter((g): g is TrainGame => !!g)
      if (rows.length) await addTraining(env.DB, user, rows)
      return json({ games: await getTraining(env.DB, user) })
    },
  },
  {
    // Zerar um confronto (ids) ou todos (all).
    method: 'POST',
    path: '/api/training/remove',
    handler: async ({ req, env, user }) => {
      const { ids, all } = await body<{ ids: unknown[]; all: boolean }>(req)
      if (all !== true && !Array.isArray(ids)) return fail('Formato inválido.')
      await removeTraining(env.DB, user, all === true ? null : ids!.filter((i): i is string => typeof i === 'string'))
      return json({ ok: true })
    },
  },
]
