import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { gameOfCard } from '../../shared/games'
import { gameData } from '../games'
import { GAME, ONE_PIECE } from '../games/current'
import { cardFacts, cardTag, fallbackImgs, type Card } from '../features/decks/cards'

type Props = { id: string; src?: string; alt: string; className?: string; card?: Card }

/** Cor de cada tipo de carta do jogo escolhido, para a carta desenhada em texto. */
let tints: Map<string, string> | null = null
/** Carta de outro jogo desenhada em texto: a janela dela leva ao site oficial. */
function TextCard({ card, className }: { card: Card; className?: string }) {
  const [, ready] = useState(false)
  useEffect(() => {
    if (!tints)
      gameData().then((d) => {
        tints ??= new Map(d.colors.list.map(([v, , css]) => [v, css]))
        ready(true)
      }, () => {})
  }, [])
  const tint = gameOfCard(card.id) === GAME ? tints?.get(card.colors[0]) : undefined
  return (
    <div className={`text-card game ${className ?? ''}`} style={{ '--tint': tint } as CSSProperties}>
      <div className="tc-name">{card.name}</div>
      <div className="tc-meta">
        {cardFacts(card)?.slice(0, 3).map(([k, v]) => <span key={k}>{/^\d+$/.test(v) ? `${k} ${v}` : v}</span>)}
      </div>
      <div className="tc-id">{cardTag(card.id, card)}</div>
    </div>
  )
}

/** Imagem da carta em inglês; se nenhuma fonte carregar, desenha a carta em texto. */
export function CardImg({ id, alt, className, card }: Props) {
  const urls = useMemo(() => fallbackImgs(id), [id])
  const [n, setN] = useState(0)
  if (n >= urls.length) {
    if (!card) return <div className={`img-missing ${className ?? ''}`}>{alt}</div>
    if (!ONE_PIECE && gameOfCard(card.id) !== 'onepiece') return <TextCard card={card} className={className} />
    return (
      <div className={`text-card ${className ?? ''}`} data-color={card.colors[0]?.toLowerCase()}>
        <div className="tc-top">
          {card.cost != null && <span className="tc-cost">{card.cost}</span>}
          {card.power != null && <span className="tc-power">{card.power}</span>}
        </div>
        <div className="tc-name">{card.name}</div>
        <div className="tc-meta">
          {`${card.category} · ${card.colors.join('/')}${card.counter ? ` · +${card.counter}` : ''}`}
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
