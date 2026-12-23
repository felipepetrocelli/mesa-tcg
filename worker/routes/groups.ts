import { canAddTourney, CHAT_MAX, cleanChat, cleanLink, type GroupInfo } from '../../shared/group.ts'
import { body, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { cleanCode, normUser } from '../core/validate.ts'
import {
  addGroupTourney, addManualGroupLoss, createGroup, deleteGroup, getChat, getGroup, joinGroup, leaveGroup, listGroups, removeChat, removeGroupGame, removeGroupTourney, saveGroup, sendChat, setGroupRole,
} from '../db/groups.ts'
import { K } from '../db/keys.ts'
import { seasonOf } from '../db/profiles.ts'
import { areFriends } from '../db/social.ts'
import { rateLimit } from '../db/store.ts'
import { isAdmin, sessionUser } from '../db/users.ts'
import { sendPush } from '../services/push.ts'
import { notSuspended } from './safety.ts'

const at = (rest = '') => new RegExp(`^/api/groups/([A-Z0-9]{6})${rest}$`)
// Sem letras e números que se confundem (0/O, 1/I).
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ABC[b % ABC.length]).join('')
const NOT_FOUND = 'Grupo não encontrado, ou você não participa dele.'
const STAFF_ONLY = 'Só quem cuida do grupo pode fazer isso.'
/** Membros avisados por pedido: o Worker tem limite de chamadas externas, então o app pede uma página por vez. */
export const PUSH_PAGE = 25

/** O grupo do mês pedido em `?season=` (AAAA-MM ou "all"), para a tela se redesenhar depois de cada mudança. */
async function show({ req, env }: Ctx, user: string | null, code: string) {
  const want = query(req, 'season') ?? ''
  const group = await getGroup(env.DB, code, user, /^(\d{4}-\d{2}|all)$/.test(want) ? want : seasonOf(Date.now()))
  // `admin`: quem cuida do app pode apagar um grupo denunciado sem participar dele.
  return group ? json({ group, admin: !!user && isAdmin(env, user) }) : fail('Não achei esse grupo. Confira o código.', 404)
}
/** Página de recados: os últimos ou, com `before`, os anteriores àquele. */
async function chat({ env, user }: AuthCtx, code: string, before: number | null = null) {
  const page = await getChat(env.DB, code, user, before)
  return page ? json(page) : fail(NOT_FOUND, 404)
}
/** Grupo com o que os membros veem, ou null se a conta não participa. */
async function inside({ env, user }: AuthCtx, code: string) {
  const g = await getGroup(env.DB, code, user, seasonOf(Date.now()))
  return g?.inside ? { ...g, inside: g.inside } : null
}

async function readInfo(req: Request): Promise<GroupInfo | string> {
  const b = await body<GroupInfo>(req)
  const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max)
  const name = text(b.name, 40)
  if (!name) return 'Dê um nome para o grupo.'
  if (b.kind !== 'grupo' && b.kind !== 'loja') return 'Escolha se é um grupo de amigos ou uma loja.'
  const link = cleanLink(b.link)
  if (!link && text(b.link, 200)) return 'Confira o link: ele precisa ser um endereço https.'
  return { kind: b.kind, name, about: text(b.about, 400), place: text(b.place, 80), link }
}

export const publicRoutes: Route<Ctx>[] = [
  // Quem recebe o link vê a apresentação antes de entrar, mesmo sem conta.
  { method: 'GET', path: at(), handler: async (c) => show(c, (await sessionUser(c.env, c.req)) ?? null, c.params[0]) },
]

