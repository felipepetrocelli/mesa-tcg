import { toGame, type GameId } from '../../shared/games.ts'
import { timeProblem } from '../../shared/meetups.ts'
import { body, fail, json } from '../core/http.ts'
import type { AuthCtx, Route } from '../core/router.ts'
import { modeProblem, normUser } from '../core/validate.ts'
import { hasBlocked } from '../db/blocks.ts'
import { K } from '../db/keys.ts'
import { acceptMeetup, addMeetup, enterMeetup, listMeetups, moveMeetup, removeMeetup } from '../db/meetups.ts'
import { areFriends } from '../db/social.ts'
import { rateLimit } from '../db/store.ts'
import { sendPush } from '../services/push.ts'
import { ofGame, timedMsg } from '../services/reminders.ts'
import { notSuspended } from './safety.ts'

const ID = '([A-Z0-9]{8})'
// O código é o da sala. Sem letras e números que se confundem (0/O, 1/I), com 8 posições: fica valendo por dias, e quem o acerta pode assistir.
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ABC[b % ABC.length]).join('')
const BUSY = 'Muitos convites seguidos. Espere um pouco.'
const modeText = (m: string) => (m === 'fisico' ? 'com cartas físicas' : 'com deck digital')

/** Avisa o outro jogador; devolve em quantos aparelhos chegou. */
const tell = ({ env, origin }: AuthCtx, to: string, title: string, text: string, m: { at: number; id: string; game?: GameId }) => sendPush(env.DB, [`user:${to}`], timedMsg(title, text, m), origin)

/** Agenda: marcar partida com um amigo, responder, trocar o horário e abrir a sala. Os lembretes saem de services/reminders.ts. */
export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/meetups', handler: async ({ env, user }) => json({ meetups: await listMeetups(env.DB, user) }) },
  {
    method: 'POST',
    path: '/api/meetups',
    handler: notSuspended(async (c) => {
      const { env, user } = c
      const b = await body<{ to: string; at: number; mode: string; game: string }>(c.req)
      const game = toGame(b.game)
      // Os outros jogos são só com cartas físicas.
      if (game !== 'onepiece') b.mode = 'fisico'
      const gone = modeProblem(env, b.mode)
      if (gone) return fail(gone)
      const to = normUser(b.to)
      const problem = timeProblem(b.at)
      if (problem) return fail(problem)
      if (b.mode !== 'virtual' && b.mode !== 'fisico') return fail('Escolha como vocês vão jogar.')
      if (!to || to === user || !(await areFriends(env.DB, user, to))) return fail('Só dá para marcar partida com amigos.', 403)
      if ((await hasBlocked(env.DB, user, to)) || (await hasBlocked(env.DB, to, user))) return fail('Só dá para marcar partida com amigos.', 403)
      if (!(await rateLimit(env.DB, K.rate('invrate', user), 30))) return fail(BUSY, 429)
      for (let i = 0; i < 5; i++) {
        const { meetup, error } = await addMeetup(env.DB, newId(), user, to, b.mode, b.at!, game)
        if (error) return fail(error, 409)
        if (meetup) return json({ meetup, sent: await tell(c, to, 'Partida marcada?', `${user} quer jogar${ofGame(game)} com você ${modeText(b.mode)}: {quando}. Você pode?`, meetup) })
      }
      return fail('Não consegui marcar a partida. Tente de novo.', 500)
    }),
  },
  {
    // `at`: o horário que a pessoa está vendo. Se o outro mudou nesse meio tempo, não vale.
    method: 'POST',
    path: new RegExp(`^/api/meetups/${ID}/accept$`),
    handler: notSuspended(async (c) => {
      const at = Number((await body<{ at: number }>(c.req)).at)
      const m = Number.isSafeInteger(at) ? await acceptMeetup(c.env.DB, c.params[0], c.user, at) : null
      if (!m) return fail('Essa partida mudou ou foi desmarcada. Confira o horário na agenda.', 409)
      return json({ meetup: m, sent: await tell(c, m.with, 'Partida confirmada', `${c.user} aceitou: {quando}.`, m) })
    }),
  },
  {
    method: 'POST',
    path: new RegExp(`^/api/meetups/${ID}/move$`),
    handler: notSuspended(async (c) => {
      const { at } = await body<{ at: number }>(c.req)
      const problem = timeProblem(at)
      if (problem) return fail(problem)
      if (!(await rateLimit(c.env.DB, K.rate('invrate', c.user), 30))) return fail(BUSY, 429)
      const { meetup, error } = await moveMeetup(c.env.DB, c.params[0], c.user, at!)
      if (!meetup) return fail(error!, 409)
      return json({ meetup, sent: await tell(c, meetup.with, 'Outro horário', `${c.user} propôs outro horário para a partida: {quando}. Você pode?`, meetup) })
    }),
  },
  {
    // Recusar ou desmarcar. Repetir não dá erro: o resultado é o mesmo.
    method: 'DELETE',
    path: new RegExp(`^/api/meetups/${ID}$`),
    handler: async (c) => {
      const m = await removeMeetup(c.env.DB, c.params[0], c.user)
      if (m && m.at > Date.now()) {
        const no = m.status === 'pending' && !m.mine
        await tell(c, m.with, no ? 'Partida recusada' : 'Partida desmarcada', no ? `${c.user} não pode jogar: {quando}.` : `${c.user} desmarcou a partida: {quando}.`, m)
      }
      return json({ ok: true })
    },
  },
  {
    // Quem marcou cria a sala; o outro entra nela. Chegou primeiro? O outro recebe um aviso.
    method: 'POST',
    path: new RegExp(`^/api/meetups/${ID}/enter$`),
    handler: notSuspended(async (c) => {
      const m = await enterMeetup(c.env.DB, c.params[0], c.user)
      if (!m) return fail('A sala abre 30 minutos antes do horário combinado. Confira a agenda.', 409)
      if (m.call) await tell(c, m.with, 'Seu oponente chegou', `${c.user} já está na sala esperando você.`, m)
      return json({ code: m.id, host: m.host })
    }),
  },
]
