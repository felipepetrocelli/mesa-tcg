/** Página pública do jogador (/j/nome): o que qualquer pessoa com o link vê. Sem oponentes nem histórico de partidas. */
import type { GameId } from './games.ts'

/** Sem `game`: One Piece. `parts`: as outras partes do deck (reserva, deck extra…). */
export type PlayerDeck = { name: string; leader: string | null; cards: Record<string, number>; game?: GameId; parts?: Record<string, Record<string, number>> }
/** Partida rápida em um jogo que não é One Piece. */
export type PlayerGame = Pick<PlayerPage, 'points' | 'wins' | 'losses' | 'rankedWins' | 'rankedLosses' | 'season'>
export type PlayerPage = {
  user: string
  /** Figura que os outros veem ('' = inicial do nome). */
  avatar: string
  /** Pontos, partida rápida e temporada: só One Piece. `wins` e `losses`: todos os jogos juntos. */
  points: number
  wins: number
  losses: number
  rankedWins: number
  rankedLosses: number
  /** Temporada atual (o mês em Brasília). */
  season: { id: string; points: number; wins: number; losses: number }
  /** Os outros jogos em que a pessoa já jogou. */
  games?: Partial<Record<GameId, PlayerGame>>
  leaders: Record<string, { w: number; l: number }>
  /** Ids das conquistas ganhas (shared/goals.ts). */
  medals: string[]
  /** Só os decks que a pessoa marcou para a página. */
  decks: PlayerDeck[]
}

/** Quantos decks cabem na página. */
export const PAGE_DECKS = 12

export const playerPath = (user: string) => `/j/${encodeURIComponent(user)}`
/** Nome da conta no endereço da página, ou null se o endereço é outro. */
export function playerFromPath(path: string): string | null {
  const m = /^\/j\/([^/]+)\/?$/.exec(path)
  if (!m) return null
  try {
    return decodeURIComponent(m[1]).trim().toLowerCase()
  } catch {
    return ''
  }
}
