import { useState } from 'react'
import { ONE_PIECE } from '../../games/current'
import { cardTag, type Card } from './cards'
import { deckProgress, ownDeck, type Cards } from './collection'
import type { Deck } from './decks'
import { priceSite, priceUrl } from './shop'
import { CardImg } from '../../shared/CardImg'

type Props = { deck: Pick<Deck, 'leader' | 'cards' | 'parts'>; owned: Cards; byId: Map<string, Card>; onChange: (c: Cards) => void }

/** Compara um deck com a coleção: cartas que faltam, com botão para marcar e copiar a lista. */
export function MissingCards({ deck, owned, byId, onChange }: Props) {
  const [copied, setCopied] = useState(false)
  const { total, have, missing } = deckProgress(deck, owned, byId)
  if (!total) return <p className="muted small">Este deck ainda está vazio.</p>
  if (!missing.length) return <p className="col-done">Você tem todas as {total} cartas deste deck.</p>
  const line = ({ id, n }: (typeof missing)[number]) => {
    const c = byId.get(id)
    // One Piece: código e nome. Outros jogos: do jeito que as listas deles são ("4 Nest Ball SVI 181").
    return ONE_PIECE || !c ? `${n}x ${id} ${c?.name ?? ''}`.trim() : `${n} ${c.enName ?? c.name} ${cardTag(id, c)}`
  }
  const site = priceSite(missing[0].id, byId.get(missing[0].id))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(missing.map(line).join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* navegador não deixou copiar */
    }
  }
  return (
    <div className="col-missing">
      {ONE_PIECE ? (
        <p>
          Você tem <b>{have}</b> de {total} cartas (contando o líder). {total - have === 1 ? 'Falta' : 'Faltam'} <b>{total - have}</b>:
        </p>
      ) : (
        <p>
          Você tem <b>{have}</b> de {total} cartas. {total - have === 1 ? 'Falta' : 'Faltam'} <b>{total - have}</b>:
        </p>
      )}
      {site && <p className="muted small">{`“Ver preço” abre a carta no site da ${site}, com os preços das lojas em reais.`}</p>}
      {!ONE_PIECE && <p className="muted small">Uma cópia de outra coleção também conta, se for a mesma carta.</p>}
      <div className="col-mlist">
        {missing.map((m) => {
          const c = byId.get(m.id)
          const price = priceUrl(m.id, c)
          return (
            <div key={m.id} className="col-mcard" data-card-id={m.id}>
              <CardImg id={m.id} alt={c?.name ?? m.id} card={c} />
              <span className="col-mn">{m.n === 1 ? 'falta 1' : `faltam ${m.n}`}</span>
              <span className="db-cap" title={c?.name}>
                {c?.name ?? m.id}
              </span>
              {price && (
                <a className="col-price" href={price} target="_blank" rel="noopener noreferrer" title={`Ver o preço de ${c?.name ?? m.id} na ${site}`}>
                  Ver preço
                </a>
              )}
              <button className="small-btn" title={`Marcar mais 1 ${c?.name ?? m.id} na coleção`} onClick={() => onChange({ [m.id]: (owned[m.id] ?? 0) + 1 })}>
                + Tenho 1
              </button>
            </div>
          )
        })}
      </div>
      <div className="row">
        <button className="small-btn" onClick={() => void copy()}>
          {copied ? 'Copiado!' : 'Copiar o que falta'}
        </button>
        <button className="small-btn" onClick={() => onChange(ownDeck(deck, owned, byId))}>
          Tenho este deck inteiro
        </button>
      </div>
    </div>
  )
}
