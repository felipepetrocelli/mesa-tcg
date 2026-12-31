import { gameTag, isCardId, NO_RANKING, toGame } from '../../shared/games.ts'
import type { Env } from '../core/env.ts'
import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { META_DAYS } from '../../shared/meta.ts'
import { cleanCode, normUser, USER_RE } from '../core/validate.ts'
import { getGoals } from '../db/goals.ts'
import { addGroupLoss } from '../db/groups.ts'
import { addLeagueLoss } from '../db/leagues.ts'
import { addMeta, getMeta } from '../db/meta.ts'
import { champions, getMatchups, getProfile, getRanking, profileOf, recordMatch, seasonOf, type MatchRow } from '../db/profiles.ts'
import { areFriends } from '../db/social.ts'
import { addLoss, type LossRow } from '../db/versus.ts'
import { playerPage } from '../services/playerPage.ts'
import { confirmRanked, listRanked, RankedError, reportRanked } from '../durable/ranked.ts'

/** Ranking da partida rápida e perfis (leitura pública). `?game=` escolhe o jogo; sem ele, One Piece. */
export const publicRoutes: Route<Ctx>[] = [
  {
    method: 'GET',
    path: '/api/ranking',
    handler: async ({ req, env }) => {
      const now = Date.now()
      const cur = seasonOf(now)
      const want = query(req, 'season') ?? cur
      const game = toGame(query(req, 'game'))
      const champs = await champions(env.DB, now, game)
      const list = await getRanking(env.DB, want === 'all' ? null : want.replace(/[^0-9-]/g, ''), game)
      return json({ list, season: want === 'all' ? 'all' : want, current: cur, champions: champs })
    },
  },
  {
    // Meta do app: partidas somadas por par de Líderes, sem dizer quem jogou. `days` fora da lista = desde o começo.
    method: 'GET',
    path: '/api/meta',
    handler: async ({ req, env }) => json({ rows: await getMeta(env.DB, META_DAYS.find((d) => String(d) === query(req, 'days')) ?? null, toGame(query(req, 'game'))) }),
  },
  {
    method: 'GET',
    path: '/api/profile',
    handler: async ({ req, env }) => {
      const u = normUser(query(req, 'u'))
      const prof = u ? await getProfile(env.DB, u) : null
      // As conquistas aparecem no perfil público; o resto do progresso só a própria conta vê.
      return prof ? json({ ...prof, medals: Object.keys((await getGoals(env.DB, u)).got) }) : fail('Perfil não encontrado.', 404)
    },
  },
  {
    // Página pública do jogador (/j/nome).
    method: 'GET',
    path: '/api/player',
    handler: async ({ req, env }) => {
      const p = await playerPage(env.DB, normUser(query(req, 'u')))
      return p ? json(p) : fail('Perfil não encontrado.', 404)
    },
  },
]

/** O placar entre amigos conta cada jogo, sem saber de séries. */
const lossOnly = ({ at, leader, oppLeader, turns }: LossRow | MatchRow): LossRow => ({ at, leader, oppLeader, turns })

/** Quem perdeu admitiu a derrota: ponto único do que soma por confronto entre duas contas (placar entre amigos, ligas, grupos e meta do app).
 * Devolve os nomes das ligas e dos grupos em que contou. */
export async function onLoss(env: Env, loser: string, winner: string, row: LossRow): Promise<{ leagues: string[]; groups: string[] }> {
  // Vale a hora em que a derrota foi admitida: o placar ignora uma derrota mais velha que a última da dupla.
  if (await areFriends(env.DB, loser, winner)) await addLoss(env.DB, loser, winner, { ...lossOnly(row), at: Date.now() })
  await addMeta(env.DB, loser, winner, row)
  // O ranking do mês do grupo também é ranking: jogo que não pode ter fica de fora.
  const [leagues, groups] = await Promise.all([addLeagueLoss(env.DB, loser, winner, row), NO_RANKING.includes(toGame(row.game)) ? [] : addGroupLoss(env.DB, loser, winner, row)])
  return { leagues, groups }
}
/** Jogos que o perdedor venceu numa melhor de 3 (2 × 0 ou 2 × 1); outra coisa não é fim de série. */
export const readBo3 = (x: unknown) => (x === 0 || x === 1 ? x : undefined)

/**
 * Fim de partida online. Se a sala (`code`) veio da fila com as duas contas logadas, o resultado espera o do oponente
 * (durable/ranked.ts) e `ranked` diz em que ponto está; senão entra direto no histórico, sem pontos.
 * `vs` = conta do oponente, para o placar entre amigos, as ligas e os grupos.
 */
async function result({ req, env, user }: AuthCtx) {
  const b = await body<MatchRow & { vs: string; code: string; bo3: number }>(req)
  const game = toGame(b.game)
  // One Piece fica como sempre foi; nos outros jogos, só código de carta do jogo. Jogo sem estatística por regra do dono: não guarda o deck.
  const leader = (x: unknown) => (NO_RANKING.includes(game) ? '' : game === 'onepiece' ? String(x ?? '').slice(0, 16) : isCardId(x, game) ? x : '')
  const row: MatchRow = {
    at: Date.now(),
    won: !!b.won,
    quick: false, // quem decide se vale ranking é o servidor
    opp: String(b.opp ?? '').slice(0, 24),
    leader: leader(b.leader),
    oppLeader: leader(b.oppLeader),
    deck: NO_RANKING.includes(game) ? '' : String(b.deck ?? '').slice(0, 40),
    turns: Math.max(0, Math.min(99, Math.round(Number(b.turns)) || 0)),
    ...gameTag(game),
  }
  const code = cleanCode(b.code, 8)
  const r = code ? await reportRanked(env, user, code, row) : { state: null }
  const prof = r.state ? await profileOf(env.DB, user) : await recordMatch(env.DB, user, row)
  const vs = normUser(b.vs)
  const counted = !row.won && vs !== user && USER_RE.test(vs) ? await onLoss(env, user, vs, { ...lossOnly(row), bo3: readBo3(b.bo3), ...gameTag(game) }) : undefined
  return json({ ...prof, ...(r.state && { ranked: r }), ...counted })
}

export const authRoutes: Route<AuthCtx>[] = [
  { method: 'POST', path: '/api/result', handler: result },
  {
    // Histórico contra cada Líder: só a própria conta vê.
    method: 'GET',
    path: '/api/matchups',
    handler: async ({ req, env, user }) => json({ rows: await getMatchups(env.DB, user, toGame(query(req, 'game'))) }),
  },
  {
    // Partidas da conta que valem ranking: as que esperam a resposta dela e as que ela já mandou.
    method: 'GET',
    path: '/api/result/pending',
    handler: async ({ env, user }) => json(await listRanked(env, user)),
  },
  {
    // Quem perdeu fechou a página antes de mandar: responde depois, na tela inicial.
    method: 'POST',
    path: '/api/result/confirm',
    handler: async ({ req, env, user }) => {
      const b = await body<{ id: string; lost: boolean }>(req)
      if (typeof b.lost !== 'boolean') return fail('Resposta inválida.')
      try {
        const { winner, row } = await confirmRanked(env, user, String(b.id ?? ''), b.lost)
        if (b.lost) await onLoss(env, user, winner, { ...lossOnly(row), game: row.game })
      } catch (e) {
        if (e instanceof RankedError) return fail(e.message, e.status)
        throw e
      }
      return json(await profileOf(env.DB, user))
    },
  },
]
