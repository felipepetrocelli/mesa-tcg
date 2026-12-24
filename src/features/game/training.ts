/** Treinar um confronto: o mesmo deck contra o mesmo deck do robô, várias partidas, com a taxa de vitória. Sem tela. */
import type { BotLevel } from '../../../shared/goals'
import type { TrainGame } from '../../../shared/training'
import type { Deck } from '../decks/decks'
import type { StatRow } from '../profile/stats'

/** Quem começa: alternado, sorteado, sempre você ou sempre o robô. */
export type TrainStart = 'alt' | 'draw' | 'me' | 'bot'
export type TrainSetup = { mine: Deck; foe: Deck; level: BotLevel; start: TrainStart; /** Partida do modo selado: a rodada. O placar é o dela, fora dos confrontos. */ sealed?: string }

type Matchup = Pick<StatRow, 'deck' | 'leader' | 'oppDeck' | 'oppLeader' | 'level'>
/** Um confronto é o par de decks (nome e líder) num nível do robô. */
export const matchupKey = (m: Matchup) => JSON.stringify([m.deck, m.leader ?? '', m.oppDeck, m.oppLeader ?? '', m.level ?? 'normal'])
export const setupMatchup = (s: Pick<TrainSetup, 'mine' | 'foe' | 'level'>): Matchup => ({ deck: s.mine.name, leader: s.mine.leader ?? undefined, oppDeck: s.foe.name, oppLeader: s.foe.leader ?? undefined, level: s.level })

/** Partidas de treino de um confronto, da mais nova para a mais antiga. */
export function rowsOf(rows: StatRow[], m: Matchup): StatRow[] {
  const k = matchupKey(m)
  return rows.filter((r) => r.train && matchupKey(r) === k).sort((a, b) => b.at - a.at)
}

export type Tally = { games: number; wins: number }
export type TrainSummary = Tally & { turns: number; first: Tally; second: Tally; /** Últimos resultados, do mais antigo para o mais novo. */ last: ('win' | 'loss')[] }

const tally = (rows: StatRow[]): Tally => ({ games: rows.length, wins: rows.filter((r) => r.result === 'win').length })
export const pct = (t: Tally) => (t.games ? Math.round((t.wins / t.games) * 100) : 0)

/** Resume as partidas de um confronto (na ordem de `rowsOf`). */
export function summarize(rows: StatRow[]): TrainSummary {
  return {
    ...tally(rows),
    turns: rows.length ? rows.reduce((t, r) => t + r.turns, 0) / rows.length : 0,
    first: tally(rows.filter((r) => r.first === true)),
    second: tally(rows.filter((r) => r.first === false)),
    last: rows.slice(0, 10).map((r) => r.result).reverse(),
  }
}

/** Todos os confrontos treinados, do mais recente para o mais antigo. */
export function trainedMatchups(rows: StatRow[]): { key: string; matchup: Matchup; sum: TrainSummary }[] {
  const by = new Map<string, StatRow[]>()
  for (const r of rows.filter((x) => x.train).sort((a, b) => b.at - a.at)) {
    const k = matchupKey(r)
    by.set(k, [...(by.get(k) ?? []), r])
  }
  return [...by].map(([key, list]) => ({ key, matchup: list[0], sum: summarize(list) }))
}

/** Quem começa a próxima partida (0 = você, 1 = robô). Alternado: o contrário da última que terminou. */
export function nextFirst(start: TrainStart, rows: StatRow[], rnd = Math.random): 0 | 1 {
  if (start === 'me') return 0
  if (start === 'bot') return 1
  if (start === 'draw') return rnd() < 0.5 ? 0 : 1
  return rows[0]?.first ? 1 : 0
}

/** Junta: o que a conta tem entra; o que já tinha subido e não está mais lá foi zerado em outro aparelho. */
export function mergeTrain(local: StatRow[], games: TrainGame[], user: string, sent: Set<string>): StatRow[] {
  const cloud = new Map(games.map((g) => [g.id, g]))
  const kept = local.map((r): StatRow => {
    if (!r.train || (r.acc !== user && !sent.has(r.id))) return r
    return cloud.has(r.id) ? { ...r, acc: user } : { ...r, train: undefined, acc: undefined }
  })
  const have = new Set(local.map((r) => r.id))
  const added = games.filter((g) => !have.has(g.id)).map((g): StatRow => ({ ...g, kind: 'robo', train: true, acc: user }))
  return added.length ? [...kept, ...added].sort((a, b) => b.at - a.at) : kept
}
