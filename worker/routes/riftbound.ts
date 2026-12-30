import { readRiot, type RiftCatalog } from '../../shared/riftbound.ts'
import type { Env } from '../core/env.ts'
import { cors, fail } from '../core/http.ts'
import type { Ctx, Route } from '../core/router.ts'
import { K } from '../db/keys.ts'
import { getJson, putJson } from '../db/store.ts'

const URL_API = 'https://americas.api.riotgames.com/riftbound/content/v1/contents?locale=en'
const DAY = 86_400_000
/** Só repassa fotos de endereços da própria Riot. */
const HOSTS = /(^|\.)(rgpub\.io|riotgames\.com|leagueoflegends\.com|playriftbound\.com)$/

type Saved = { at: number; catalog: RiftCatalog; photos: Record<string, string> }

/** Catálogo oficial, guardado por um dia. Se a Riot não responder, vale o último. */
async function load(env: Env): Promise<Saved | null> {
  const old = await getJson<Saved | null>(env.DB, K.riftbound, null)
  if (old && Date.now() - old.at < DAY) return old
  try {
    const r = await fetch(URL_API, { headers: { 'X-Riot-Token': env.RIOT_API_KEY! } })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const now: Saved = { at: Date.now(), ...readRiot(await r.json()) }
    if (!now.catalog.cards.length) throw new Error('catálogo vazio')
    await putJson(env.DB, K.riftbound, now)
    return now
  } catch (e) {
    console.warn('riftbound', (e as Error).message)
    return old
  }
}

const OFF = 'As cartas de Riftbound ainda não foram liberadas pela Riot.'

/** Cartas e fotos de Riftbound, só da API oficial da Riot. Sem a chave (app ainda não aprovado), não responde nada (docs/riftbound.md). */
export const publicRoutes: Route<Ctx>[] = [
  {
    method: 'GET',
    path: '/api/riftbound/cards',
    handler: async ({ env }) => {
      if (!env.RIOT_API_KEY) return fail(OFF, 503)
      const s = await load(env)
      if (!s) return fail('A Riot não respondeu. Tente de novo em alguns minutos.', 502)
      return new Response(JSON.stringify(s.catalog), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600', ...cors } })
    },
  },
  {
    method: 'GET',
    path: /^\/api\/riftbound\/img\/(.+)$/,
    handler: async ({ env, params }) => {
      if (!env.RIOT_API_KEY) return fail(OFF, 503)
      let id = ''
      try {
        id = decodeURIComponent(params[0])
      } catch {
        /* endereço malformado: não acha a carta */
      }
      const s = await load(env)
      const url = s && Object.hasOwn(s.photos, id) ? s.photos[id] : ''
      if (!url || !URL.canParse(url) || !url.startsWith('https:') || !HOSTS.test(new URL(url).hostname)) return fail('Foto não encontrada.', 404)
      const r = await fetch(url)
      const type = r.headers.get('content-type') ?? ''
      if (!r.ok || !/^image\/(png|jpeg|webp|avif)/.test(type)) return fail('Foto não encontrada.', 404)
      return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=2592000', ...cors } })
    },
  },
]
