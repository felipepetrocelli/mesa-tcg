import { ONE_PIECE } from '../../games/current'
import { CardImg } from '../../shared/CardImg'
import { Icon } from '../../shared/Icon'
import type { Card } from './cards'
import { baseOf, type Cards, type DeckProgress } from './collection'
import { defOfDeck } from './deckParts'
import { deckSize, type Deck } from './decks'
import { MissingCards } from './MissingCards'

type Props = { deck: Deck; p: DeckProgress; open: boolean; onToggle: () => void; owned: Cards; byId: Map<string, Card>; onChange: (c: Cards) => void }

/** Um deck na aba "O que falta nos decks": quanto você já tem dele e, aberto, as cartas que faltam. */
export function DeckNeedRow({ deck, p, open, onToggle, owned, byId, onChange }: Props) {
  return (
    <div className="col-deck">
      <button className="col-dhead" aria-expanded={open} onClick={onToggle}>
        {deck.leader && <CardImg id={ONE_PIECE ? baseOf(deck.leader) : deck.leader} alt="" card={byId.get(deck.leader)} />}
        <span className="col-dname">
          <strong>{deck.name}</strong>
          <span className="col-bar">
            <i style={{ width: `${(p.have / p.total) * 100}%` }} />
          </span>
          <small className="muted">
            {p.missing.length ? `Você tem ${p.have} de ${p.total} · ${p.total - p.have === 1 ? 'falta 1' : `faltam ${p.total - p.have}`}` : 'Você tem todas as cartas'}
            {deckSize(deck) < defOfDeck(deck).parts[0].min && ' · deck ainda incompleto'}
          </small>
        </span>
        <Icon name={open ? 'up' : 'down'} size={16} />
      </button>
      {open && <MissingCards deck={deck} owned={owned} byId={byId} onChange={onChange} />}
    </div>
  )
}
