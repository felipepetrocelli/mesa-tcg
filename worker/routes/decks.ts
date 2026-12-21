import { randomB64 } from '../core/crypto.ts'
import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { normUser } from '../core/validate.ts'
import { cleanDeck, getDecks, getDecksRaw, getInbox, MAX_DECKS_BYTES, saveDecks, saveInbox } from '../db/decks.ts'
import { K } from '../db/keys.ts'
import { areFriends } from '../db/social.ts'
import { rateLimit } from '../db/store.ts'
import { sendPush } from '../services/push.ts'

/** Decks da conta e decks entre amigos (mandar para a caixa de recebidos, ver os decks públicos). */
export const authRoutes: Route<AuthCtx>[] = [
  {
    method: 'POST',
    path: '/api/decks/share',
    handler: async ({ req, env, user, origin }) => {
      const b = await body<{ to: string; deck: unknown }>(req)
      const to = normUser(b.to)
      if (!to || to === user) return fail('Amigo inválido.')
      if (!(await areFriends(env.DB, user, to))) return fail('Só dá para mandar deck para amigos.', 403)
      if (!(await rateLimit(env.DB, K.rate('dsrate', user), 30))) return fail('Muitos decks enviados seguidos. Espere um pouco.', 429)
      const deck = cleanDeck(b.deck)
      const box = await getInbox(env.DB, to)
      box.unshift({ id: randomB64(6), from: user, at: Date.now(), deck })
      await saveInbox(env.DB, to, box.slice(0, 30))
      await sendPush(env.DB, [`user:${to}`], { title: 'Deck recebido', body: `${user} mandou o deck "${deck.name}" para você. Abra em Meus decks → Amigos.`, url: '/', tag: `deck-${user}` }, origin)
      return json({ ok: true })
    },
  },
  {
    method: 'DELETE',
    path: '/api/decks/inbox',
    handler: async ({ req, env, user }) => {
      const id = query(req, 'id')
      await saveInbox(env.DB, user, (await getInbox(env.DB, user)).filter((x) => x.id !== id))
      return json({ ok: true })
    },
  },
  { method: '*', path: '/api/decks/inbox', handler: async ({ env, user }) => json({ decks: await getInbox(env.DB, user) }) },
  {
    method: 'GET',
    path: '/api/decks/friend',
    handler: async ({ req, env, user }) => {
      const u = normUser(query(req, 'u'))
      if (!u || !(await areFriends(env.DB, user, u))) return fail('Só dá para ver decks de amigos.', 403)
      return json({ decks: (await getDecks(env.DB, u)).filter((d) => d && d.public).map(cleanDeck) })
    },
  },
  {
    method: 'GET',
    path: '/api/decks',
    handler: async ({ env, user }) => {
      const raw = await getDecksRaw(env.DB, user)
      return json({ decks: raw ? JSON.parse(raw) : [] })
    },
  },
  {
    method: 'PUT',
    path: '/api/decks',
    handler: async ({ req, env, user }) => {
      const text = await req.text()
      if (text.length > MAX_DECKS_BYTES) return fail('Decks demais para salvar.', 413)
      let b: { decks?: unknown }
      try {
        b = JSON.parse(text)
      } catch {
        return fail('Formato inválido.')
      }
      if (!Array.isArray(b.decks)) return fail('Formato inválido.')
      await saveDecks(env.DB, user, b.decks)
      return json({ ok: true })
    },
  },
]
