import { cardFacts, type Card } from '../features/decks/cards'
import './card-facts.css'

/** Dados da carta nos jogos do registro (PS, tipo, raridade…). No One Piece não mostra nada: a linha de custo e poder é da janela. */
export function CardFacts({ card, className }: { card: Card; className: string }) {
  const facts = cardFacts(card)
  if (!facts?.length) return null
  return (
    <dl className={className}>
      {facts.flatMap(([label, value]) => [<dt key={label}>{label}</dt>, <dd key={`${label}=`}>{value}</dd>])}
    </dl>
  )
}
