import { OFFICIAL_ART } from '../../shared/games.ts'
import type { Env } from '../core/env.ts'
import { fail } from '../core/http.ts'
import type { Ctx, Route } from '../core/router.ts'
import { MAX_PHOTO } from '../durable/cardPhotos.ts'

const SOURCE = 'https://images.ygoprodeck.com/images/cards/'
/** Tamanho exato da imagem que a fonte manda quando a carta ainda não tem foto (o verso). */
const NO_PHOTO = 328_690
const TRIES = 3

/** Baixa da fonte. null = ela não tem essa foto. */
async function download(code: number): Promise<{ type: string; data: ArrayBuffer } | null> {
  const r = await fetch(`${SOURCE}${code}.jpg`)
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  const type = r.headers.get('content-type') ?? ''
  const data = await r.arrayBuffer()
  return type.startsWith('image/') && data.byteLength !== NO_PHOTO && data.byteLength <= MAX_PHOTO ? { type, data } : null
}

/** A foto da nossa cópia; se ainda não está lá, baixa na vez que o objeto der e guarda. */
async function photo(env: Env, code: number): Promise<Response> {
  const store = env.PHOTOS.get(env.PHOTOS.idFromName('yugioh'))
  const ask = (init?: RequestInit) => store.fetch(new Request(`https://photos/${code}`, init))
  let why = ''
  for (let i = 0; i < TRIES; i++) {
    const r = await ask()
    if (r.status !== 202) return r
    try {
      const got = await download(code)
      await ask(got ? { method: 'PUT', body: got.data, headers: { 'content-type': got.type } } : { method: 'DELETE' })
      return await ask()
    } catch (e) {
      why = (e as Error).message
      await ask({ method: 'POST' })
    }
  }
  return fail(`Foto fora do ar (${why}).`, 502)
}

/** Foto de uma carta de Yu-Gi-Oh! pelo código de 8 números, da nossa cópia (durable/cardPhotos.ts). Não usa o banco. */
export const photoRoutes: Route<Ctx>[] = [
  {
    method: 'GET',
    path: /^\/api\/yugioh\/img\/(\d{1,9})$/,
    handler: async ({ env, params }) => (OFFICIAL_ART.yugioh ? photo(env, Number(params[0])) : fail('As fotos de Yu-Gi-Oh! saíram do app.', 410)),
  },
]
