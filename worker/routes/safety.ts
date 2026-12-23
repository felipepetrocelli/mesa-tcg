import type { Block, Reason, ReportedMessage } from '../../shared/reports.ts'
import { REASONS, SUSPEND_DAYS, suspendedText } from '../../shared/reports.ts'
import { randomB64 } from '../core/crypto.ts'
import { body, clientIp, fail, json, query } from '../core/http.ts'
import type { AuthCtx, Ctx, Route } from '../core/router.ts'
import { cleanCode, normUser, USER_RE } from '../core/validate.ts'
import { addBlock, getBlocks, MAX_BLOCKS, removeBlock } from '../db/blocks.ts'
import { listFeedback, saveFeedback, setFeedbackDone } from '../db/feedback.ts'
import { chatMessage } from '../db/groups.ts'
import { K } from '../db/keys.ts'
import { rateLimit } from '../db/store.ts'
import { addSuspension, getSuspension, listSuspensions, removeSuspension } from '../db/suspensions.ts'
import { isAdmin, sessionUser, userExists } from '../db/users.ts'
import type { Env } from '../core/env.ts'
import { matchedOpponent } from '../durable/matchmaker.ts'

/** De quem se fala: `code` + `qid` (partida rápida, conferida pelo servidor) ou `acc` (conta que o app do outro informou, ou digitada). */
type Target = { code: string; qid: string; acc: string; name: string }

async function resolve(env: Env, b: Partial<Target>) {
  const code = cleanCode(b.code, 8)
  const opp = code && b.qid ? await matchedOpponent(env, code, String(b.qid).slice(0, 40)) : null
  if (opp) return { user: opp.user && (await userExists(env.DB, opp.user)) ? opp.user : null, browser: opp.browser, name: opp.name, code, verified: true }
  const acc = normUser(b.acc)
  const user = USER_RE.test(acc) && (await userExists(env.DB, acc)) ? acc : null
  return { user, browser: null, name: String(b.name ?? '').trim().slice(0, 24) || acc.slice(0, 24), code, verified: false }
}

/** Para rotas que alcançam outros jogadores (convite, amizade, deck, liga): conta suspensa não passa. */
export const notSuspended =
  (handler: Route<AuthCtx>['handler']): Route<AuthCtx>['handler'] =>
  async (c) => {
    const s = await getSuspension(c.env.DB, c.user)
    return s ? fail(suspendedText(s), 403) : handler(c)
  }
const adminOnly =
  (handler: Route<AuthCtx>['handler']): Route<AuthCtx>['handler'] =>
  (c) =>
    isAdmin(c.env, c.user) ? handler(c) : fail('Só para quem cuida do app.', 403)

