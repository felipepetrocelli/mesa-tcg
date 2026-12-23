/**
 * Placar entre dois jogadores na mesma sala: partida única ou melhor de 3. Sem tela e sem rede.
 * Os dois apps fazem a mesma conta; se um recarregar a página no meio, `merge` acerta os dois.
 */
export type Seat = 0 | 1
export type Series = {
  /** Muda quando os dois combinam outra série: a de número maior vale. */
  n: number
  best: 1 | 3
  /** Jogos vencidos por quem criou a sala e por quem entrou. */
  w: [number, number]
  /** Quem venceu o último jogo (null: não se sabe ou é o primeiro). */
  last: Seat | null
  /** Jogo que está na mesa, a partir de 1. Continua o mesmo entre o fim dele e o começo do próximo. */
  game: number
}

export const SINGLE: Series = { n: 0, best: 1, w: [0, 0], last: null, game: 1 }
export const played = (s: Series) => s.w[0] + s.w[1]
/** O jogo da mesa já acabou? */
export const gameEnded = (s: Series) => played(s) >= s.game
/** Alguém já venceu a série? */
export const seriesDone = (s: Series) => Math.max(...s.w) > s.best / 2
export const seriesWinner = (s: Series): Seat | null => (seriesDone(s) ? (s.w[0] > s.w[1] ? 0 : 1) : null)
/** Melhor de 3 que ainda tem jogo pela frente, com o da mesa já terminado. */
export const awaitsNext = (s: Series) => s.best === 3 && gameEnded(s) && !seriesDone(s)

/** Fim do jogo da mesa. O mesmo fim avisado duas vezes conta uma. */
export function recordGame(s: Series, winner: Seat): Series {
  if (gameEnded(s)) return s
  const w: [number, number] = [...s.w]
  w[winner]++
  return { ...s, w, last: winner }
}
export const nextGame = (s: Series): Series => (awaitsNext(s) ? { ...s, game: s.game + 1 } : s)
export const newSeries = (s: Series, best: 1 | 3): Series => ({ ...SINGLE, n: s.n + 1, best })
/** Os dois aceitaram a melhor de 3: a partida única em andamento, ou a que acabou de terminar, vale como jogo 1. */
export const toBest3 = (s: Series): Series => (s.best === 1 ? { ...s, n: s.n + 1, best: 3 } : newSeries(s, 3))

/** Quem escolhe quem começa: o perdedor do jogo anterior (regra oficial). null = decide nos dados. */
export const picksFirst = (s: Series): Seat | null => (s.best === 3 && s.game > 1 && s.last !== null && !gameEnded(s) ? (s.last === 0 ? 1 : 0) : null)

/** Série de torneio, a partir dos jogos que a chave já tem. */
export function seriesFrom(w: [number, number]): Series {
  const s: Series = { ...SINGLE, n: 1, best: 3, w: [...w], last: w[0] === w[1] ? null : w[0] > w[1] ? 0 : 1 }
  return seriesDone(s) ? { ...s, game: played(s) } : { ...s, game: played(s) + 1 }
}

/** Conexão refeita: vale a série mais adiantada; na dúvida, a de quem criou a sala. */
export function mergeSeries(mine: Series, theirs: Series, iAmHost: boolean): Series {
  const d = theirs.n - mine.n || theirs.game - mine.game || played(theirs) - played(mine)
  return d > 0 || (d === 0 && !iAmHost) ? theirs : mine
}

/** Série recebida do outro app; null se não faz sentido. */
export function readSeries(x: unknown): Series | null {
  const s = x as Series | null
  if (!s || typeof s !== 'object' || (s.best !== 1 && s.best !== 3) || !Array.isArray(s.w) || s.w.length !== 2) return null
  const max = (s.best + 1) / 2
  const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi
  if (!int(s.n, 0, 1e6) || !int(s.game, 1, s.best) || !s.w.every((v) => int(v, 0, max)) || played(s) > s.game || played(s) < s.game - 1) return null
  return { n: s.n, best: s.best, w: [s.w[0], s.w[1]], last: s.last === 0 || s.last === 1 ? s.last : null, game: s.game }
}
