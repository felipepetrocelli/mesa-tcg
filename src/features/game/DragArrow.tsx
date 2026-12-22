import { useEffect, useState } from 'react'

/** Seta que segue o dedo/mouse enquanto o jogador arrasta um atacante (Líder ou Personagem) até o alvo. */
export function DragArrow() {
  const [pts, setPts] = useState<{ x1: number; y1: number; x2: number; y2: number; hot: boolean } | null>(null)
  useEffect(() => {
    let src: { x: number; y: number } | null = null
    const start = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('text/x-atk')) return
      const el = (e.target as HTMLElement | null)?.closest?.('.vp-card') as HTMLElement | null
      const r = el?.getBoundingClientRect()
      src = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: e.clientX, y: e.clientY }
      document.body.classList.add('atk-dragging')
    }
    const over = (e: DragEvent) => {
      if (!src || (!e.clientX && !e.clientY)) return
      const hot = !!(e.target as HTMLElement | null)?.closest?.('.atk-hot, .atk-drop-ok')
      setPts({ x1: src.x, y1: src.y, x2: e.clientX, y2: e.clientY, hot })
    }
    const end = () => {
      src = null
      setPts(null)
      document.body.classList.remove('atk-dragging')
    }
    document.addEventListener('dragstart', start)
    document.addEventListener('dragover', over, true)
    document.addEventListener('drag', over as EventListener)
    document.addEventListener('dragend', end, true)
    document.addEventListener('drop', end)
    return () => {
      document.removeEventListener('dragstart', start)
      document.removeEventListener('dragover', over, true)
      document.removeEventListener('drag', over as EventListener)
      document.removeEventListener('dragend', end, true)
      document.removeEventListener('drop', end)
    }
  }, [])
  if (!pts) return null
  const { x1, y1, x2, y2, hot } = pts
  if (Math.hypot(x2 - x1, y2 - y1) < 12) return null
  const col = hot ? '#ff3b30' : '#ffb347'
  return (
    <svg className="attack-arrow drag-arrow" width="100%" height="100%">
      <defs>
        <marker id="da-head" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={col} />
        </marker>
      </defs>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeWidth={7} strokeLinecap="round" markerEnd="url(#da-head)" />
      <circle cx={x1} cy={y1} r={10} fill={col} />
    </svg>
  )
}
