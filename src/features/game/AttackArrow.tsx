import { useEffect, useState } from 'react'
import { sfx } from '../../shared/sfx'

/** Seta do atacante até o alvo durante uma batalha (as duas pontas veem). */
export function AttackArrow({ from, to }: { from: string; to: string }) {
  const [pts, setPts] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  useEffect(() => sfx('attack'), [from, to])
  useEffect(() => {
    let raf = 0
    let last = ''
    const tick = () => {
      const a = document.querySelector(from)?.getBoundingClientRect()
      const b = document.querySelector(to)?.getBoundingClientRect()
      const n = a && b && a.width && b.width ? { x1: a.left + a.width / 2, y1: a.top + a.height / 2, x2: b.left + b.width / 2, y2: b.top + b.height / 2 } : null
      const k = JSON.stringify(n)
      if (k !== last) {
        last = k
        setPts(n)
      }
      raf = window.setTimeout(tick, 150)
    }
    tick()
    return () => clearTimeout(raf)
  }, [from, to])
  if (!pts) return null
  const { x1, y1, x2, y2 } = pts
  const len = Math.hypot(x2 - x1, y2 - y1)
  if (len < 20) return null
  // Para um pouco antes do centro do alvo, para a ponta ficar visível sobre a carta.
  const k = Math.max(0, (len - 28) / len)
  const ex = x1 + (x2 - x1) * k
  const ey = y1 + (y2 - y1) * k
  return (
    <svg className="attack-arrow" width="100%" height="100%">
      <defs>
        <marker id="aa-head" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill="#ff5a4f" />
        </marker>
      </defs>
      <line x1={x1} y1={y1} x2={ex} y2={ey} stroke="#ff5a4f" strokeWidth={6} strokeLinecap="round" strokeDasharray="14 10" markerEnd="url(#aa-head)" className="aa-line" />
      <circle cx={x1} cy={y1} r={9} fill="#ff5a4f" />
    </svg>
  )
}
