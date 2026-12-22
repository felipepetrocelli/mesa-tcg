/** Desafio do dia: uma mesa pronta, igual para todos, em que dá para vencer neste turno contra qualquer defesa. */
import { dailyNumber, type DailyAccount } from '../../../shared/daily'
import { donDeckSize } from './handCounter'
import type { VCard, VState } from './virtual'

/** Um lado da mesa, compacto. Cartas em campo: "OP01-001", com "*" se descansada. Pilhas: "OP01-001x3 OP01-002". */
export type DailySide = {
  leader: string
  chars?: string[]
  stage?: string
  hand: string[]
  /** Da carta de cima para a de baixo (a de cima é a primeira a sair). */
  life: string[]
  trash?: string
  deck: string
  don: number
  donRested?: number
}
export type Level = 1 | 2 | 3
export const LEVEL_NAME: Record<Level, string> = { 1: 'Fácil', 2: 'Médio', 3: 'Difícil' }
export type Daily = { level: Level; turn: number; me: DailySide; opp: DailySide }

export { dailyNumber }
export const dailyOf = (list: Daily[], n: number): Daily => list[(n - 1) % list.length]

const pile = (t: string | undefined) => (t ? t.split(' ') : []).flatMap((p) => {
  const [id, n] = p.split('x')
  return Array<string>(Number(n ?? 1)).fill(id)
})
export const packPile = (ids: string[]) => {
  const n = new Map<string, number>()
  for (const id of ids) n.set(id, (n.get(id) ?? 0) + 1)
  return [...n].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, k]) => (k > 1 ? `${id}x${k}` : id)).join(' ')
}

function side(d: DailySide, tag: string, name: string, turn: number): VState {
  let i = 0
  const v = (id: string): VCard => ({ uid: `${tag}${i++}`, id })
  const field = (t: string): VCard => ({ ...v(t.replace('*', '')), don: 0, rested: t.endsWith('*'), playedTurn: turn - 3 })
  const donRested = d.donRested ?? 0
  return {
    evs: [],
    deckName: name,
    leader: { ...field(d.leader), playedTurn: undefined },
    chars: (d.chars ?? []).map(field),
    stage: d.stage ? field(d.stage) : null,
    // Na partida a última da lista é a de cima.
    life: d.life.map(v).reverse(),
    hand: d.hand.map(v),
    deck: pile(d.deck).map(v),
    trash: pile(d.trash).map(v),
    donDeck: Math.max(0, donDeckSize(d.leader) - d.don - donRested),
    donActive: d.don,
    donRested,
    mulliganUsed: true,
    started: true,
    lastTurnDone: turn,
  }
}
/** A mesa do desafio: [você, oponente]. As cartas têm sempre os mesmos uids. */
export const dailyStart = (d: Daily): [VState, VState] => [side(d.me, 'm', 'Desafio do dia', d.turn), side(d.opp, 'o', 'Oponente do desafio', d.turn)]

// ---- Progresso (neste navegador; com login, dailySync.ts junta com o da conta) ----
const KEY = 'mesa.daily.v1'
export type DailyLog = {
  /** Desafio em andamento: tentativas começadas (recomeçar a mesa também conta). */
  n: number
  tries: number
  /** Viu a solução: resolver depois não conta. */
  seen?: boolean
  solved?: boolean
  /** Pediu dica neste desafio. */
  hint?: boolean
  /** A vitória entrou no ranking (quem diz é o servidor). */
  ranked?: boolean
  /** Números dos desafios resolvidos. */
  days: number[]
  /** Conta com que este registro já foi juntado (ausente: jogado sem conta). */
  acc?: string
}
const EMPTY: DailyLog = { n: 0, tries: 0, days: [] }
/** O registro visto hoje: desafio novo zera as tentativas. */
export const forDay = (l: DailyLog, n: number): DailyLog => (l.n === n ? l : { n, tries: 0, days: l.days, acc: l.acc })
/** Dias seguidos resolvendo, até hoje ou até ontem (o de hoje ainda dá tempo). */
export function streakOf(l: DailyLog): number {
  const days = new Set(l.days)
  let n = days.has(l.n) ? l.n : l.n - 1
  let k = 0
  while (days.has(n--)) k++
  return k
}
export const began = (l: DailyLog): DailyLog => (l.solved ? l : { ...l, tries: l.tries + 1 })
export const hinted = (l: DailyLog): DailyLog => (l.solved ? l : { ...l, hint: true })
export const gaveUp = (l: DailyLog): DailyLog => (l.solved ? l : { ...l, seen: true })
export const solved = (l: DailyLog): DailyLog => (l.solved || l.seen ? l : { ...l, solved: true, days: [...l.days.filter((d) => d !== l.n), l.n] })

export function readDaily(now = Date.now()): DailyLog {
  let l = EMPTY
  try {
    const { streak = 0, last = 0, ...v } = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<DailyLog> & { streak?: number; last?: number }
    // Até 22/12/2026 ficavam só o último dia resolvido e o tamanho da sequência.
    l = { ...EMPTY, ...v, days: v.days ?? Array.from({ length: streak }, (_, i) => last - i) }
  } catch {
    /* registro estragado: começa de novo */
  }
  return forDay(l, dailyNumber(now))
}
export function writeDaily(l: DailyLog) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l))
  } catch {
    /* sem espaço */
  }
}

/** O registro deste navegador que pode subir para a conta: o de outra conta não se mistura. */
export const mineOf = (l: DailyLog, user: string): DailyLog => (l.acc && l.acc !== user ? { n: l.n, tries: 0, days: [], acc: user } : { ...l, acc: user })
/** Junta o que veio da conta ao registro: vale o maior número de tentativas e tudo o que já foi resolvido. */
export function withAccount(l: DailyLog, user: string, a: DailyAccount): DailyLog {
  const m = mineOf(l, user)
  const p = a.n === m.n ? a.play : null
  return {
    ...m,
    days: [...new Set([...m.days, ...a.days])].sort((x, y) => x - y),
    ...(p ? { tries: p.solved ? p.tries : Math.max(m.tries, p.tries), hint: m.hint || p.hint, seen: m.seen || p.seen, solved: m.solved || p.solved, ranked: p.ranked } : {}),
  }
}

/** Texto para mandar aos amigos, sem estragar a solução. */
export function shareText(l: DailyLog, url: string) {
  const streak = streakOf(l)
  return `Playmat Live · Desafio do dia nº ${l.n}\n${l.solved ? `✅ Resolvi em ${l.tries} ${l.tries === 1 ? 'tentativa' : 'tentativas'}${l.hint ? ' (com dica)' : ''}${streak > 1 ? ` · 🔥 ${streak} dias seguidos` : ''}` : '🤔 Ainda não achei a jogada'}\nE você, acha a jogada que vence? ${url}`
}
