/** Histórico de partidas: cada mudança do tabuleiro vira um quadro, para rever a partida jogada a jogada. */
import type { Frame } from './frames'
import type { BotLevel } from '../../../shared/goals'
import { recordGoal } from '../goals/goals'
import type { GameId } from '../../../shared/games'
import { recordResult } from '../profile/stats'

/** said: mensagem do chat (não vai para os destaques). */
export type LogLine = { from: 'eu' | 'oponente' | 'sistema'; text: string; said?: boolean }

export type Match = {
  id: string
  at: number
  /** Última atualização. */
  upd: number
  kind: 'online' | 'solo' | 'robo'
  /** Jogo da partida. Sem isto, sai da carta que representa o deck; sem ela também, One Piece. */
  game?: GameId
  /** list: a lista jogada (`listId`), para o placar das versões do deck. */
  me: { name: string; deck: string; leader?: string; list?: string }
  opp: { name: string; deck: string; leader?: string }
  result: 'win' | 'loss' | null
  /** Contra o robô: nível dele. */
  level?: BotLevel
  /** Robô contra robô (só assistindo): não conta para conquistas e missões. */
  watched?: boolean
  /** Partida do "Treinar um confronto": entra na taxa de vitória do confronto. */
  train?: boolean
  /** Modo selado: a rodada (contra o robô) ou 'online'. Fica fora das contas por Líder. */
  sealed?: string
  /** Online com login dos dois lados: a minha conta e a do oponente (para indicar aos destaques). */
  accs?: [string, string]
  /** Você começou a partida. */
  first?: boolean
  turns: number
  /** Alguém jogou com cartas físicas: a partida tem resumo com fotos (`features/summary/`, guardadas à parte). */
  cam?: true
  /** Como terminou, do meu ponto de vista: contador principal dos dois (Vida, Prêmios) e jogos da melhor de 3. */
  end?: { at: number; life: [number, number]; score?: [number, number] }
  frames: Frame[]
  log: LogLine[]
}

const KEY = 'mesa.history.v1'
const MAX_MATCHES = 12
const MAX_FRAMES = 500

export function loadHistory(): Match[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Match[]).sort((x, y) => y.at - x.at)
  } catch {
    return []
  }
}

/** Grava (ou atualiza) uma partida. Sem espaço, apaga as mais antigas até caber. */
export function saveMatch(m: Match) {
  recordResult(m)
  recordGoal(m)
  const trimmed: Match = { ...m, upd: Date.now(), frames: m.frames.slice(-MAX_FRAMES), log: m.log.slice(-600) }
  let list = [trimmed, ...loadHistory().filter((x) => x.id !== m.id)].slice(0, MAX_MATCHES)
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list))
      return
    } catch {
      if (list.length <= 1) {
        // Só esta partida e mesmo assim não cabe: guarda menos quadros.
        if (!list[0] || list[0].frames.length < 20) return
        list = [{ ...list[0], frames: list[0].frames.filter((_, i) => i % 2 === 0) }]
      } else list = list.slice(0, -1)
    }
  }
}

export function deleteMatch(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(loadHistory().filter((x) => x.id !== id)))
  } catch {
    /* nada */
  }
}

/** Desfaz o apagar: a partida volta como estava, sem contar de novo nas estatísticas. */
export function restoreMatch(m: Match) {
  try {
    localStorage.setItem(KEY, JSON.stringify([m, ...loadHistory().filter((x) => x.id !== m.id)].slice(0, MAX_MATCHES)))
  } catch {
    /* nada */
  }
}
