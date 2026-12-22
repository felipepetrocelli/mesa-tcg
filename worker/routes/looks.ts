import { cleanLook, PHOTO_MAX_BYTES, type MyLook } from '../../shared/look.ts'
import { randomB64 } from '../core/crypto.ts'
import { body, cors, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { normUser, USER_RE } from '../core/validate.ts'
import { K } from '../db/keys.ts'
import { decidePhoto, dropPhoto, getAvatars, getLook, isPhotoPublic, listPhotos, photoData, saveLook, setPhoto } from '../db/looks.ts'
import { rateLimit } from '../db/store.ts'
import { isAdmin } from '../db/users.ts'
import { sendPush } from '../services/push.ts'
import { notSuspended } from './safety.ts'

const ADMIN_ONLY = 'Só para quem cuida do app.'
const dataUrl = (b64: string | null) => b64 && `data:image/jpeg;base64,${b64}`
const cleanPhotoId = (s: unknown) => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)

/** JPEG de verdade e pequeno. Devolve os bytes ou null. */
function jpegBytes(b64: string) {
  if (b64.length > PHOTO_MAX_BYTES * 1.4) return null
  try {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const n = bytes.length
    return n > 100 && n <= PHOTO_MAX_BYTES && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes[n - 2] === 0xff && bytes[n - 1] === 0xd9 ? bytes : null
  } catch {
    return null
  }
}

export const publicRoutes: Route<Ctx>[] = [
  {
    // Figura de perfil de várias contas de uma vez (ranking, amigos, partida).
    method: 'GET',
    path: '/api/avatars',
    handler: async ({ req, env }) => {
      const names = [...new Set((query(req, 'u') ?? '').split(',').map(normUser))].filter((u) => USER_RE.test(u)).slice(0, 100)
      return json({ avatars: names.length ? await getAvatars(env.DB, names) : {} })
    },
  },
  {
    // Só foto aprovada. Cada foto tem o próprio id; uma hora no navegador é o máximo que uma foto retirada ainda dura.
    method: 'GET',
    path: '/api/photo',
    handler: async ({ req, env }) => {
      const id = cleanPhotoId(query(req, 'id'))
      const data = id && (await isPhotoPublic(env.DB, id)) ? await photoData(env.DB, id) : null
      const bytes = data && jpegBytes(data)
      if (!bytes) return fail('Foto não encontrada.', 404)
      return new Response(bytes, { headers: { ...cors, 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=3600' } })
    },
  },
]

export const authRoutes: Route<AuthCtx>[] = [
  {
    method: 'GET',
    path: '/api/look',
    handler: async ({ env, user }) => {
      const r = await getLook(env.DB, user)
      const mine: MyLook = { look: r && cleanLook(r), status: r?.status ?? null, photo: r?.photoId ? dataUrl(await photoData(env.DB, r.photoId)) : null }
      return json(mine)
    },
  },
  {
    method: 'PUT',
    path: '/api/look',
    handler: async ({ req, env, user }) => {
      const look = cleanLook(await body(req))
      // "Foto" só vale para quem tem uma.
      if (look.avatar === 'foto' && !(await getLook(env.DB, user))?.photoId) look.avatar = ''
      await saveLook(env.DB, user, look)
      return json({ look })
    },
  },
  {
    // A foto fica escondida dos outros até o admin aprovar.
    method: 'POST',
    path: '/api/photo',
    handler: notSuspended(async ({ req, env, user, origin }) => {
      const data = String((await body<{ data: string }>(req)).data ?? '').replace(/^data:image\/jpeg;base64,/, '')
      if (!jpegBytes(data)) return fail('Não consegui usar essa imagem. Tente outra foto.')
      if (!(await rateLimit(env.DB, K.rate('phrate', user), 10))) return fail('Muitas trocas de foto seguidas. Tente de novo daqui a uma hora.', 429)
      const status = isAdmin(env, user) ? 'ok' : 'pending'
      await setPhoto(env.DB, user, randomB64(15), data, status)
      if (status === 'pending') {
        const admins = (env.ADMINS ?? '').split(',').map((x) => `user:${x.trim().toLowerCase()}`)
        // Aviso que falha não pode derrubar o envio, que já foi gravado.
        await sendPush(env.DB, admins, { title: 'Foto de perfil para conferir', body: `${user} mandou uma foto. Veja em Bugs e sugestões, Fotos.`, url: '/', tag: 'fotos' }, origin).catch(() => {})
      }
      return json({ status })
    }),
  },
  {
    method: 'DELETE',
    path: '/api/photo',
    handler: async ({ env, user }) => {
      await dropPhoto(env.DB, user)
      return json({ ok: true })
    },
  },
  {
    method: 'GET',
    path: '/api/admin/photos',
    handler: async ({ env, user }) => {
      if (!isAdmin(env, user)) return fail(ADMIN_ONLY, 403)
      const { pending, ok } = await listPhotos(env.DB)
      return json({ pending: await Promise.all(pending.map(async (p) => ({ ...p, photo: dataUrl(await photoData(env.DB, p.id)) }))), ok })
    },
  },
  {
    // ok: true aprova; false recusa ou tira do ar uma já aprovada.
    method: 'PUT',
    path: '/api/admin/photos',
    handler: async ({ req, env, user }) => {
      if (!isAdmin(env, user)) return fail(ADMIN_ONLY, 403)
      const b = await body<{ id: string; ok: boolean }>(req)
      if (typeof b.ok !== 'boolean') return fail('Resposta inválida.')
      if (!(await decidePhoto(env.DB, cleanPhotoId(b.id), b.ok))) return fail('Essa foto já foi trocada ou retirada. Atualize a lista.', 404)
      return json({ ok: true })
    },
  },
]
