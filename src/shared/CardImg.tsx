import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { gameOfCard } from '../../shared/games'
import { categoryPt, colorPt } from '../features/decks/cardText'
import { cardFacts, cardTag, fallbackImgs, loadCatalog, type Card } from '../features/decks/cards'
import { gameData } from '../games'
import { GAME } from '../games/current'
import { LANG } from '../i18n'
import { SAMPLE, hasSample, officialUrl } from './officialArt'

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
  if (c && gameOfCard(c.id) !== 'onepiece') return <TextCard card={c} className={className} />
  return c ? <DrawnCard card={c} className={className} /> : <div className={`img-missing ${className ?? ''}`}>{alt || id}</div>
}

/** Link para a carta de One Piece no site oficial, onde ficam a imagem e o texto. */
export function OfficialLink({ id }: { id: string }) {
  return (
    <a className="official-link small" href={officialUrl(id)} target="_blank" rel="noopener noreferrer">
      Ver a carta no site oficial
    </a>
  )
}

/** A carta na tela: a imagem em inglês ou, se o jogo não mostra fotos ou nenhuma carregou, a carta desenhada pelo app. */
export function CardImg({ id, alt, className, card }: Props) {
  const urls = useMemo(() => fallbackImgs(id), [id])
  const [n, setN] = useState(0)
  // Marca SAMPLE (só One Piece): a foto baixa, passa para o fundo e a marca vira a imagem, sem um elemento a mais que mudaria o layout das telas.
  // 0 = baixando a foto, 1 = trocando, 2 = pronta. A carta só aparece com a marca.
  const mark = hasSample(id)
  const [step, setStep] = useState(0)
  if (n >= urls.length) return <DrawnById id={id} alt={alt} className={className} card={card} />
  const style: CSSProperties | undefined = !mark ? undefined : { opacity: step < 2 ? 0 : undefined, ...(step && { backgroundImage: `url("${urls[n]}")`, backgroundSize: 'cover', backgroundPosition: 'center', backgroundOrigin: 'content-box' }) }
  return (
    <img
      className={className}
      src={mark && step ? SAMPLE : urls[n]}
      style={style}
      onLoad={mark && step < 2 ? () => setStep(step + 1) : undefined}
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
