/** Partidas em destaque: o que o site e o servidor combinam. Só entra na lista partida autorizada pelos dois jogadores. */

export type Highlight = {
  id: string
  /** Contas de quem indicou (o lado de baixo no replay) e do oponente. */
  player: string
  opponent: string
  leader: string
  oppLeader: string
  /** Quando foi jogada. */
  at: number
  turns: number
  /** Menor chance de vitória (0 a 100) que o vencedor teve no fim de um turno. */
  low: number
  /** Quantas vezes a vantagem trocou de lado. */
  swings: number
  /** Quando os dois autorizaram; null = falta o oponente. */
  shown: number | null
  likes: number
  liked: boolean
}
/** `ask` = esperam a minha resposta; `sent` = indiquei e o oponente ainda não respondeu. */
export type HighlightPending = { ask: Highlight[]; sent: Highlight[] }
export type HighlightList = { week: Highlight[]; past: Highlight[]; /** Cuida do app: pode tirar qualquer uma da lista. */ admin?: boolean }

/** Partida mais curta que isto não dá replay que valha a pena. */
export const MIN_TURNS = 5
export const WEEK = 7 * 86400_000
const MAX_WEEK = 20
const MAX_PAST = 10

/** Virada: o vencedor chegou a ter no máximo esta chance (%). */
export const COMEBACK = 30
/** Disputada: a vantagem trocou de lado pelo menos tantas vezes. */
export const CLOSE_SWINGS = 3

/** Emoção da partida, de 0 a 30: metade ou mais vem de virar um jogo perdido. */
export const excitement = (h: Pick<Highlight, 'low' | 'swings'>) => (Math.max(0, 50 - h.low) / 50) * 20 + Math.min(h.swings, 5) * 2
/** Ordem da lista: cada voto vale 10. Sem votos (poucos jogadores), decide a emoção. */
export const highlightPoints = (h: Pick<Highlight, 'low' | 'swings' | 'likes'>) => h.likes * 10 + excitement(h)

/** Separa as da semana (últimos 7 dias) das anteriores, as melhores primeiro. */
export function rankHighlights(all: Highlight[], now: number): Pick<HighlightList, 'week' | 'past'> {
  const best = all.filter((h) => h.shown !== null).sort((x, y) => highlightPoints(y) - highlightPoints(x) || y.shown! - x.shown!)
  const recent = (h: Highlight) => h.shown! > now - WEEK
  return { week: best.filter(recent).slice(0, MAX_WEEK), past: best.filter((h) => !recent(h)).slice(0, MAX_PAST) }
}
