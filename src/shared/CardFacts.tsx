import { cardFacts, officialLink, type Card } from '../features/decks/cards'
import { Icon } from './Icon'
import './card-facts.css'

/** Dados da carta nos jogos do registro (PS, tipo, raridade…). No One Piece não mostra nada: a linha de custo e poder é da janela. */
export function CardFacts({ card, className }: { card: Card; className: string }) {
  const facts = cardFacts(card)
  const site = officialLink(card)
  if (!facts?.length && !site) return null
  return (
    <>
    <dl className={className}>
      {facts?.flatMap(([label, value]) => [<dt key={label}>{label}</dt>, <dd key={`${label}=`}>{value}</dd>])}
    </dl>
    {site && (
      <a className="card-site" href={site.url} target="_blank" rel="noopener noreferrer">
        <Icon name="link" size={16} /> Ler a carta em {site.name}
      </a>
    )}
    </>
  )
}
