import { useEffect, useState } from 'react'
import { loadCatalog, type Card } from '../lib/cards'
import { CardImg } from './CardImg'

/**
 * Mostra a carta grande ao passar o mouse sobre qualquer elemento com data-card-id
 * (tabuleiro virtual, mão, deck, montador de deck).
 */
export function HoverPreview() {
  const [byId, setById] = useState<Map<string, Card> | null>(null)
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)

  useEffect(() => {
    loadCatalog()
      .then((all) => setById(new Map(all.map((c) => [c.id, c]))))
      .catch(() => {})
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-card-id]') as HTMLElement | null
      if (!el) return setHover(null)
      setHover({ id: el.dataset.cardId!, x: e.clientX, y: e.clientY })
    }
    const leave = () => setHover(null)
    document.addEventListener('mousemove', over)
    document.addEventListener('mouseleave', leave)
    window.addEventListener('scroll', leave, true)
    return () => {
      document.removeEventListener('mousemove', over)
      document.removeEventListener('mouseleave', leave)
      window.removeEventListener('scroll', leave, true)
    }
  }, [])

  if (!hover) return null
  const W = 300
  const H = Math.round((W * 838) / 600)
  const vw = window.innerWidth
  const vh = window.innerHeight
  // Abre do lado com mais espaço, sem cobrir o cursor.
  const left = hover.x + 24 + W < vw ? hover.x + 24 : Math.max(8, hover.x - 24 - W)
  const top = Math.min(Math.max(8, hover.y - H / 2), vh - H - 8)
  const card = byId?.get(hover.id)
  return (
    <div className="hover-preview" style={{ left, top, width: W }}>
      <CardImg key={hover.id} id={hover.id} alt={card?.name ?? hover.id} card={card} />
    </div>
  )
}
