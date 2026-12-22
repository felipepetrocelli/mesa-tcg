/** Desafio do dia: uma mesa pronta, igual para todos, em que dá para vencer neste turno contra qualquer defesa. */
import { dayOf } from '../../../shared/goals'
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

/** Dia do desafio nº 1, em Brasília. */
export const FIRST_DAY = '2026-12-22'
const DAY = 86400_000
/** Número do desafio de hoje (1, 2, 3…): o mesmo no mundo todo, troca à meia-noite de Brasília. */
export const dailyNumber = (now: number) => Math.max(1, Math.round((Date.parse(dayOf(now)) - Date.parse(FIRST_DAY)) / DAY) + 1)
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

// ---- Progresso neste navegador ----
const KEY = 'mesa.daily.v1'
export type DailyLog = {
  /** Desafio em andamento: tentativas já perdidas. */
  n: number
  tries: number
  /** Viu a solução: resolver depois não conta. */
  seen?: boolean
  solved?: boolean
  /** Pediu dica neste desafio. */
  hint?: boolean
  /** Dias seguidos resolvendo, o último resolvido e o total. */
  streak: number
  last: number
  total: number
}
const EMPTY: DailyLog = { n: 0, tries: 0, streak: 0, last: 0, total: 0 }
/** O registro visto hoje: desafio novo zera as tentativas; pular um dia zera a sequência. */
export function forDay(l: DailyLog, n: number): DailyLog {
  const streak = l.last >= n - 1 ? l.streak : 0
  return l.n === n ? { ...l, streak } : { n, tries: 0, streak, last: l.last, total: l.total }
}
export const failed = (l: DailyLog): DailyLog => (l.solved ? l : { ...l, tries: l.tries + 1 })
export const gaveUp = (l: DailyLog): DailyLog => (l.solved ? l : { ...l, seen: true })
export function solved(l: DailyLog): DailyLog {
  if (l.solved || l.seen) return l
  return { ...l, tries: l.tries + 1, solved: true, streak: l.last === l.n - 1 ? l.streak + 1 : 1, last: l.n, total: l.total + 1 }
}
export function readDaily(now = Date.now()): DailyLog {
  let l = EMPTY
  try {
    l = { ...EMPTY, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<DailyLog>) }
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
/** Texto para mandar aos amigos, sem estragar a solução. */
export const shareText = (l: DailyLog, url: string) =>
  `Playmat Live · Desafio do dia nº ${l.n}\n${l.solved ? `✅ Resolvi em ${l.tries} ${l.tries === 1 ? 'tentativa' : 'tentativas'}${l.hint ? ' (com dica)' : ''}${l.streak > 1 ? ` · 🔥 ${l.streak} dias seguidos` : ''}` : '🤔 Ainda não achei a jogada'}\nE você, acha a jogada que vence? ${url}`
