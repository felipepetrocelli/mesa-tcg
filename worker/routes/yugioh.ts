import { OFFICIAL_ART } from '../../shared/games.ts'
import { fail } from '../core/http.ts'
import type { Ctx, Route } from '../core/router.ts'

/** Foto de uma carta de Yu-Gi-Oh! pelo código de 8 números, da nossa cópia. Não usa o banco. */
export const photoRoutes: Route<Ctx>[] = [
  {
    method: 'GET',
    path: /^\/api\/yugioh\/img\/(\d{1,9})$/,
    handler: async ({ env, params }) => {
      if (!OFFICIAL_ART.yugioh) return fail('As fotos de Yu-Gi-Oh! saíram do app.', 410)
      return env.PHOTOS.get(env.PHOTOS.idFromName('yugioh')).fetch(new Request(`https://photos/${Number(params[0])}`))
    },
  },
]
