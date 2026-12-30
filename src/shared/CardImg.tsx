import { useMemo, useState } from 'react'
import { cardFacts, cardTag, fallbackImgs, type Card } from '../features/decks/cards'

type Props = { id: string; src?: string; alt: string; className?: string; card?: Card }

/** Imagem da carta em inglês; se nenhuma fonte carregar, desenha a carta em texto. */
export function CardImg({ id, alt, className, card }: Props) {
  const urls = useMemo(() => fallbackImgs(id), [id])
  const [n, setN] = useState(0)
  if (n >= urls.length) {
    if (!card) return <div className={`img-missing ${className ?? ''}`}>{alt}</div>
    const facts = cardFacts(card)
    return (
      <div className={`text-card ${className ?? ''}`} data-color={card.colors[0]?.toLowerCase()}>
        <div className="tc-top">
          {card.cost != null && <span className="tc-cost">{card.cost}</span>}
          {card.power != null && <span className="tc-power">{card.power}</span>}
        </div>
        <div className="tc-name">{card.name}</div>
        <div className="tc-meta">
          {facts ? facts.slice(0, 3).map(([, v]) => v).join(' · ') : `${card.category} · ${card.colors.join('/')}${card.counter ? ` · +${card.counter}` : ''}`}
        </div>
        <div className="tc-id">{cardTag(card.id, card)}</div>
      </div>
    )
  }
  return (
    <img
      className={className}
      src={urls[n]}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onContextMenu={(e) => e.preventDefault()}
      onError={() => setN((k) => k + 1)}
    />
  )
}