/** Grupos e lojas. As partidas do app entram sozinhas no ranking (routes/profile.ts). */
export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/groups', handler: async ({ env, user }) => json({ groups: await listGroups(env.DB, user) }) },
  {
    method: 'POST',
    path: '/api/groups',
    handler: notSuspended(async (c) => {
      const info = await readInfo(c.req)
      if (typeof info === 'string') return fail(info)
      if (!(await rateLimit(c.env.DB, K.rate('grrate', c.user), 5))) return fail('Muitos grupos criados seguidos. Espere um pouco.', 429)
      for (let i = 0; i < 5; i++) {
        const code = newCode()
        const problem = await createGroup(c.env.DB, code, c.user, info)
        if (problem === null) return show(c, c.user, code)
        if (problem) return fail(problem)
      }
      return fail('Não consegui criar o grupo. Tente de novo.', 500)
    }),
  },
  {
    method: 'PUT',
    path: at(),
    handler: notSuspended(async (c) => {
      const info = await readInfo(c.req)
      if (typeof info === 'string') return fail(info)
      return (await saveGroup(c.env.DB, c.params[0], c.user, info)) ? show(c, c.user, c.params[0]) : fail(STAFF_ONLY, 403)
    }),
  },
  {
    method: 'DELETE',
    path: at(),
    handler: async ({ env, user, params }) =>
      (await deleteGroup(env.DB, params[0], isAdmin(env, user) ? null : user)) ? json({ ok: true }) : fail('Só o dono do grupo pode apagar.', 403),
  },
  {
    method: 'POST',
    path: at('/join'),
    handler: notSuspended(async (c) => {
      const problem = await joinGroup(c.env.DB, c.params[0], c.user)
      return problem ? fail(problem) : show(c, c.user, c.params[0])
    }),
  },
  {
    method: 'POST',
    path: at('/leave'),
    handler: async ({ env, user, params }) => ((await leaveGroup(env.DB, params[0], user)) ? json({ ok: true }) : fail(NOT_FOUND, 404)),
  },
  {
    // role: 'ajudante', 'membro', 'fora' (tira do grupo) ou null (deixa voltar).
    method: 'POST',
    path: at('/role'),
    handler: async (c) => {
      const b = await body<{ user: string; role: 'ajudante' | 'membro' | 'fora' | null }>(c.req)
      if (b.role !== null && !['ajudante', 'membro', 'fora'].includes(b.role!)) return fail('Função inválida.')
      return (await setGroupRole(c.env.DB, c.params[0], c.user, normUser(b.user), b.role!)) ? show(c, c.user, c.params[0]) : fail(STAFF_ONLY, 403)
    },
  },
  {
    method: 'POST',
    path: at('/invite'),
    handler: notSuspended(async (c) => {
      const { req, env, user, params, origin } = c
      const to = normUser((await body<{ to: string }>(req)).to)
      const g = await inside(c, params[0])
      if (!g) return fail(NOT_FOUND, 404)
      if (!to || !(await areFriends(env.DB, user, to))) return fail('Só dá para convidar amigos.', 403)
      if (!(await rateLimit(env.DB, K.rate('invrate', user), 30))) return fail('Muitos convites seguidos. Espere um pouco.', 429)
      const sent = await sendPush(env.DB, [`user:${to}`], { title: 'Convite para um grupo', body: `${user} chamou você para "${g.name}".`, url: `/?grupo=${g.code}`, tag: `grupo-${g.code}` }, origin)
      return json({ sent })
    }),
  },
  {
    method: 'GET',
    path: at('/chat'),
    handler: (c) => {
      const before = query(c.req, 'before') ?? ''
      return chat(c, c.params[0], /^\d{1,15}$/.test(before) ? Number(before) : null)
    },
  },
  {
    method: 'POST',
    path: at('/chat'),
    handler: notSuspended(async (c) => {
      const text = cleanChat((await body<{ text: string }>(c.req)).text)
      if (!text) return fail('Escreva o recado.')
      // O banco conta letras; aqui um emoji pode valer duas ou mais, então nunca passa do limite de lá.
      if (text.length > CHAT_MAX) return fail(`O recado passou de ${CHAT_MAX} letras.`)
      const problem = await sendChat(c.env.DB, c.params[0], c.user, text)
      return problem ? fail(problem, problem === NOT_FOUND ? 404 : 429) : chat(c, c.params[0])
    }),
  },
  {
    method: 'DELETE',
    path: at('/chat/(\\d{1,15})'),
    handler: async ({ env, user, params }) =>
      (await removeChat(env.DB, params[0], isAdmin(env, user) ? null : user, Number(params[1]))) ? json({ ok: true }) : fail('Esse recado já foi apagado, ou não é seu.', 404),
  },
  {
    // Só quem perdeu registra: ninguém inventa a própria vitória.
    method: 'POST',
    path: at('/loss'),
    handler: async (c) => {
      const to = normUser((await body<{ to: string }>(c.req)).to)
      const g = await inside(c, c.params[0])
      if (!g) return fail(NOT_FOUND, 404)
      if (to === c.user || !g.inside.people.some((p) => p.user === to)) return fail('Essa pessoa não está no grupo.')
      if (!(await addManualGroupLoss(c.env.DB, g.code, c.user, to)))
        return fail('Não contou: ou vocês já chegaram ao limite de partidas da dupla neste mês, ou essa derrota já foi registrada há menos de 10 minutos.', 409)
      return show(c, c.user, g.code)
    },
  },
  {
    method: 'DELETE',
    path: at('/games/(\\d{1,15})'),
    handler: async (c) =>
      (await removeGroupGame(c.env.DB, c.params[0], c.user, Number(c.params[1]))) ? show(c, c.user, c.params[0]) : fail('Só quem venceu ou quem cuida do grupo pode tirar a partida.', 403),
  },
  {
    // O app cria o torneio em /api/tourney e depois põe aqui o código dele.
    method: 'POST',
    path: at('/tourneys'),
    handler: notSuspended(async (c) => {
      const b = await body<{ code: string; starts: number | null }>(c.req)
      const g = await inside(c, c.params[0])
      if (!g) return fail(NOT_FOUND, 404)
      if (!canAddTourney(g)) return fail('Nesta loja, só a equipe marca torneios.', 403)
      const code = cleanCode(b.code, 5)
      const r = code.length === 5 ? await c.env.TOURNEY.get(c.env.TOURNEY.idFromName(code)).fetch(new Request(`https://t/${code}`)) : null
      if (!r?.ok) return fail('Torneio não encontrado. Confira o código.', 404)
      const name = String(((await r.json()) as { data?: { name?: string } }).data?.name ?? '').slice(0, 40) || 'Torneio'
      const starts = Number.isFinite(b.starts) && b.starts! > 0 && b.starts! < Date.now() + 366 * 86400_000 ? Math.round(b.starts!) : null
      if (!(await addGroupTourney(c.env.DB, g.code, c.user, code, name, starts))) return fail('Esse torneio já está em um grupo.', 409)
      return show(c, c.user, g.code)
    }),
  },
  {
    method: 'DELETE',
    path: at('/tourneys/([A-Z0-9]{5})'),
    handler: async (c) => ((await removeGroupTourney(c.env.DB, c.params[0], c.user, c.params[1])) ? show(c, c.user, c.params[0]) : fail(STAFF_ONLY, 403)),
  },
  {
    // Avisa os membros do torneio novo, uma página (?page=) por pedido e uma vez só cada. `more`: falta gente.
    method: 'POST',
    path: at('/tourneys/([A-Z0-9]{5})/notify'),
    handler: notSuspended(async (c) => {
      const { req, env, user, params, origin } = c
      const g = await inside(c, params[0])
      const t = g?.inside.tourneys.find((x) => x.code === params[1])
      if (!g || !t || t.by !== user) return fail(NOT_FOUND, 404)
      const page = Math.max(0, Math.min(20, Math.trunc(Number(query(req, 'page'))) || 0))
      const people = g.inside.people.map((p) => p.user).filter((u) => u !== user)
      const more = people.length > (page + 1) * PUSH_PAGE
      if (!(await rateLimit(env.DB, K.rate('grpush', `${t.code}${page}`), 1, 7 * 86400))) return json({ sent: 0, more })
      const to = people.slice(page * PUSH_PAGE, (page + 1) * PUSH_PAGE).map((u) => `user:${u}`)
      const sent = await sendPush(env.DB, to, { title: `Torneio novo em ${g.name}`, body: `"${t.name}": veja na página do grupo e entre.`, url: `/?grupo=${g.code}`, tag: `grupo-t-${t.code}` }, origin)
      return json({ sent, more })
    }),
  },
]
