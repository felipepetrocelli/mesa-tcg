import { useState } from 'react'
import { shuffle } from '../game/virtual'
import type { Card } from './cards'
import { baseOf } from './collection'
import type { Deck } from './decks'
import { copiesOf, drawOdds, drawsBy, HAND, loadKeys, mulliganOdds, pct, saveKeys, type Want } from './handOdds'
import { CardImg } from '../../shared/CardImg'
import './hand.css'

type Props = { deck: Pick<Deck, 'leader' | 'cards'>; byId: Map<string, Card>; onClose: () => void }
type Hand = { pile: string[]; seen: number; mulligan: boolean }

const TURNS = [1, 2, 3, 4, 5]

/** Testar mão inicial: compra mãos do deck e mostra a chance de abrir com as cartas marcadas. */
export function HandTest({ deck, byId, onClose }: Props) {
  const deal = (mulligan = false): Hand => ({ pile: shuffle(Object.entries(deck.cards).flatMap(([id, n]) => Array<string>(n).fill(id))), seen: HAND, mulligan })
  const [hand, setHand] = useState<Hand>(deal)
  const [saved, setSaved] = useState(() => loadKeys(deck))
  const [mode, setMode] = useState<Want>('any')

  const copies = copiesOf(deck.cards)
  const size = hand.pile.length
  const head = (
    <div className="ht-head">
      <strong>🖐️ Testar mão inicial</strong>
      <button className="small-btn" onClick={onClose} aria-label="Fechar">
        ✕
      </button>
    </div>
  )
  if (size < HAND)
    return (
      <>
        {head}
        <p className="muted small">Coloque pelo menos 5 cartas no deck para testar a mão.</p>
      </>
    )

  // Marcadas que saíram do deck ficam guardadas, mas não entram na conta.
  const keys = saved.filter((id) => copies[id])
  const toggle = (id: string) => {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id]
    setSaved(next)
    saveKeys(deck, next)
  }
  const want: Want = keys.length > 1 ? mode : 'any'
  const wanted = keys.map((id) => copies[id])
  const cards = hand.pile.slice(0, hand.seen)
  const came = keys.filter((id) => cards.some((c) => baseOf(c) === id)).length
  const good = want === 'all' ? came === keys.length : came > 0
  const list = Object.keys(copies).sort((a, b) => (byId.get(a)?.cost ?? 99) - (byId.get(b)?.cost ?? 99) || a.localeCompare(b, undefined, { numeric: true }))

  return (
    <>
      {head}
      <div className="ht-hand">
        {cards.map((id, i) => (
          <div key={i} className={`ht-card${keys.includes(baseOf(id)) ? ' key' : ''}`} data-card-id={id}>
            <CardImg key={id} id={id} alt={byId.get(id)?.name ?? id} card={byId.get(id)} />
            {i >= HAND && <span className="ht-tag">{`compra ${i - HAND + 1}`}</span>}
          </div>
        ))}
      </div>
      {keys.length > 0 && (
        <p className={`ht-came${good ? ' ok' : ''}`}>
          {keys.length === 1 ? (came ? '⭐ Veio a carta importante.' : 'A carta importante não veio.') : came ? `⭐ Cartas importantes que vieram: ${came} de ${keys.length}.` : 'Nenhuma carta importante veio.'}
        </p>
      )}
      <div className="row">
        <button className="primary" onClick={() => setHand(deal())}>
          Nova mão
        </button>
        <button disabled={hand.mulligan || hand.seen > HAND} title="Devolve a mão inteira, embaralha e compra 5 de novo. Só uma vez por partida, antes de comprar." onClick={() => setHand(deal(true))}>
          {hand.mulligan ? 'Mulligan usado' : 'Fazer mulligan'}
        </button>
        <button disabled={hand.seen >= size} onClick={() => setHand({ ...hand, seen: hand.seen + 1 })}>
          Comprar +1
        </button>
      </div>

      <h3 className="ht-title">Chance de abrir com as cartas que importam</h3>
      {keys.length === 0 ? (
        <p className="muted small">Toque abaixo nas cartas que você quer ver no começo da partida.</p>
      ) : (
        <>
          {keys.length > 1 && (
            <span className="seg">
              <button className={want === 'any' ? 'on' : ''} onClick={() => setMode('any')}>
                Pelo menos uma
              </button>
              <button className={want === 'all' ? 'on' : ''} onClick={() => setMode('all')}>
                Todas juntas
              </button>
            </span>
          )}
          <div className="ht-odds">
            <div className="ht-big">
              <b>{pct(drawOdds(size, wanted, HAND, want))}</b>
              <span>nas 5 primeiras cartas</span>
            </div>
            <div className="ht-big ok">
              <b>{pct(mulliganOdds(size, wanted, 0, want))}</b>
              <span>usando o mulligan</span>
            </div>
            <table className="ht-turns">
              <thead>
                <tr>
                  <th>Até o seu turno</th>
                  {TURNS.map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[true, false].map((first) => (
                  <tr key={String(first)}>
                    <th>{first ? 'Indo em primeiro' : 'Indo em segundo'}</th>
                    {TURNS.map((t) => (
                      <td key={t}>{pct(mulliganOdds(size, wanted, drawsBy(t, first), want))}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">A conta com mulligan troca toda mão que não vier com o que você marcou. Efeitos que compram ou procuram cartas não entram.</p>
        </>
      )}
      {size !== 50 && <p className="muted small">{`A conta usa as ${size} cartas que estão no deck agora.`}</p>}

      <p className="muted small">Embaixo de cada carta: a chance de ela vir nas 5 primeiras e a chance usando o mulligan.</p>
      <div className="ht-list">
        {list.map((id) => {
          const c = byId.get(id)
          const on = keys.includes(id)
          return (
            <button key={id} className={`ht-pick${on ? ' on' : ''}`} data-card-id={id} aria-pressed={on} title={c?.name ?? id} onClick={() => toggle(id)}>
              <CardImg id={id} alt={c?.name ?? id} card={c} />
              <span className="db-n">×{copies[id]}</span>
              {on && <span className="ht-star">⭐</span>}
              <span className="ht-pct">
                {pct(drawOdds(size, [copies[id]], HAND, 'any'))} · <b>{pct(mulliganOdds(size, [copies[id]], 0, 'any'))}</b>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
