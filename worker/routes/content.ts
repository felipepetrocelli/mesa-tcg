import { isCardId, toGame } from '../../shared/games.ts'
import { randomB64 } from '../core/crypto.ts'
import { body, clientIp, cors, fail, json, query } from '../core/http.ts'
import type { Ctx, Route } from '../core/router.ts'
import { K } from '../db/keys.ts'
import { addLearned, getLearned } from '../db/learned.ts'
import { putJson, rateLimit } from '../db/store.ts'
import { deckUrl } from '../services/deckImport.ts'

const REPLAY_TTL = 60 * 60 * 24 * 180

/** Replays por link, correções do reconhecimento e importação de deck por link (rotas públicas). */
export const publicRoutes: Route<Ctx>[] = [
  // Importar deck de outro site: o navegador não pode buscar a página (CORS), então o Worker busca.
  { method: 'GET', path: '/api/deckurl', handler: ({ req }) => deckUrl(query(req, 'u') ?? '') },
  {
    method: 'POST',
    path: '/api/replay',
    handler: async ({ req, env }) => {
      const raw = await req.text()
      if (raw.length > 900_000) return fail('Partida grande demais para compartilhar.')
      let m: { frames?: unknown[]; log?: unknown[] }
      try {
        m = JSON.parse(raw).match
      } catch {
        return fail('Dados inválidos.')
      }
      if (!m || !Array.isArray(m.frames) || !Array.isArray(m.log)) return fail('Dados inválidos.')
      if (!(await rateLimit(env.DB, K.rate('rprate', clientIp(req)), 30))) return fail('Muitos compartilhamentos seguidos. Tente mais tarde.', 429)
      const id = randomB64(6)
      await putJson(env.DB, K.replay(id), m, REPLAY_TTL)
      return json({ id })
    },
  },
  {
    method: 'GET',
    path: /^\/api\/replay\/(.*)$/,
    handler: async ({ env, params }) => {
      const raw = await env.DB.get(K.replay(params[0].replace(/[^A-Za-z0-9_-]/g, '')))
      if (!raw) return fail('Replay não encontrado (pode ter expirado).', 404)
      return new Response(`{"match":${raw}}`, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400', ...cors } })
    },
  },
  // Correções do reconhecimento compartilhadas: quem corrige uma carta na câmera ensina o app de todos. Só as do jogo pedido em `?game=`.
  {
    method: 'GET',
    path: '/api/learned',
    handler: async ({ req, env }) =>
      new Response(JSON.stringify({ entries: await getLearned(env.DB, toGame(query(req, 'game'))) }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=900', ...cors } }),
  },
  {
    method: 'POST',
    path: '/api/learned',
    handler: async ({ req, env }) => {
      const b = await body<{ id: string; feat: number[] }>(req)
      const id = String(b.id ?? '')
      const feat = Array.isArray(b.feat) ? b.feat : []
      if (!isCardId(id) || feat.length < 100 || feat.length > 600 || !feat.every((x) => Number.isInteger(x) && x >= -128 && x <= 127)) return fail('Dados inválidos.')
      if (!(await rateLimit(env.DB, K.rate('lrnrate', clientIp(req)), 60))) return fail('Muitas correções seguidas. Tente de novo mais tarde.', 429)
      await addLearned(env.DB, id, btoa(String.fromCharCode(...feat.map((x) => x & 255))))
      return json({ ok: true })
    },
  },
]
