/** Agenda de partidas entre amigos: a lista da conta e as ações. */
import { useCallback, useEffect, useState } from 'react'
import type { Meetup, MeetupMode } from '../../../shared/meetups'
import { gameTag } from '../../../shared/games'
import { GAME } from '../../games/current'
import { LOCALE } from '../../i18n'
import { accountAvailable, call, type Session } from '../account/account'

const POLL_MS = 120_000
const TICK_MS = 20_000

type Sent = { meetup: Meetup; /** Em quantos aparelhos do outro o aviso chegou. */ sent: number }
const post = <T,>(s: Session, path: string, data: object = {}) => call<T>(`/api/meetups${path}`, { method: 'POST', token: s.token, body: JSON.stringify(data) })
export const addMeetup = (s: Session, to: string, at: number, mode: MeetupMode) => post<Sent>(s, '', { to, at, mode, ...gameTag(GAME) })
export const moveMeetup = (s: Session, id: string, at: number) => post<Sent>(s, `/${id}/move`, { at })

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
/** "hoje às 20:00", "amanhã às 20:00" ou "sex., 26/12, 20:00", no fuso do aparelho. */
export function whenText(at: number, now = Date.now()) {
  const d = new Date(at)
  const time = d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })
  const next = new Date(now)
  next.setDate(next.getDate() + 1)
  if (sameDay(d, new Date(now))) return `hoje às ${time}`
  if (sameDay(d, next)) return `amanhã às ${time}`
  return `${d.toLocaleDateString(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit' })}, ${time}`
}

export type Agenda = ReturnType<typeof useMeetups>

export function useMeetups(session: Session | null) {
  const [list, setList] = useState<Meetup[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  /** Anda sozinho, para o botão de entrar aparecer na hora certa. */
  const [now, setNow] = useState(Date.now)
  const reload = useCallback(async () => {
    if (!session || !accountAvailable) return
    await call<{ meetups: Meetup[] }>('/api/meetups', { token: session.token }).then((r) => setList(r.meetups ?? []), () => {})
    setNow(Date.now())
  }, [session])
  useEffect(() => {
    setList([])
    setErr('')
    if (!session || !accountAvailable) return
    void reload()
    const again = () => document.visibilityState === 'visible' && void reload()
    const poll = setInterval(again, POLL_MS)
    const tick = setInterval(() => setNow(Date.now()), TICK_MS)
    document.addEventListener('visibilitychange', again)
    return () => {
      clearInterval(poll)
      clearInterval(tick)
      document.removeEventListener('visibilitychange', again)
    }
  }, [session, reload])
  /** Uma ação por vez; deu errado, mostra o motivo e relê a lista. */
  const run = async <T,>(fn: (s: Session) => Promise<T>): Promise<T | null> => {
    if (!session) return null
    setBusy(true)
    setErr('')
    try {
      return await fn(session)
    } catch (e) {
      setErr((e as Error).message)
      return null
    } finally {
      await reload()
      setBusy(false)
    }
  }
  return {
    list,
    busy,
    err,
    now,
    reload,
    accept: (m: Meetup) => run((s) => post(s, `/${m.id}/accept`, { at: m.at })),
    remove: (m: Meetup) => run((s) => call(`/api/meetups/${m.id}`, { method: 'DELETE', token: s.token })),
    enter: (m: Meetup) => run((s) => post<{ code: string; host: boolean }>(s, `/${m.id}/enter`)),
  }
}
