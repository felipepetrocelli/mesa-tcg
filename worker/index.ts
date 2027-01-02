/**
 * API do Playmat Live (Cloudflare Worker + Supabase + KV + Durable Objects).
 * O resto do site (pasta dist) é servido como arquivos estáticos.
 *
 * Camadas:
 *   core/     tipos do ambiente, respostas HTTP, roteador, validação, criptografia
 *   db/       acesso aos dados: Supabase (db/sql.ts) e KV (chaves em db/keys.ts)
 *   durable/  Durable Objects (fila, partidas do ranking, torneio, estatísticas)
 *   services/ integrações (Web Push, importar deck por link, login social)
 *   routes/   rotas HTTP, uma por assunto; públicas primeiro, depois as que pedem login
 */
import type { Env } from './core/env.ts'
import { cors, fail } from './core/http.ts'
import { match, type AuthCtx, type Ctx, type Route } from './core/router.ts'
import { Frozen, openDb } from './db/open.ts'
import { cleanMatches } from './durable/matchmaker.ts'
import { sessionUser } from './db/users.ts'
import * as auth from './routes/auth.ts'
import * as challenges from './routes/challenges.ts'
import * as collection from './routes/collection.ts'
import * as content from './routes/content.ts'
import * as dailyRoutes from './routes/daily.ts'
import * as database from './routes/database.ts'
import * as decks from './routes/decks.ts'
import * as deploy from './routes/deploy.ts'
import * as feedback from './routes/feedback.ts'
import * as friends from './routes/friends.ts'
import * as goals from './routes/goals.ts'
import * as groups from './routes/groups.ts'
import * as highlights from './routes/highlights.ts'
import * as leagues from './routes/leagues.ts'
import * as looks from './routes/looks.ts'
import * as meetups from './routes/meetups.ts'
import * as oauth from './routes/oauth.ts'
import * as play from './routes/play.ts'
import * as profile from './routes/profile.ts'
import * as push from './routes/push.ts'
import * as riftbound from './routes/riftbound.ts'
import * as safety from './routes/safety.ts'
import * as lessons from './routes/lessons.ts'
import * as notes from './routes/notes.ts'
import * as training from './routes/training.ts'
import * as yugioh from './routes/yugioh.ts'
import { playerFromPath } from '../shared/player.ts'
import { daily } from './services/backup.ts'
import { servePlayer } from './services/playerPage.ts'
import { sendReminders } from './services/reminders.ts'

const SITE = 'https://mesa-tcg.favpetrocelli.workers.dev'
/** Rotina dos lembretes da agenda; igual ao texto em `crons`, no wrangler.jsonc. */
const REMINDERS_CRON = '*/5 * * * *'

export { CardPhotos } from './durable/cardPhotos.ts'
export { Matchmaker } from './durable/matchmaker.ts'
export { Ranked } from './durable/ranked.ts'
export { Stats } from './durable/stats.ts'
export { Tournament } from './durable/tournament.ts'

const publicRoutes: Route<Ctx>[] = [
  ...play.publicRoutes,
  ...push.publicRoutes,
  ...content.publicRoutes,
  ...riftbound.publicRoutes,
  ...feedback.publicRoutes,
  ...deploy.publicRoutes,
  ...safety.publicRoutes,
  ...groups.publicRoutes,
  ...highlights.publicRoutes,
  ...looks.publicRoutes,
  ...profile.publicRoutes,
  ...dailyRoutes.publicRoutes,
  ...challenges.publicRoutes,
  ...auth.publicRoutes,
  ...oauth.publicRoutes,
]
const authRoutes: Route<AuthCtx>[] = [
  ...auth.authRoutes,
  ...friends.authRoutes,
  ...leagues.authRoutes,
  ...meetups.authRoutes,
  ...groups.authRoutes,
  ...highlights.authRoutes,
  ...play.authRoutes,
  ...feedback.authRoutes,
  ...safety.authRoutes,
  ...looks.authRoutes,
  ...profile.authRoutes,
  ...goals.authRoutes,
  ...dailyRoutes.authRoutes,
  ...challenges.authRoutes,
  ...training.authRoutes,
  ...lessons.authRoutes,
  ...notes.authRoutes,
  ...decks.authRoutes,
  ...database.authRoutes,
  ...collection.authRoutes,
]

/** Funções do jogo digital, que saiu do app: ninguém lê nem grava. O que já estava guardado fica no banco (docs/ARCHITECTURE.md, "Jogo digital (desligado)"). */
const DIGITAL_API = /^\/api\/(highlights|daily|challenges|training|lessons)(\/|$)/

async function api(req: Request, bindings: Env, path: string): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  // Prévia de PR: publicada sem banco de dados, para nunca mexer nos dados dos jogadores (veja "previews" no wrangler.jsonc).
  if (!bindings.DB) return fail('Contas e partidas pela internet não funcionam nesta prévia. Use o site oficial.', 503)
  if (bindings.DIGITAL !== '1' && DIGITAL_API.test(path)) return fail('Essa função saiu do app. Recarregue a página.', 410)
  const origin = new URL(req.url).origin
  // Fotos: muitas por tela, então saem sem abrir o banco.
  const photo = match(yugioh.photoRoutes, { req, env: bindings, path, origin })
  if (photo) return photo
  const env: Env = { ...bindings, DB: await openDb(bindings) }
  const base = { req, env, path, origin }
  const pub = match(publicRoutes, base)
  if (pub) return pub
  const user = await sessionUser(env, req)
  if (!user) return fail('Sessão expirada. Entre de novo.', 401)
  return (await match(authRoutes, { ...base, user })) ?? fail('Não encontrado.', 404)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/api/')) {
      try {
        return await api(req, env, url.pathname)
      } catch (e) {
        if (e instanceof Frozen) return fail(e.message, 503)
        return fail(`Erro no servidor: ${(e as Error).message}`, 500)
      }
    }
    const player = playerFromPath(url.pathname)
    if (player !== null) return servePlayer(req, env, player)
    return env.ASSETS.fetch(req)
  },
  /** Lembretes da agenda, a cada 5 minutos. E, uma vez por dia (crons no wrangler.jsonc), limpeza e backup. O acesso também evita que o plano gratuito do Supabase pause o projeto por falta de uso. */
  async scheduled(event: { cron?: string } | null, env: Env): Promise<void> {
    if (!env.DB) return
    if (event?.cron === REMINDERS_CRON) return void (await sendReminders({ ...env, DB: await openDb(env) }, SITE))
    await daily(async () => ({ ...env, DB: await openDb(env) }), env, SITE)
    await cleanMatches(env)
  },
}
