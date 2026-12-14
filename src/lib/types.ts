import type { PublicBoard } from './virtual'

export type PlayerState = {
  name: string
  life: number
  don: number
  donActive: number
}

export type Msg =
  | { type: 'hello'; name: string }
  | { type: 'state'; state: PlayerState }
  | { type: 'chat'; text: string; at: number }
  | { type: 'coin'; result: 'cara' | 'coroa'; by: string; at: number }
  | { type: 'turn'; activeIsHost: boolean; turn: number }
  | { type: 'identify'; cardId: string; name: string; by: string }
  | { type: 'vboard'; board: PublicBoard | null }
  | { type: 'vlog'; text: string }
  | { type: 'reveal'; cardId: string; name: string; quiet?: boolean }
  | { type: 'decklist'; name: string; ids: string[] }

export type LogEntry = { id: number; at: number; from: 'eu' | 'oponente' | 'sistema'; text: string }

export const initialState = (name: string): PlayerState => ({
  name,
  life: 5,
  don: 0,
  donActive: 0,
})
