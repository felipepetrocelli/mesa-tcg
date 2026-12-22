/** Partida do "Treinar um confronto", como o site e o servidor trocam. */
import type { BotLevel } from './goals.ts'

export type TrainGame = { id: string; at: number; deck: string; leader?: string; oppDeck: string; oppLeader?: string; result: 'win' | 'loss'; turns: number; level: BotLevel; first: boolean }
/** Partidas por pedido. */
export const TRAIN_BATCH = 500
