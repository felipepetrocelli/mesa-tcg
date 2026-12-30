import type { AttackMsg } from './rules'
import type { GameId } from '../../../shared/games'
import type { LogEntry, PlayerState } from '../../shared/types'
import type { VState } from './virtual'
import { awaitsNext, type Series } from '../../../shared/series'

/** De quem é o turno (activeIsHost) e o número do turno; null antes de começar. */
export type Turn = { activeIsHost: boolean; turn: number } | null

/** Partida salva no navegador: recarregar a página ou cair a conexão não perde o jogo. */
export type SavedGame = { at: number; isHost: boolean; me: PlayerState; vs: VState | null; turn: Turn; battle?: { role: 'attacker' | 'defender'; attack: AttackMsg } | null; log?: LogEntry[]; over?: boolean; series?: Series; /** Só quando não é One Piece. */ game?: GameId }
/** Dá para voltar a esta partida? A que acabou só interessa se for uma melhor de 3 com jogo pela frente. */
export const canResume = (g: SavedGame) => (!g.over || (!!g.series && awaitsNext(g.series))) && !!(g.vs || g.turn || (g.series?.game ?? 1) > 1)
export const gameKey = (code: string) => `mesa.game.${code}`
export function loadGame(code: string, isHost: boolean): SavedGame | null {
  try {
    const g = JSON.parse(localStorage.getItem(gameKey(code)) ?? 'null') as SavedGame | null
    if (!g || g.isHost !== isHost || Date.now() - g.at > 12 * 3600_000) return null
    return g
  } catch {
    return null
  }
}
/** Partida online mais recente que ainda não acabou (para voltar depois de fechar a aba sem o link da sala). */
export function latestGame(): { code: string; g: SavedGame } | null {
  let best: { code: string; g: SavedGame } | null = null
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k?.startsWith('mesa.game.')) continue
    try {
      const g = JSON.parse(localStorage.getItem(k) ?? 'null') as SavedGame | null
      if (!g || !canResume(g) || Date.now() - g.at > 12 * 3600_000) continue
      if (!best || g.at > best.g.at) best = { code: k.slice('mesa.game.'.length), g }
    } catch {
      /* ignora */
    }
  }
  return best
}