/** Denunciar e bloquear funcionam também sem conta, porque a partida rápida é aberta a todos. */
export const publicRoutes: Route<Ctx>[] = [
  {
    // A denúncia cai na caixa "Bugs e sugestões" do admin.
    method: 'POST',
    path: '/api/report',
    handler: async ({ req, env }) => {
      const b = await body<Target & { reason: string; text: string; group: string; msg: number }>(req)
      const reason = String(b.reason ?? '') as Reason
      if (!Object.hasOwn(REASONS, reason)) return fail('Escolha o motivo da denúncia.')
      const text = String(b.text ?? '').trim().slice(0, 2000)
      if (reason === 'outro' && text.length < 5) return fail('Conte o que aconteceu.')
      if (!(await rateLimit(env.DB, K.rate('denrate', clientIp(req)), 10))) return fail('Muitas denúncias seguidas. Tente de novo daqui a uma hora.', 429)
      const user = await sessionUser(env, req)
      // Recado de grupo: o servidor busca o texto e o autor, e só para quem é membro.
      const m = b.msg ? (user && Number.isSafeInteger(b.msg) ? await chatMessage(env.DB, cleanCode(b.group, 6), user, b.msg) : null) : undefined
      if (m === null) return fail('Esse recado já foi apagado.', 404)
      const { user: author, ...message } = m ?? {}
      const t = author ? { user: author, browser: null, name: author, code: '', verified: true } : await resolve(env, b)
      if (!t.name) return fail('Não consegui saber quem é esse jogador.')
      if (t.user && t.user === user) return fail('Essa conta é a sua.')
      const at = Date.now()
      await saveFeedback(env.DB, {
        id: K.feedback(at, randomB64(4)), at, kind: 'denuncia', text, contact: '', info: '', user, done: false,
        reported: t.user,
        report: { reason, name: t.name, code: t.code, verified: t.verified, browser: t.browser, ...(m && { message: message as ReportedMessage }) },
      })
      return json({ ok: true })
    },
  },
  {
    // Com conta, o bloqueio fica no servidor. Sem conta (`saved: false`), o app guarda no navegador.
    method: 'POST',
    path: '/api/blocks',
    handler: async ({ req, env }) => {
      if (!(await rateLimit(env.DB, K.rate('blkrate', clientIp(req)), 60))) return fail('Muitos bloqueios seguidos. Tente de novo daqui a uma hora.', 429)
      const [t, user] = [await resolve(env, await body<Target>(req)), await sessionUser(env, req)]
      if (!t.user && !t.browser) return fail(t.verified ? 'Não dá para bloquear esse jogador.' : 'Não achei essa conta. Confira o nome.', 404)
      if (t.user && t.user === user) return fail('Essa conta é a sua.')
      const block: Block = { id: randomB64(9), user: t.user, browser: t.browser, name: t.name, at: Date.now() }
      if (user) {
        if ((await getBlocks(env.DB, user)).length >= MAX_BLOCKS) return fail(`Lista de bloqueados cheia (${MAX_BLOCKS}). Desbloqueie alguém antes.`)
        await addBlock(env.DB, user, block)
      }
      return json({ block, saved: !!user })
    },
  },
]

export const authRoutes: Route<AuthCtx>[] = [
  { method: 'GET', path: '/api/blocks', handler: async ({ env, user }) => json({ blocks: await getBlocks(env.DB, user) }) },
  {
    method: 'DELETE',
    path: '/api/blocks',
    handler: async ({ req, env, user }) => {
      await removeBlock(env.DB, user, query(req, 'id') ?? '')
      return json({ ok: true })
    },
  },
  { method: 'GET', path: '/api/admin/suspensions', handler: adminOnly(async ({ env }) => json({ list: await listSuspensions(env.DB) })) },
  {
    // Suspende a partir de uma denúncia (`report` = id da mensagem: conta e navegador vêm dela) ou pelo nome da conta (`user`).
    method: 'POST',
    path: '/api/admin/suspensions',
    handler: adminOnly(async ({ req, env }) => {
      const b = await body<{ report: string; user: string; days: number; reason: string }>(req)
      const reason = String(b.reason ?? '').trim().replace(/[.\s]+$/, '').slice(0, 200)
      if (reason.length < 3) return fail('Escreva o motivo. A pessoa vai ler.')
      if (!SUSPEND_DAYS.includes(b.days as never)) return fail('Escolha por quanto tempo.')
      const from = b.report ? (await listFeedback(env.DB)).find((f) => f.id === b.report && f.report) : null
      if (b.report && !from) return fail('Denúncia não encontrada.', 404)
      const user = from ? (from.reported ?? null) : normUser(b.user)
      const browser = from?.report?.browser ?? null
      if (!from && !(USER_RE.test(user!) && (await userExists(env.DB, user!)))) return fail('Não achei essa conta. Confira o nome.', 404)
      if (!user && !browser) return fail('Esse jogador entrou sem conta e não dá para saber quem é.')
      if (user && isAdmin(env, user)) return fail('A conta de quem cuida do app não pode ser suspensa.', 403)
      const at = Date.now()
      await addSuspension(env.DB, { id: randomB64(9), user, browser, name: from?.report?.name ?? user!, reason, at, until: b.days ? at + b.days * 86400_000 : null })
      if (from) await setFeedbackDone(env.DB, from.id, true)
      return json({ list: await listSuspensions(env.DB) })
    }),
  },
  {
    method: 'DELETE',
    path: '/api/admin/suspensions',
    handler: adminOnly(async ({ req, env }) =>
      (await removeSuspension(env.DB, query(req, 'id') ?? '')) ? json({ list: await listSuspensions(env.DB) }) : fail('Essa suspensão já acabou.', 404)),
  },
]
