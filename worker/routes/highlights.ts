import { isCardId } from '../../shared/games.ts'
import { rankHighlights, MIN_TURNS } from '../../shared/highlights.ts'
import { randomB64 } from '../core/crypto.ts'
import { body, cors, fail, json } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { cleanCode, normUser, USER_RE } from '../core/validate.ts'
import { hasBlocked } from '../db/blocks.ts'
import { addHighlight, answerHighlight, canWatch, dropReplay, getReplay, likeHighlight, listHighlights, pendingHighlights, putReplay, removeHighlight } from '../db/highlights.ts'
import { K } from '../db/keys.ts'
import { rateLimit } from '../db/store.ts'
import { isAdmin, sessionUser, userExists } from '../db/users.ts'
import { sendPush } from '../services/push.ts'
import { notSuspended } from './safety.ts'

const MAX_REPLAY = 900_000
const GONE = 'Essa partida não está mais nos destaques.'
const card = (x: unknown) => (isCardId(x, 'onepiece') ? x : '')
const int = (x: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(x)) || 0))

type Line = { from?: unknown; text?: unknown }
type Sent = { id: string; at: number; result: string; turns: number; me: { leader?: unknown }; opp: { leader?: unknown }; frames: unknown[]; log: Line[] }

/** Só o que o replay público precisa. Os nomes são os das contas que o servidor conhece; o chat e os apelidos do registro já ficam de fora no aparelho de quem indica. */
function publicReplay(m: Sent, id: string, player: string, opponent: string) {
  return JSON.stringify({
    id,
    at: m.at,
    upd: m.at,
    kind: 'online',
    me: { name: player, deck: '', leader: card(m.me?.leader) },
    opp: { name: opponent, deck: '', leader: card(m.opp?.leader) },
    result: m.result,
    turns: int(m.turns, 99),
    frames: m.frames,
    log: m.log.map((l) => ({ from: l?.from === 'eu' || l?.from === 'oponente' ? l.from : 'sistema', text: String(l?.text ?? '').slice(0, 300) })),
  })
}

export const publicRoutes: Route<Ctx>[] = [
  {
    method: 'GET',
    path: '/api/highlights',
    handler: async ({ req, env }) => {
      const user = await sessionUser(env, req)
      return json({ ...rankHighlights(await listHighlights(env.DB, user), Date.now()), ...(user && isAdmin(env, user) && { admin: true }) })
    },
  },
  {
    method: 'GET',
    path: /^\/api\/highlights\/([\w-]+)\/replay$/,
    handler: async ({ req, env, params }) => {
      const raw = (await canWatch(env.DB, params[0], await sessionUser(env, req))) && (await getReplay(env.DB, params[0]))
      if (!raw) return fail(GONE, 404)
      // Sem cache: se um dos dois tirar a partida, ela some na hora.
      return new Response(`{"match":${raw}}`, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors } })
    },
  },
]

/** Indica uma partida da própria conta. Nada fica público até o oponente autorizar. */
async function nominate({ req, env, user, origin }: AuthCtx) {
  const raw = await req.text()
  if (raw.length > MAX_REPLAY) return fail('Partida grande demais para os destaques.')
  let b: { match?: Sent; vs?: unknown; code?: unknown; low?: unknown; swings?: unknown }
  try {
    b = JSON.parse(raw) ?? {}
  } catch {
    return fail('Dados inválidos.')
  }
  const m = b.match
  const vs = normUser(b.vs)
  const room = cleanCode(b.code, 8)
  if (!m || !Array.isArray(m.frames) || !Array.isArray(m.log) || !m.frames.length || !Number.isFinite(m.at) || (m.result !== 'win' && m.result !== 'loss') || !room || !USER_RE.test(vs) || vs === user) return fail('Dados inválidos.')
  const turns = int(m.turns, 99)
  if (turns < MIN_TURNS) return fail('Partida curta demais para os destaques.')
  if (!(await userExists(env.DB, vs))) return fail('A conta do seu oponente não existe mais.', 404)
  if ((await hasBlocked(env.DB, user, vs)) || (await hasBlocked(env.DB, vs, user))) return fail('Não dá para indicar uma partida contra essa conta.', 403)
  if (!(await rateLimit(env.DB, K.rate('hlrate', user), 10))) return fail('Muitas indicações seguidas. Espere um pouco.', 429)

  const id = randomB64(9)
  const at = Math.min(Date.now(), Math.max(0, Math.round(m.at)))
  const r = await addHighlight(env.DB, { id, player: user, opponent: vs, room, won: m.result === 'win', at, leader: card(m.me?.leader), oppLeader: card(m.opp?.leader), turns, low: int(b.low, 100), swings: int(b.swings, 99) })
  if (r.error !== undefined) return fail(r.error, 409)
  if (r.id === id) {
    try {
      await putReplay(env.DB, id, publicReplay({ ...m, at }, id, user, vs), false)
    } catch (e) {
      await removeHighlight(env.DB, id, user, false)
      throw e
    }
    await sendPush(env.DB, [`user:${vs}`], { title: 'Partida em destaque', body: `${user} quer mostrar uma partida de vocês nos destaques da semana. Você autoriza?`, url: '/?destaques=1', tag: `destaque-${id}` }, origin)
  } else if (r.state === 'shown') await keep(env.DB, r.id)
  return json({ state: r.state })
}
/** Autorizada: o replay passa do prazo curto do pedido para o dos destaques. */
async function keep(db: AuthCtx['env']['DB'], id: string) {
  const raw = await getReplay(db, id)
  if (raw) await putReplay(db, id, raw, true)
}

export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/highlights/pending', handler: async ({ env, user }) => json(await pendingHighlights(env.DB, user)) },
  { method: 'POST', path: '/api/highlights', handler: notSuspended(nominate) },
  {
    method: 'POST',
    path: /^\/api\/highlights\/([\w-]+)\/answer$/,
    handler: async ({ req, env, user, params: [id] }) => {
      const { ok } = await body<{ ok: boolean }>(req)
      if (typeof ok !== 'boolean') return fail('Resposta inválida.')
      if (!(await answerHighlight(env.DB, id, user, ok))) return fail('Esse pedido não existe mais.', 404)
      await (ok ? keep(env.DB, id) : dropReplay(env.DB, id))
      return json({ ok: true })
    },
  },
  {
    method: 'POST',
    path: /^\/api\/highlights\/([\w-]+)\/like$/,
    handler: async ({ req, env, user, params: [id] }) => {
      const likes = await likeHighlight(env.DB, id, user, (await body<{ on: boolean }>(req)).on !== false)
      return likes === null ? fail('Não dá para votar nessa partida.', 409) : json({ likes })
    },
  },
  {
    method: 'DELETE',
    path: /^\/api\/highlights\/([\w-]+)$/,
    handler: async ({ env, user, params: [id] }) => {
      if (!(await removeHighlight(env.DB, id, user, isAdmin(env, user)))) return fail(GONE, 404)
      await dropReplay(env.DB, id)
      return json({ ok: true })
    },
  },
]
