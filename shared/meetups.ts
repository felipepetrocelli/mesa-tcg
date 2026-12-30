import type { GameId } from './games.ts'

/** Agenda de partidas entre amigos: formato e prazos usados pelo site e pelo servidor. */
export type MeetupMode = 'virtual' | 'fisico'
/** `id` é o código da sala. `mine`: fui eu quem propôs o horário atual, então quem responde é o outro. `game`: só quando não é One Piece. */
export type Meetup = { id: string; with: string; mode: MeetupMode; at: number; status: 'pending' | 'accepted'; mine: boolean; game?: GameId }

const MIN = 60_000
/** Quanto antes do horário a sala abre e sai o primeiro lembrete (os mesmos 30 minutos estão nas funções do banco). */
export const EARLY_MS = 30 * MIN
/** Até quando dá para marcar. */
export const MAX_DAYS = 60

/** Problema com o horário escolhido, ou null se está bom. */
export function timeProblem(at: unknown, now = Date.now()): string | null {
  if (typeof at !== 'number' || !Number.isSafeInteger(at)) return 'Escolha o dia e a hora.'
  if (at < now + 5 * MIN) return 'Escolha um horário daqui a pelo menos 5 minutos.'
  if (at > now + MAX_DAYS * 86400_000) return `Escolha um dia dentro dos próximos ${MAX_DAYS} dias.`
  return null
}
export const canEnter = (m: Meetup, now = Date.now()) => m.status === 'accepted' && now >= m.at - EARLY_MS
