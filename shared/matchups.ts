/** Histórico contra cada Líder: contas sobre as partidas de um jogador. Sem tela e sem banco. */
import { gamesOf, MIN_FOE, rateOf, type Foe } from './meta.ts'

/** Meu Líder, Líder do oponente, vitórias, derrotas. */
export type MatchupRow = [leader: string, foe: string, wins: number, losses: number]

/** Líderes com que joguei, do mais usado ao menos usado. */
export function myLeaders(rows: MatchupRow[]): string[] {
  const n = new Map<string, number>()
  for (const [me, , w, l] of rows) n.set(me, (n.get(me) ?? 0) + w + l)
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

/** Soma por Líder do oponente, do mais enfrentado ao menos. `mine`: só as partidas com esse Líder meu. */
export function foesOf(rows: MatchupRow[], mine?: string): Foe[] {
  const by = new Map<string, Foe>()
  for (const [me, id, wins, losses] of rows) {
    if (mine && me !== mine) continue
    const f = by.get(id) ?? { id, wins: 0, losses: 0 }
    f.wins += wins
    f.losses += losses
    by.set(id, f)
  }
  return [...by.values()].sort((a, b) => gamesOf(b) - gamesOf(a) || rateOf(b) - rateOf(a))
}

/** Contra quem mais ganho e mais perco. Com menos de `MIN_FOE` partidas é sorte: fica só na lista completa. */
export function bestAndWorst(foes: Foe[], max = 3): { best: Foe[]; worst: Foe[] } {
  const enough = foes.filter((f) => gamesOf(f) >= MIN_FOE)
  return {
    best: enough.filter((f) => rateOf(f) > 0.5).sort((a, b) => rateOf(b) - rateOf(a) || gamesOf(b) - gamesOf(a)).slice(0, max),
    worst: enough.filter((f) => rateOf(f) < 0.5).sort((a, b) => rateOf(a) - rateOf(b) || gamesOf(b) - gamesOf(a)).slice(0, max),
  }
}
