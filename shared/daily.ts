/** Desafio do dia: o que o site e o servidor precisam combinar. Sem tela e sem banco. */
import { dayOf } from './goals.ts'

/** Dia do desafio nº 1, em Brasília. */
export const FIRST_DAY = '2026-12-22'
const DAY = 86400_000
/** Número do desafio de hoje (1, 2, 3…): o mesmo no mundo todo, troca à meia-noite de Brasília. */
export const dailyNumber = (now: number) => Math.max(1, Math.round((Date.parse(dayOf(now)) - Date.parse(FIRST_DAY)) / DAY) + 1)

/** Um desafio como a conta guarda. ranked = vale no ranking (o servidor viu a tentativa começar e a solução não foi aberta). */
export type DailyPlay = { tries: number; hint: boolean; seen: boolean; solved: boolean; ranked: boolean }
/** Progresso da conta: o desafio pedido e os números de todos os resolvidos. */
export type DailyAccount = { n: number; play: DailyPlay | null; days: number[] }
/** O que o app avisa durante o desafio: começou uma tentativa, pediu dica, abriu a solução, venceu. */
export const DAILY_EVENTS = ['start', 'hint', 'seen', 'solved'] as const
export type DailyEvent = (typeof DAILY_EVENTS)[number]

/** Empatados dividem a posição (`pos`). */
export type DailyRankRow = { user: string; pos: number; tries: number; hint: boolean }
/** me = a minha linha, mesmo fora das primeiras. total = quantos entraram no ranking. */
export type DailyRanking = { n: number; list: DailyRankRow[]; me: DailyRankRow | null; total: number }

/** Um lado da mesa, compacto. Cartas em campo: "OP01-001", com "*" se descansada. Pilhas: "OP01-001x3 OP01-002". */
export type PuzzleSide = {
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
export type PuzzleLevel = 1 | 2 | 3
/** Mesa pronta em que dá para vencer neste turno: a do desafio do dia e a dos desafios entre amigos. */
export type Puzzle = { level: PuzzleLevel; turn: number; me: PuzzleSide; opp: PuzzleSide }
