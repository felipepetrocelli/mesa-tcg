/** Desafios entre amigos: formato da mesa e limites, usados pelo site e pelo servidor. Sem tela e sem banco. */
import type { DailyPlay, Puzzle, PuzzleSide } from './daily.ts'

export const CHALLENGE_CODE = /^[A-Z0-9]{6}$/
export const MAX_TITLE = 50
/** Cartas por lugar da mesa. */
export const MAX_ZONE = { chars: 5, hand: 10, life: 6, trash: 40, deck: 60 } as const
export const MAX_DON = 10
/** Para quantos amigos dá para mandar de uma vez. */
export const MAX_SEND = 100

export type ChallengePlay = Omit<DailyPlay, 'ranked'>
/** Uma linha do placar do desafio: tries 0 = ainda não jogou. */
export type ChallengeResult = ChallengePlay & { user: string }
/** results: null para quem abriu pelo link e ainda não jogou. */
export type Challenge = { code: string; title: string; author: string; at: number; board: Puzzle; me: ChallengePlay | null; results: ChallengeResult[] | null }
/** total = quantos receberam ou jogaram. */
export type ChallengeSummary = { code: string; title: string; author: string; at: number; level: number; leaders: [string, string]; me: ChallengePlay | null; solved: number; total: number }

const CARD = /^[A-Z0-9]{1,6}-\d{3}[A-Za-z0-9_]{0,6}$/
const FIELD = /^[A-Z0-9]{1,6}-\d{3}[A-Za-z0-9_]{0,6}\*?$/
const ids = (x: unknown, max: number, re = CARD) => (Array.isArray(x) && x.length <= max && x.every((c) => typeof c === 'string' && re.test(c)) ? (x as string[]) : null)
const int = (x: unknown, max: number) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max ? (x as number) : null)
/** Pilha compacta ("OP01-001x3 OP01-002"). */
const pile = (x: unknown, max: number) => {
  if (typeof x !== 'string' || x.length > 1500) return null
  const parts = x ? x.split(' ') : []
  let n = 0
  for (const p of parts) {
    const m = /^([^x]+)(?:x(\d{1,2}))?$/.exec(p)
    if (!m || !CARD.test(m[1])) return null
    n += Number(m[2] ?? 1)
  }
  return n <= max ? x : null
}

function cleanSide(x: unknown): PuzzleSide | null {
  if (!x || typeof x !== 'object') return null
  const s = x as Partial<PuzzleSide>
  const [chars, hand, life] = [ids(s.chars ?? [], MAX_ZONE.chars, FIELD), ids(s.hand, MAX_ZONE.hand), ids(s.life, MAX_ZONE.life)]
  const [trash, deck, don] = [pile(s.trash ?? '', MAX_ZONE.trash), pile(s.deck, MAX_ZONE.deck), int(s.don, MAX_DON)]
  if (typeof s.leader !== 'string' || !FIELD.test(s.leader) || (s.stage !== undefined && (typeof s.stage !== 'string' || !FIELD.test(s.stage)))) return null
  if (!chars || !hand || !life || trash === null || !deck || don === null) return null
  return { leader: s.leader, ...(chars.length ? { chars } : {}), ...(s.stage ? { stage: s.stage } : {}), hand, life, ...(trash ? { trash } : {}), deck, don }
}
/** Só o que faz parte da mesa, conferido; null = formato inválido. */
export function cleanBoard(x: unknown): Puzzle | null {
  if (!x || typeof x !== 'object') return null
  const b = x as Partial<Puzzle>
  const [me, opp] = [cleanSide(b.me), cleanSide(b.opp)]
  const turn = int(b.turn, 40)
  if (!me || !opp || !turn || turn < 3 || (b.level !== 1 && b.level !== 2 && b.level !== 3)) return null
  return { level: b.level, turn, me, opp }
}
