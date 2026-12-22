import { useLayoutEffect, useRef, useState } from 'react'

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
    // No toque, só arrasta pela alça (⠿): assim o dedo rola o conteúdo da janela.
    if (e.pointerType !== 'mouse' && !(e.target as HTMLElement).closest('.grip')) return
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
      window.removeEventListener('pointercancel', up)
      localStorage.setItem(key, JSON.stringify(last))
      setMoved(dist > 4)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  // Tela menor (celular) que a da posição salva: mantém a janela dentro da tela.
  const px = Math.max(-innerWidth / 2 + 40, Math.min(innerWidth / 2 - 40, pos.x))
  const py0 = Math.max(-innerHeight / 2, Math.min(innerHeight - 120, pos.y))
  // A mão fica fixa embaixo no celular: a janela nunca fica atrás dela (sobe o que for preciso).
  const ref = useRef<HTMLDivElement | null>(null)
  const [lift, setLift] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const hand = document.querySelector('.vhand') as HTMLElement | null
    const fixed = !!hand && getComputedStyle(hand).position === 'fixed'
    const limit = fixed ? hand!.getBoundingClientRect().top - 6 : innerHeight - 6
    const r = el.getBoundingClientRect()
    const bottom = r.bottom + lift
    const need = Math.max(0, Math.min(bottom - limit, r.top + lift - 8))
    if (Math.abs(need - lift) > 1) setLift(need)
  })
  const py = py0 - lift
  return (
    <div
      ref={ref}
      className={`movable ${className}`}
      style={{ transform: `translate(calc(-50% + ${px}px), ${py}px)` }}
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
