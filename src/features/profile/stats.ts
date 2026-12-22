/** Estatísticas: um registro leve de cada partida terminada (deck, líderes, resultado), separado do histórico com replay. */
import type { BotLevel } from '../../../shared/goals'
import type { Match } from '../game/history'

export type StatRow = {
  id: string
  at: number
  kind: Match['kind']
  deck: string
  leader?: string
  oppDeck: string
  oppLeader?: string
  result: 'win' | 'loss'
  turns: number
  /** Só nas partidas de treino de confronto (`game/training.ts`). */
  train?: true
  level?: BotLevel
  first?: boolean
  /** Conta em que a partida de treino já está guardada (`game/trainSync.ts`). */
  acc?: string
}
const KEY = 'mesa.stats.v1'
const MAX = 2000

export function loadStats(): StatRow[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as StatRow[]
  } catch {
    return []
  }
}

export function saveStats(list: StatRow[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)))
  } catch {
    /* sem espaço: ignora */
  }
}

/** Grava o resultado (uma vez por partida; atualiza se a mesma partida for salva de novo). */
export function recordResult(m: Match) {
  if (!m.result) return
  const row: StatRow = { id: m.id, at: m.at, kind: m.kind, deck: m.me.deck, leader: m.me.leader, oppDeck: m.opp.deck, oppLeader: m.opp.leader, result: m.result, turns: m.turns, ...(m.train ? { train: true, level: m.level, first: m.first } : {}) }
  const list = loadStats()
  const acc = list.find((r) => r.id === m.id)?.acc
  saveStats([acc ? { ...row, acc } : row, ...list.filter((r) => r.id !== m.id)])
}

/** Zera a contagem de um confronto treinado; as partidas continuam nas estatísticas gerais. */
export function untrain(ids: string[]) {
  const gone = new Set(ids)
  saveStats(loadStats().map((r) => (gone.has(r.id) ? { ...r, train: undefined, acc: undefined } : r)))
}

export function clearStats() {
  localStorage.removeItem(KEY)
}

export type Agg = { key: string; games: number; wins: number; losses: number; turns: number }
/** Agrupa as partidas por uma chave (deck, líder, líder do oponente…). */
export function aggregate(rows: StatRow[], key: (r: StatRow) => string | undefined): Agg[] {
  const m = new Map<string, Agg>()
  for (const r of rows) {
    const k = key(r) ?? '?'
    const a = m.get(k) ?? { key: k, games: 0, wins: 0, losses: 0, turns: 0 }
    a.games++
    if (r.result === 'win') a.wins++
    else a.losses++
    a.turns += r.turns
    m.set(k, a)
  }
  return [...m.values()].sort((x, y) => y.games - x.games || y.wins / y.games - x.wins / x.games)
}
