import { useState } from 'react'

/**
 * Janela flutuante que o jogador arrasta para onde quiser (pela alça ⠿ ou por qualquer parte que não seja botão).
 * A posição fica guardada no navegador, por id.
 */
export function Movable({ id, className, children, onClick }: { id: string; className: string; children: React.ReactNode; onClick?: () => void }) {
  const key = `mesa.win.${id}`
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '') as { x: number; y: number }
    } catch {
      return { x: 0, y: 0 }
    }
  })
  const [moved, setMoved] = useState(false)
  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input, select, a')) return
    const sx = e.clientX - pos.x
    const sy = e.clientY - pos.y
    let last = pos
    let dist = 0
    const move = (ev: PointerEvent) => {
      dist = Math.max(dist, Math.abs(ev.clientX - e.clientX) + Math.abs(ev.clientY - e.clientY))
      // não deixa a janela sair da tela
      last = {
        x: Math.max(-innerWidth / 2 + 40, Math.min(innerWidth / 2 - 40, ev.clientX - sx)),
        y: Math.max(-innerHeight + 60, Math.min(innerHeight - 60, ev.clientY - sy)),
      }
      setPos(last)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      localStorage.setItem(key, JSON.stringify(last))
      setMoved(dist > 4)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div
      className={`movable ${className}`}
      style={{ transform: `translate(calc(-50% + ${pos.x}px), ${pos.y}px)` }}
      onPointerDown={down}
      onClick={() => {
        // um arrasto não conta como clique
        if (moved) return setMoved(false)
        onClick?.()
      }}
    >
      <span className="grip" title="Arraste para mudar de lugar (a posição fica salva)">
        ⠿
      </span>
      <div className="movable-body">{children}</div>
    </div>
  )
}
