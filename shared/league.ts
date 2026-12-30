/** Liga entre amigos: pontos e classificação. Usado pelo site e pelos testes; sem tela e sem banco. */
import type { GameId } from './games.ts'

export type LeagueGame = { id: number; at: number; loser: string; winner: string; leader: string; oppLeader: string; turns: number; manual: boolean; /** Melhor de 3: jogos que o perdedor venceu. */ loserWins?: 0 | 1 | null }
export type League = {
  code: string
  name: string
  /** Quem cuida da liga: o participante mais antigo. */
  owner: string
  created: number
  ends: number
  /** Quantas partidas de cada dupla contam. */
  perPair: number
  /** 3 = só conta melhor de 3 terminada. */
  bestOf: 1 | 3
  /** Só quando não é One Piece. */
  game?: GameId
  members: string[]
  /** [perdedor, vencedor, partidas] */
  pairs: [string, string, number][]
  games: LeagueGame[]
}
export type LeagueSummary = { code: string; name: string; ends: number; members: number; game?: GameId }

/** Derrota também pontua, para valer a pena jogar mesmo contra quem é mais forte. */
export const WIN_POINTS = 3
export const LOSS_POINTS = 1
export const LEAGUE_WEEKS = [2, 4, 6, 8, 12]
export const LEAGUE_PER_PAIR = [1, 2, 3, 5, 10]

export type LeagueRow = { user: string; pos: number; points: number; wins: number; losses: number }

/** Partidas já contadas entre dois participantes. */
export const pairGames = (l: Pick<League, 'pairs'>, a: string, b: string) =>
  l.pairs.reduce((n, [x, y, k]) => (x === a && y === b) || (x === b && y === a) ? n + k : n, 0)

/** Pontos, depois vitórias, depois confronto direto entre os empatados. Continuou igual, dividem a posição. */
export function leagueTable(l: Pick<League, 'members' | 'pairs'>): LeagueRow[] {
  const rows = l.members.map((user) => {
    const sum = (side: 0 | 1) => l.pairs.reduce((n, p) => (p[side] === user ? n + p[2] : n), 0)
    const wins = sum(1), losses = sum(0)
    return { user, pos: 0, wins, losses, points: wins * WIN_POINTS + losses * LOSS_POINTS, direct: 0 }
  })
  const tied = (a: (typeof rows)[0], b: (typeof rows)[0]) => a.points === b.points && a.wins === b.wins
  for (const r of rows) {
    const group = new Set(rows.filter((x) => x !== r && tied(x, r)).map((x) => x.user))
    for (const [loser, winner, n] of l.pairs) {
      if (winner === r.user && group.has(loser)) r.direct += n
      if (loser === r.user && group.has(winner)) r.direct -= n
    }
  }
  rows.sort((a, b) => b.points - a.points || b.wins - a.wins || b.direct - a.direct || a.user.localeCompare(b.user))
  return rows.map(({ direct, ...r }, i) => {
    const first = rows.findIndex((x) => tied(x, rows[i]) && x.direct === direct)
    return { ...r, pos: first + 1 }
  })
}
