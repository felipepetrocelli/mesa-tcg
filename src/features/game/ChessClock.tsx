import { useEffect, useState } from 'react'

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

export function remaining(c: ClockState, host: boolean, now = Date.now()) {
  const used = (host ? c.usedHost : c.usedGuest) + (c.runningHost === host && c.since != null ? now - c.since : 0)
  return c.limitMin * 60000 - used
}

const fmt = (ms: number) => {
  const neg = ms < 0
  const s = Math.floor(Math.abs(ms) / 1000)
  return `${neg ? '−' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function ChessClock({
  clock,
  isHost,
  myName,
  oppName,
  part,
  onLimit,
  onTimeout,
}: {
  /** faces: os tempos correndo (painel); limit: a escolha do tempo (nas opções da sala). */
  part: 'faces' | 'limit'
  clock: ClockState
  isHost: boolean
  myName: string
  oppName: string
  onLimit?: (min: number) => void
  onTimeout?: (mine: boolean) => void
}) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!clock.limitMin || clock.since == null) return
    const t = setInterval(() => tick((x) => x + 1), 500)
    return () => clearInterval(t)
  }, [clock.limitMin, clock.since])
  const mine = remaining(clock, isHost)
  const theirs = remaining(clock, !isHost)
  // Avisa uma vez quando o tempo de alguém acaba.
  const [warned, setWarned] = useState<{ me: boolean; opp: boolean }>({ me: false, opp: false })
  useEffect(() => {
    if (!clock.limitMin || part !== 'faces') return
    if (mine <= 0 && !warned.me) {
      setWarned((w) => ({ ...w, me: true }))
      onTimeout?.(true)
    }
    if (theirs <= 0 && !warned.opp) {
      setWarned((w) => ({ ...w, opp: true }))
      onTimeout?.(false)
    }
  })
  useEffect(() => setWarned({ me: false, opp: false }), [clock.limitMin])

  const runMine = clock.runningHost === isHost && clock.since != null
  const runTheirs = clock.runningHost === !isHost && clock.since != null
  if (part === 'faces' && !clock.limitMin) return null
  return (
    <div className="clock">
      {part === 'limit' && <label className="small">
        Relógio
        <select value={clock.limitMin} onChange={(e) => onLimit?.(Number(e.target.value))}>
          <option value={0}>desligado</option>
          {[10, 15, 20, 25, 30, 40].map((m) => (
            <option key={m} value={m}>
              {m} min cada
            </option>
          ))}
        </select>
      </label>}
      {part === 'faces' && (
        <div className="clock-faces">
          <span className={`cf ${runMine ? 'run' : ''} ${mine < 60000 ? 'low' : ''}`} title={myName}>
            Você {fmt(mine)}
          </span>
          <span className={`cf ${runTheirs ? 'run' : ''} ${theirs < 60000 ? 'low' : ''}`} title={oppName}>
            {oppName} {fmt(theirs)}
          </span>
        </div>
      )}
    </div>
  )
}
