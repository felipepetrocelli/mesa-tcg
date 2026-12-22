import type { AttackMsg } from './rules'
import type { LogEntry, PlayerState } from '../../shared/types'
import type { VState } from './virtual'

/** De quem é o turno (activeIsHost) e o número do turno; null antes de começar. */
export type Turn = { activeIsHost: boolean; turn: number } | null

/** Partida salva no navegador: recarregar a página ou cair a conexão não perde o jogo. */
export type SavedGame = { at: number; isHost: boolean; me: PlayerState; vs: VState | null; turn: Turn; battle?: { role: 'attacker' | 'defender'; attack: AttackMsg } | null; log?: LogEntry[]; over?: boolean }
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
      if (!g || g.over || (!g.vs && !g.turn) || Date.now() - g.at > 12 * 3600_000) continue
      if (!best || g.at > best.g.at) best = { code: k.slice('mesa.game.'.length), g }
    } catch {
      /* ignora */
    }
  }
  return best
}
