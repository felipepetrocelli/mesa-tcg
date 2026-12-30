import { useState } from 'react'
import type { Card } from './cards'
import { deckProgress, ownDeck, type Cards } from './collection'
import type { Deck } from './decks'
import { priceUrl } from './shop'
import { ShoppingList } from './ShoppingList'
import { CardImg } from '../../shared/CardImg'
import { Icon } from '../../shared/Icon'

type Props = { deck: Pick<Deck, 'leader' | 'cards'>; owned: Cards; byId: Map<string, Card>; onChange: (c: Cards) => void }

/** Compara um deck com a coleção: cartas que faltam, com botão para marcar e abrir a lista de compras. */
export function MissingCards({ deck, owned, byId, onChange }: Props) {
  const [shop, setShop] = useState(false)
  const { total, have, missing } = deckProgress(deck, owned)
  if (!total) return <p className="muted small">Este deck ainda está vazio.</p>
  if (!missing.length) return <p className="col-done">Você tem todas as {total} cartas deste deck.</p>
  return (
    <div className="col-missing">
      <p>
        Você tem <b>{have}</b> de {total} cartas (contando o líder). {total - have === 1 ? 'Falta' : 'Faltam'} <b>{total - have}</b>:
      </p>
      <p className="muted small">“Ver preço” abre a carta no site da Liga One Piece, com os preços das lojas em reais.</p>
      <div className="col-mlist">
        {missing.map((m) => {
          const c = byId.get(m.id)
          return (
            <div key={m.id} className="col-mcard" data-card-id={m.id}>
              <CardImg id={m.id} alt={c?.name ?? m.id} card={c} />
              <span className="col-mn">{m.n === 1 ? 'falta 1' : `faltam ${m.n}`}</span>
              <span className="db-cap" title={c?.name}>
                {c?.name ?? m.id}
              </span>
              <a className="col-price" href={priceUrl(m.id)} target="_blank" rel="noopener noreferrer" title={`Ver o preço de ${c?.name ?? m.id} na Liga One Piece`}>
                Ver preço
              </a>
              <button className="small-btn" title={`Marcar mais 1 ${c?.name ?? m.id} na coleção`} onClick={() => onChange({ [m.id]: (owned[m.id] ?? 0) + 1 })}>
                + Tenho 1
              </button>
            </div>
          )
        })}
      </div>
      <div className="row">
        <button className="small-btn primary" onClick={() => setShop(true)}>
          <Icon name="tag" size={15} /> Lista de compras
        </button>
        <button className="small-btn" onClick={() => onChange(ownDeck(deck, owned))}>
          Tenho este deck inteiro
        </button>
      </div>
      {shop && <ShoppingList missing={missing} owned={owned} byId={byId} onChange={onChange} onClose={() => setShop(false)} />}
    </div>
  )
}
