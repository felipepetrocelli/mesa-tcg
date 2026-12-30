import { gameQuery, NO_RANKING, toGame } from '../../shared/games.ts'
import { LEAGUE_PER_PAIR, LEAGUE_WEEKS } from '../../shared/league.ts'
import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { newCode, normUser } from '../core/validate.ts'
import { K } from '../db/keys.ts'
import { addManualLoss, createLeague, deleteLeague, getLeague, joinLeague, leaveLeague, listLeagues, removeLeagueGame } from '../db/leagues.ts'
import { areFriends } from '../db/social.ts'
import { rateLimit } from '../db/store.ts'
import { sendPush } from '../services/push.ts'
import { readBo3 } from './profile.ts'
import { notSuspended } from './safety.ts'

const CODE = '([A-Z0-9]{6})'
const NOT_FOUND = 'Liga não encontrada, ou você não participa dela.'

/** Liga atualizada, para a tela se redesenhar depois de cada mudança. */
async function show({ env, user }: AuthCtx, code: string) {
  const league = await getLeague(env.DB, code, user)
  return league ? json({ league }) : fail(NOT_FOUND, 404)
}

/** Ligas entre amigos: grupo com tabela própria, por semanas. As partidas do app entram sozinhas (routes/profile.ts). */
export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/leagues', handler: async ({ env, user }) => json({ leagues: await listLeagues(env.DB, user) }) },
  {
    method: 'POST',
    path: '/api/leagues',
    handler: notSuspended(async (c) => {
      const b = await body<{ name: string; weeks: number; perPair: number; bestOf: number; game: string }>(c.req)
      const name = String(b.name ?? '').trim().slice(0, 40)
      if (!name) return fail('Dê um nome para a liga.')
      if (!LEAGUE_WEEKS.includes(b.weeks!) || !LEAGUE_PER_PAIR.includes(b.perPair!)) return fail('Duração ou número de partidas inválido.')
      // App de antes da melhor de 3 não manda o formato.
      const bestOf = b.bestOf ?? 1
      if (bestOf !== 1 && bestOf !== 3) return fail('Formato inválido.')
      const game = toGame(b.game)
      if (NO_RANKING.includes(game)) return fail('Esse jogo não pode ter liga com pontos.')
      if (!(await rateLimit(c.env.DB, K.rate('lgrate', c.user), 10))) return fail('Muitas ligas criadas seguidas. Espere um pouco.', 429)
      for (let i = 0; i < 5; i++) {
        const code = newCode()
        const problem = await createLeague(c.env.DB, code, c.user, name, b.weeks!, b.perPair!, bestOf, game)
        if (problem === null) return show(c, code)
        if (problem) return fail(problem)
      }
      return fail('Não consegui criar a liga. Tente de novo.', 500)
    }),
  },
  { method: 'GET', path: new RegExp(`^/api/leagues/${CODE}$`), handler: (c) => show(c, c.params[0]) },
  {
    method: 'DELETE',
    path: new RegExp(`^/api/leagues/${CODE}$`),
    handler: async ({ env, user, params }) => ((await deleteLeague(env.DB, params[0], user)) ? json({ ok: true }) : fail('Só quem cuida da liga pode apagar.', 403)),
  },
  {
    method: 'POST',
    path: new RegExp(`^/api/leagues/${CODE}/join$`),
    handler: notSuspended(async (c) => {
      const problem = await joinLeague(c.env.DB, c.params[0], c.user)
      return problem ? fail(problem) : show(c, c.params[0])
    }),
  },
  {
    method: 'POST',
    path: new RegExp(`^/api/leagues/${CODE}/invite$`),
    handler: notSuspended(async ({ req, env, user, params, origin }) => {
      const to = normUser((await body<{ to: string }>(req)).to)
      const league = await getLeague(env.DB, params[0], user)
      if (!league) return fail(NOT_FOUND, 404)
      if (!to || !(await areFriends(env.DB, user, to))) return fail('Só dá para convidar amigos.', 403)
      if (!(await rateLimit(env.DB, K.rate('invrate', user), 30))) return fail('Muitos convites seguidos. Espere um pouco.', 429)
      const sent = await sendPush(env.DB, [`user:${to}`], { title: 'Convite para uma liga', body: `${user} chamou você para a liga "${league.name}".`, url: `/?liga=${league.code}${gameQuery(toGame(league.game))}`, tag: `liga-${league.code}` }, origin)
      return json({ sent })
    }),
  },
  {
    // Só quem perdeu registra: ninguém inventa a própria vitória.
    method: 'POST',
    path: new RegExp(`^/api/leagues/${CODE}/loss$`),
    handler: async (c) => {
      const b = await body<{ to: string; bo3: number }>(c.req)
      const to = normUser(b.to)
      const league = await getLeague(c.env.DB, c.params[0], c.user)
      if (!league) return fail(NOT_FOUND, 404)
      if (to === c.user || !league.members.includes(to)) return fail('Essa pessoa não está na liga.')
      if (league.ends <= Date.now()) return fail('Essa liga já terminou.')
      const bo3 = readBo3(b.bo3)
      if (league.bestOf === 3 && bo3 === undefined) return fail('Diga o placar da melhor de 3.')
      if (!(await addManualLoss(c.env.DB, league.code, c.user, to, bo3)))
        return fail('Não contou: ou vocês já jogaram todas as partidas da dupla, ou essa derrota já foi registrada há menos de 10 minutos.', 409)
      return show(c, league.code)
    },
  },
  {
    method: 'DELETE',
    path: new RegExp(`^/api/leagues/${CODE}/games/(\\d{1,15})$`),
    handler: async (c) => ((await removeLeagueGame(c.env.DB, c.params[0], c.user, Number(c.params[1]))) ? show(c, c.params[0]) : fail('Só quem venceu ou quem cuida da liga pode tirar a partida.', 403)),
  },
  {
    // Sair (sem ?u=) ou, para quem cuida da liga, tirar alguém.
    method: 'DELETE',
    path: new RegExp(`^/api/leagues/${CODE}/members$`),
    handler: async ({ req, env, user, params }) =>
      (await leaveLeague(env.DB, params[0], user, normUser(query(req, 'u')) || user)) ? json({ ok: true }) : fail('Só quem cuida da liga pode tirar alguém.', 403),
  },
]
