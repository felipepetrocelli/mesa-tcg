/** Meta do app: contas sobre as partidas somadas por par de Líderes. Sem tela e sem banco. */

/** Líder que venceu, Líder que perdeu, partidas. */
export type MetaRow = [winner: string, loser: string, games: number]
export const META_DAYS = [30, 90] as const
export type MetaPeriod = `${(typeof META_DAYS)[number]}` | 'all'

/** Menos partidas que isso é sorte: o Líder aparece à parte, sem posição. */
export const MIN_GAMES = 10
/** O mesmo para dizer que um Líder perde de outro. */
export const MIN_FOE = 3

export type Foe = { id: string; wins: number; losses: number }
/** `wins` e `losses` não contam as partidas contra o mesmo Líder (`mirror`): nelas sempre um vence e outro perde. */
export type LeaderMeta = { id: string; wins: number; losses: number; mirror: number; foes: Foe[] }

export const gamesOf = (r: { wins: number; losses: number }) => r.wins + r.losses
export const rateOf = (r: { wins: number; losses: number }) => (gamesOf(r) ? r.wins / gamesOf(r) : 0)

export function summarizeMeta(rows: MetaRow[]): LeaderMeta[] {
  const all = new Map<string, LeaderMeta>()
  const of = (id: string) => {
    let l = all.get(id)
    if (!l) all.set(id, (l = { id, wins: 0, losses: 0, mirror: 0, foes: [] }))
    return l
  }
  const add = (me: string, foe: string, wins: number, losses: number) => {
    const l = of(me)
    l.wins += wins
    l.losses += losses
    let f = l.foes.find((x) => x.id === foe)
    if (!f) l.foes.push((f = { id: foe, wins: 0, losses: 0 }))
    f.wins += wins
    f.losses += losses
  }
  for (const [winner, loser, n] of rows) {
    if (winner === loser) of(winner).mirror += n
    else {
      add(winner, loser, n, 0)
      add(loser, winner, 0, n)
    }
  }
  const list = [...all.values()]
  for (const l of list) l.foes.sort((a, b) => gamesOf(b) - gamesOf(a) || rateOf(b) - rateOf(a))
  return list
}

/** `ranked`: do que mais vence ao que menos vence. `few`: ainda sem partidas que cheguem, do mais jogado ao menos. */
export function rankMeta(list: LeaderMeta[]) {
  const enough = (l: LeaderMeta) => gamesOf(l) >= MIN_GAMES
  return {
    ranked: list.filter(enough).sort((a, b) => rateOf(b) - rateOf(a) || gamesOf(b) - gamesOf(a)),
    few: list.filter((l) => !enough(l)).sort((a, b) => gamesOf(b) + b.mirror - gamesOf(a) - a.mirror),
  }
}

/** Contra quem o Líder mais perde: menos da metade das vitórias, o pior primeiro. */
export const worstFoes = (l: LeaderMeta, max = 3) =>
  l.foes.filter((f) => gamesOf(f) >= MIN_FOE && rateOf(f) < 0.5).sort((a, b) => rateOf(a) - rateOf(b) || gamesOf(b) - gamesOf(a)).slice(0, max)
