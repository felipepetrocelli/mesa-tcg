import { G, GAMES, gameOf } from '../../games'
import type { CounterDef, GameDef } from '../../games/types'
import type { PlayerState } from '../../shared/types'
import type { Match } from './history'

/** Contadores do jogo (GameDef.counters): o primeiro mora em `life`, os outros em `extra`. */
const isFirst = (def: CounterDef, defs: CounterDef[]) => defs[0].id === def.id

export const counterValue = (s: PlayerState, def: CounterDef, defs = G.counters): number => (isFirst(def, defs) ? s.life : (s.extra?.[def.id] ?? def.start))

export const clampCounter = (def: CounterDef, n: number) => Math.max(def.min ?? 0, Math.min(def.max, Math.round(n)))

export function setCounter(s: PlayerState, def: CounterDef, n: number, defs = G.counters): PlayerState {
  const v = clampCounter(def, n)
  return isFirst(def, defs) ? { ...s, life: v } : { ...s, extra: { ...s.extra, [def.id]: v } }
}

/** O que mudou, para o registro: "Prêmios 4 → 3". */
export const counterChanges = (a: PlayerState, b: PlayerState, defs = G.counters): string[] =>
  defs.flatMap((d) => {
    const [x, y] = [counterValue(a, d, defs), counterValue(b, d, defs)]
    return x === y ? [] : [`${d.label} ${x} → ${y}`]
  })

/** Chegar ao valor de `win` subindo (pontos) ou descendo (prêmios)? Sem `win`, a mudança que importa é perder. */
export const risesToWin = (def: CounterDef) => def.win !== undefined && def.win > def.start
/** O contador principal decidiu a partida, para o dono dele? Prêmios em 0: 'win'. Vida em 0: 'loss', menos em One Piece, que ainda joga com 0 de Vida. */
export function counterOutcome(s: PlayerState, g: Pick<GameDef, 'id' | 'counters'> = G): 'win' | 'loss' | null {
  if (g.id === 'onepiece') return null
  const d = g.counters[0]
  if (d.win !== undefined) return (risesToWin(d) ? s.life >= d.win : s.life <= d.win) ? 'win' : null
  return s.life <= (d.min ?? 0) ? 'loss' : null
}

/** O jogo de uma partida guardada: os rótulos são os dele, mesmo com outro jogo escolhido agora. */
export const matchGame = (m: Pick<Match, 'game' | 'me' | 'opp'>): GameDef => (m.game && GAMES[m.game]) || gameOf(m.me.leader || m.opp.leader || '')

/** Título do placar no resumo: "Vida final", "Prêmios no fim". */
export const finalLabel = (g: Pick<GameDef, 'counters'>) => (g.counters[0].label === 'Vida' ? 'Vida final' : `${g.counters[0].label} no fim`)

/** Uma linha com os contadores, para quem assiste: "Prêmios 4". Os secundários só aparecem depois de mudar. */
export const counterLine = (s: PlayerState, g: GameDef = G): string =>
  g.id === 'onepiece'
    ? `Vida ${s.life} · DON!! ${s.donActive}/${s.don}`
    : g.counters.flatMap((d, i) => (i === 0 || counterValue(s, d, g.counters) !== d.start ? [`${d.label} ${counterValue(s, d, g.counters)}`] : [])).join(' · ')
