/**
 * Conquistas e missões da semana neste navegador.
 * Cada partida terminada entra numa fila. Com login, a fila vai para a conta e o servidor soma;
 * sem login, o progresso é a soma da própria fila, e ela sobe inteira quando a pessoa entrar.
 */
import { applyMatches, emptyGoals, type GoalMatch, type GoalNews, type GoalState } from '../../../shared/goals'
import { accountAvailable, call, loadSession, type Session } from '../account/account'
import type { Match } from '../game/history'
import { loadStats } from '../profile/stats'

const KEY = 'mesa.goals.v1'
const MAX_QUEUE = 2000
/** O servidor aceita até 500 partidas por pedido. */
const BATCH = 500
const MAX_SENT = 200
type Store = { queue: GoalMatch[]; sent: string[] }

function load(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Store | null
    if (s) return s
  } catch {
    /* começa de novo */
  }
  // Primeira vez: as partidas já jogadas neste navegador contam para as conquistas.
  const old = loadStats().flatMap((r): GoalMatch[] => (r.kind === 'solo' ? [] : [{ id: r.id, at: r.at, kind: r.kind, won: r.result === 'win', leader: r.leader ?? '', turns: r.turns }]))
  const s = { queue: old.slice(0, BATCH).reverse(), sent: [] }
  save(s)
  return s
}
function save(s: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ queue: s.queue.slice(-MAX_QUEUE), sent: s.sent.slice(-MAX_SENT) }))
  } catch {
    /* sem espaço: ignora */
  }
}

/** Progresso mostrado na tela: de quem é (null = sem conta) e o erro, se o servidor não respondeu. */
export type GoalView = { user: string | null; state: GoalState | null; error?: string }
let view: GoalView = { user: null, state: null }
const viewSubs = new Set<() => void>()
const newsSubs = new Set<(n: GoalNews) => void>()
export const goalView = () => view
export function onGoalView(cb: () => void) {
  viewSubs.add(cb)
  return () => void viewSubs.delete(cb)
}
/** Missão ou conquista cumprida agora (para o aviso na tela). */
export function onGoalNews(cb: (n: GoalNews) => void) {
  newsSubs.add(cb)
  return () => void newsSubs.delete(cb)
}
function show(v: GoalView, news?: GoalNews) {
  view = v
  viewSubs.forEach((f) => f())
  if (news && (news.missions.length || news.achievements.length)) newsSubs.forEach((f) => f(news))
}

const guest = (s: Store) => applyMatches(emptyGoals(), s.queue).state

/** Manda a fila para a conta (se houver algo) e traz o progresso. */
async function syncAccount(session: Session) {
  for (;;) {
    const batch = load().queue.slice(0, BATCH)
    const r = batch.length
      ? await call<{ state: GoalState; news: GoalNews }>('/api/goals', { method: 'POST', token: session.token, body: JSON.stringify({ matches: batch }) })
      : { ...(await call<{ state: GoalState }>('/api/goals', { token: session.token })), news: undefined }
    // Relê: outra partida pode ter entrado enquanto o pedido ia.
    const ids = new Set(batch.map((m) => m.id))
    const s = load()
    const left = s.queue.filter((m) => !ids.has(m.id))
    if (batch.length) save({ queue: left, sent: [...s.sent, ...ids] })
    // Saiu ou trocou de conta no meio: este progresso não é mais o da tela.
    if (loadSession()?.user !== session.user) return
    show({ user: session.user, state: r.state }, r.news)
    if (!left.length) return
  }
}

let running: Promise<void> = Promise.resolve()
/** Atualiza o progresso (um pedido por vez, para uma resposta antiga não passar na frente). */
export function refreshGoals(): Promise<void> {
  running = running.then(async () => {
    const session = accountAvailable ? loadSession() : null
    if (!session) return show({ user: null, state: guest(load()) })
    if (view.user !== session.user) show({ user: session.user, state: null })
    await syncAccount(session).catch((e: Error) => show({ ...view, error: e.message }))
  })
  return running
}

/** Fim de partida: chamado a cada gravação do histórico; conta uma vez por partida. */
export function recordGoal(m: Match) {
  if (!m.result || m.kind === 'solo' || m.watched) return
  const s = load()
  if (s.sent.includes(m.id) || s.queue.some((x) => x.id === m.id)) return
  const ev: GoalMatch = { id: m.id, at: Date.now(), kind: m.kind, won: m.result === 'win', leader: m.me.leader ?? '', turns: m.turns, ...(m.level ? { level: m.level } : {}) }
  const next = { ...s, queue: [...s.queue, ev] }
  save(next)
  if (accountAvailable && loadSession()) void refreshGoals()
  else {
    const r = applyMatches(guest(s), [ev])
    show({ user: null, state: r.state }, r.news)
  }
}
