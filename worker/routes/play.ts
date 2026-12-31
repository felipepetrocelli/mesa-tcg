import { gameQuery, toGame } from '../../shared/games.ts'
import { fail, json } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { cleanId } from '../core/validate.ts'
import { isAdmin, sessionUser } from '../db/users.ts'
import { queueFetch, type Pair } from '../durable/matchmaker.ts'
import { openRanked } from '../durable/ranked.ts'
import { statsStub } from '../durable/stats.ts'
import { MAX_TOURNEY, tourneyCode } from '../durable/tournament.ts'
import { sendPush } from '../services/push.ts'

type TourneyData = { name?: string; rounds?: unknown[]; status?: string; owner?: string; pids?: string[]; game?: string }

/** Contas do torneio ("u:conta"): é por elas que o app reconhece a pessoa em qualquer aparelho. */
const accountsOf = (t?: TourneyData | null) => [t?.owner, ...(Array.isArray(t?.pids) ? t.pids : [])].filter((p): p is string => typeof p === 'string' && p.startsWith('u:'))
/** Cada um só põe a própria conta: sem isso, daria para mandar avisos a qualquer jogador criando torneios com o nome dele. */
const forged = (user: string | null, next?: TourneyData | null, prev?: TourneyData | null) => {
  const had = new Set(accountsOf(prev))
  return accountsOf(next).some((p) => !had.has(p) && p !== `u:${user}`)
}
const FORGED = 'Entre de novo na sua conta para participar do torneio.'

/** Partida rápida (fila), torneios entre amigos e contadores de uso. */
export const publicRoutes: Route<Ctx>[] = [
  {
    // Uso do app. Com login, marca também a conta como online (lista de amigos) e conta a pessoa uma vez só entre aparelhos.
    method: 'POST',
    path: '/api/stats/hit',
    handler: async ({ req, env }) => {
      const u = await sessionUser(env, req)
      return statsStub(env).fetch(new Request('https://s/hit', { method: 'POST', body: await req.text(), headers: u ? { 'x-user': u } : {} }))
    },
  },
  // Fila para achar oponente: um único Durable Object guarda quem está esperando.
  {
    method: '*',
    path: '/api/queue',
    handler: async ({ req, env }) => {
      if (req.method !== 'POST') return queueFetch(env, req, null)
      // A conta vem da sessão, nunca do que o navegador diz: é ela que vale no ranking e no bloqueio.
      const r = await queueFetch(env, req, await sessionUser(env, req))
      const { pair, ...d } = (await r.json()) as { pair?: Pair; code: string }
      // Se o ranking falhar, a partida acontece do mesmo jeito, só não vale pontos.
      if (pair) await openRanked(env, d.code, pair.users, pair.names, pair.game).catch((e: Error) => console.error(`Ranking: ${e.message}`))
      return json(d, r.status)
    },
  },
  // Salas abertas: quem cria pode mostrar a sala na lista; qualquer um entra com um toque. Não vale ranking.
  {
    method: '*',
    path: /^\/api\/rooms(\/list|\/join)?$/,
    handler: async ({ req, env }) => queueFetch(env, req, req.method === 'POST' ? await sessionUser(env, req) : null),
  },
  {
    method: 'POST',
    path: '/api/tourney',
    handler: async ({ req, env }) => {
      const text = await req.text()
      if (text.length > MAX_TOURNEY) return fail('Torneio grande demais.')
      const data = JSON.parse(text) as TourneyData | null
      if (forged(await sessionUser(env, req), data)) return fail(FORGED, 403)
      for (let i = 0; i < 5; i++) {
        const code = tourneyCode()
        const stub = env.TOURNEY.get(env.TOURNEY.idFromName(code))
        const r = await stub.fetch(new Request(`https://t/${code}?create=1`, { method: 'PUT', body: JSON.stringify({ v: 0, data }) }))
        if (r.status !== 409) return r.ok ? json({ code }) : r
      }
      return fail('Não consegui criar o torneio. Tente de novo.', 500)
    },
  },
  {
    method: '*',
    path: /^\/api\/tourney\/([A-Z0-9]{5})$/,
    handler: async ({ req, env, params, origin }) => {
      const code = params[0]
      const stub = env.TOURNEY.get(env.TOURNEY.idFromName(code))
      if (req.method !== 'PUT') return stub.fetch(new Request(`https://t/${code}`, { method: req.method }))
      const before = (await (await stub.fetch(new Request(`https://t/${code}`))).json().catch(() => null)) as { v?: number; data?: TourneyData } | null
      const text = await req.text()
      const sent = JSON.parse(text) as { v?: number; data?: TourneyData } | null
      const user = await sessionUser(env, req)
      if (before?.data) {
        if (sent?.v !== before.v) return json(before, 409)
        if (forged(user, sent?.data, before.data)) return fail(FORGED, 403)
      }
      const r = await stub.fetch(new Request(`https://t/${code}`, { method: 'PUT', body: text }))
      if (r.ok) {
        // Rodada nova: aviso para os outros jogadores (mesmo com o app fechado).
        const after = (await r.clone().json().catch(() => null)) as { data?: TourneyData } | null
        const a = after?.data, b = before?.data
        const nr = a?.rounds?.length ?? 0
        const me = cleanId(req.headers.get('x-cid'))
        const to = (a?.pids ?? []).filter((p) => typeof p === 'string' && !p.startsWith('bot:') && p !== me && p !== `u:${user}`).map((p) => (p.startsWith('u:') ? `user:${p.slice(2)}` : `cid:${cleanId(p)}`))
        if (a && b && to.length && nr > (b.rounds?.length ?? 0))
          await sendPush(env.DB, to, { title: `Rodada ${nr} começou`, body: `Torneio "${a.name ?? ''}": sua mesa está pronta.`, url: `/?torneio=${code}${gameQuery(toGame(a.game))}`, tag: `t${code}` }, origin)
      }
      return r
    },
  },
]

export const authRoutes: Route<AuthCtx>[] = [
  {
    method: 'GET',
    path: '/api/stats',
    handler: ({ req, env, user }) => {
      if (!isAdmin(env, user)) return fail('Só para quem cuida do app.', 403)
      return statsStub(env).fetch(new Request(new URL('/api/stats', req.url)))
    },
  },
]
