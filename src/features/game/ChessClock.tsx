import { useEffect, useRef, useState } from 'react'
import { Icon } from '../../shared/Icon'
import type { Room } from '../online/room'

/** Relógio de xadrez: cada jogador tem um tempo total; só corre o de quem está no turno. */
export type ClockState = { limitMin: number; usedHost: number; usedGuest: number; since: number | null; runningHost: boolean | null }

export const CLOCK_OFF: ClockState = { limitMin: 0, usedHost: 0, usedGuest: 0, since: null, runningHost: null }

/** Fecha o tempo de quem estava jogando e começa a contar o do próximo. */
export function switchClock(c: ClockState, nextHost: boolean | null, now = Date.now()): ClockState {
  if (!c.limitMin) return c
  let { usedHost, usedGuest } = c
  if (c.since != null && c.runningHost != null) {
    if (c.runningHost) usedHost += now - c.since
    else usedGuest += now - c.since
  }
  return { ...c, usedHost, usedGuest, since: nextHost == null ? null : now, runningHost: nextHost }
}

/** Manda o tempo já usado por cada um; o outro lado continua a contar dali. */
export const sendClock = (room: Room, c: ClockState) => room.send({ type: 'clock', limitMin: c.limitMin, usedHost: Math.round(c.usedHost), usedGuest: Math.round(c.usedGuest) })

export function remaining(c: ClockState, host: boolean, now = Date.now()) {
  const used = (host ? c.usedHost : c.usedGuest) + (c.runningHost === host && c.since != null ? now - c.since : 0)
  return c.limitMin * 60000 - used
}

const fmt = (ms: number) => {
  const neg = ms < 0
  const s = Math.floor(Math.abs(ms) / 1000)
  return `${neg ? '−' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Redesenha enquanto o relógio corre. */
function useTick(clock: ClockState) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!clock.limitMin || clock.since == null) return
    const t = setInterval(() => tick((x) => x + 1), 500)
    return () => clearInterval(t)
  }, [clock.limitMin, clock.since])
}

/** Tempo que resta a um jogador, ao lado do nome dele. Com o relógio desligado, não aparece. */
export function ClockFace({ clock, host }: { clock: ClockState; host: boolean }) {
  useTick(clock)
  if (!clock.limitMin) return null
  const left = remaining(clock, host)
  const run = clock.runningHost === host && clock.since != null
  return (
    <span className={`cf ${run ? 'run' : ''} ${left < 60000 ? 'low' : ''}`} role="timer" title={run ? 'Tempo que resta (correndo)' : 'Tempo que resta (parado)'}>
      <Icon name="clock" size={14} /> {fmt(left)}
    </span>
  )
}

/** Avisa uma vez quando o tempo de alguém acaba. Não mostra nada. */
export function ClockAlarm({ clock, isHost, onTimeout }: { clock: ClockState; isHost: boolean; onTimeout: (mine: boolean) => void }) {
  useTick(clock)
  const warned = useRef({ me: false, opp: false })
  useEffect(() => {
    if (!clock.limitMin) return
    for (const [who, host] of [['me', isHost], ['opp', !isHost]] as const) {
      const over = remaining(clock, host) <= 0
      if (over && !warned.current[who]) onTimeout(who === 'me')
      warned.current[who] = over
    }
  })
  return null
}

/** Escolha do tempo, nas opções da sala. */
export function ClockLimit({ clock, onLimit }: { clock: ClockState; onLimit: (min: number) => void }) {
  return (
    <label className="small">
      Relógio
      <select value={clock.limitMin} onChange={(e) => onLimit(Number(e.target.value))}>
        <option value={0}>desligado</option>
        {[10, 15, 20, 25, 30, 40].map((m) => (
          <option key={m} value={m}>
            {m} min cada
          </option>
        ))}
      </select>
    </label>
  )
}
