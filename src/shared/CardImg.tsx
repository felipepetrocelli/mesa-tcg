import { useEffect, useMemo, useState } from 'react'
import { categoryPt, colorPt } from '../features/decks/cardText'
import { fallbackImgs, loadCatalog, type Card } from '../features/decks/cards'
import { LANG } from '../i18n'
import { OFFICIAL_ART, officialUrl } from './officialArt'

type Props = { id: string; src?: string; alt: string; className?: string; card?: Card }

const TINT: Record<string, string> = { Red: '#d8453b', Green: '#2f9e62', Blue: '#2f7fd0', Purple: '#8a4fc9', Black: '#8a8f9c', Yellow: '#e0b934' }

/** Carta desenhada pelo app: nome, código e números, sem nada da arte oficial. */
function DrawnCard({ card, className }: { card: Card; className?: string }) {
  const [a, b] = card.colors.map((c) => TINT[c] ?? '#8a94a8')
  const pt = LANG === 'pt'
  return (
    <div
      className={`text-card drawn ${className ?? ''}`}
      style={{ background: `linear-gradient(#141b2b8c, #141b2bd9 65%), linear-gradient(120deg, ${a ?? '#8a94a8'} 50%, ${b ?? a ?? '#8a94a8'} 50%)`, borderColor: a }}
      translate="no"
    >
      <div className="tc-top">
        <span>{card.cost ?? ''}</span>
        <span>{card.power ?? ''}</span>
      </div>
      <div className="tc-name">{card.name}</div>
      <div className="tc-meta">
        <span>{pt ? categoryPt(card.category) : card.category}</span>
        <span>{card.colors.map((c) => (pt ? colorPt(c) : c)).join('/')}</span>
        {card.counter ? <span>{`+${card.counter}`}</span> : null}
      </div>
      <div className="tc-id">{card.id.split('_')[0]}</div>
    </div>
  )
}

/** Tela que só tem o código da carta: busca os dados no catálogo. */
function DrawnById({ id, alt, className, card }: Props) {
  const [found, setFound] = useState<Card>()
  useEffect(() => {
    if (card) return
    let live = true
    loadCatalog().then((all) => live && setFound(all.find((c) => c.id === id)), () => {})
    return () => {
      live = false
    }
  }, [id, card])
  const c = card ?? found
  return c ? <DrawnCard card={c} className={className} /> : <div className={`img-missing ${className ?? ''}`}>{alt || id}</div>
}

/** Link para a carta no site oficial, onde ficam a imagem e o texto. */
export function OfficialLink({ id }: { id: string }) {
  return (
    <a className="official-link small" href={officialUrl(id)} target="_blank" rel="noopener noreferrer">
      Ver a carta no site oficial
    </a>
  )
}

/** A carta na tela: desenhada pelo app ou, com OFFICIAL_ART, a imagem oficial em inglês. */
export function CardImg(p: Props) {
  return OFFICIAL_ART ? <Photo {...p} /> : <DrawnById {...p} />
}

/** Imagem oficial em inglês; se nenhuma fonte carregar, a carta desenhada. */
function Photo({ id, alt, className, card }: Props) {
  const urls = useMemo(() => fallbackImgs(id), [id])
  const [n, setN] = useState(0)
  if (n >= urls.length) return card ? <DrawnCard card={card} className={className} /> : <div className={`img-missing ${className ?? ''}`}>{alt}</div>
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
