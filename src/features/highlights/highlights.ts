/** Partidas em destaque no site: as chamadas ao servidor. */
import type { HighlightList, HighlightPending } from '../../../shared/highlights'
import { BASE, call, type Session } from '../account/account'
import type { Card } from '../decks/cards'
import type { Match } from '../game/history'
import { drama, publicMatch } from './candidate'

export async function nominate(s: Session, m: Match, byId: Map<string, Card>): Promise<'pending' | 'shown'> {
  const r = await call<{ state: 'pending' | 'shown' }>('/api/highlights', { method: 'POST', token: s.token, body: JSON.stringify({ match: publicMatch(m), vs: m.accs?.[1], code: m.id.split('-')[0], ...drama(m, byId) }) })
  return r.state
}
export const fetchHighlights = (s: Session | null) => call<HighlightList>('/api/highlights', { token: s?.token })
export async function fetchPendingHighlights(s: Session): Promise<HighlightPending> {
  const r = await call<Partial<HighlightPending>>('/api/highlights/pending', { token: s.token })
  return { ask: r.ask ?? [], sent: r.sent ?? [] }
}
export const answerHighlight = (s: Session, id: string, ok: boolean) => call('/api/highlights/' + id + '/answer', { method: 'POST', token: s.token, body: JSON.stringify({ ok }) })
export const likeHighlight = (s: Session, id: string, on: boolean) => call<{ likes: number }>('/api/highlights/' + id + '/like', { method: 'POST', token: s.token, body: JSON.stringify({ on }) })
export const removeHighlight = (s: Session, id: string) => call('/api/highlights/' + id, { method: 'DELETE', token: s.token })
export const fetchHighlightReplay = async (s: Session | null, id: string) => (await call<{ match: Match }>('/api/highlights/' + id + '/replay', { token: s?.token })).match
export const highlightsAvailable = BASE !== null
