import { Icon } from '../../shared/Icon'
import { useState } from 'react'
import { shuffle } from '../game/virtual'
import { G } from '../../games'
import type { GameData } from '../../games/types'
import type { Card } from './cards'
import { baseOf } from './collection'
import type { Deck } from './decks'
import { copiesOf, drawOdds, drawsBy, HAND, loadKeys, mulliganOdds, noneOdds, pct, redealOdds, saveKeys, type Want } from './handOdds'
import { CardImg } from '../../shared/CardImg'
import './hand.css'

type Props = { deck: Pick<Deck, 'leader' | 'cards'>; byId: Map<string, Card>; /** Regra da mão, nos jogos que fogem do comum. */ rule?: GameData['hand'] }
type Hand = { pile: string[]; seen: number; mulligan: boolean }

const TURNS = [1, 2, 3, 4, 5]

const FIRST = HAND === 5 ? 'nas 5 primeiras cartas' : `na mão de ${HAND} cartas`

/** Testar mão inicial: compra mãos do deck e mostra a chance de abrir com as cartas marcadas. */
export function HandTest({ deck, byId, rule }: Props) {
  const deal = (mulligan = false): Hand => ({ pile: shuffle(Object.entries(deck.cards).flatMap(([id, n]) => Array<string>(n).fill(id))), seen: HAND, mulligan })
  const [hand, setHand] = useState<Hand>(deal)
  const [saved, setSaved] = useState(() => loadKeys(deck))
  const [mode, setMode] = useState<Want>('any')

  const copies = copiesOf(deck.cards)
  const size = hand.pile.length
  if (size < HAND)
    return (
      <>
        <p className="muted small">{`Coloque pelo menos ${HAND} cartas no deck para testar a mão.`}</p>
      </>
    )

  // Marcadas que saíram do deck ficam guardadas, mas não entram na conta.
  const keys = saved.filter((id) => copies[id])
  const needs = rule?.needs
  const good = (id: string) => !!needs && byId.has(id) && needs.test(byId.get(id)!)
  const goodCopies = Object.entries(copies).reduce((t, [id, n]) => t + (good(id) ? n : 0), 0)
  const canTrade = (rule?.mulligans ?? 1) > 0
  /** Mão que não vale: não veio nenhuma das cartas obrigatórias. */
  const invalid = !!needs && !hand.pile.slice(0, HAND).some((id) => good(id))
  /** Chance de ter visto as cartas `ids` na mão que valeu e em mais `draws` compras, com a troca de mão do jogo. */
  const odds = (ids: string[], draws: number, w: Want) =>
    needs
      ? redealOdds(size, goodCopies, ids.map((id) => ({ n: copies[id], good: good(id) })), draws, w)
      : canTrade
        ? mulliganOdds(size, ids.map((id) => copies[id]), draws, w)
        : drawOdds(size, ids.map((id) => copies[id]), HAND + draws, w)
  const toggle = (id: string) => {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id]
    setSaved(next)
    saveKeys(deck, next)
  }
  const want: Want = keys.length > 1 ? mode : 'any'
  const wanted = keys.map((id) => copies[id])
  const cards = hand.pile.slice(0, hand.seen)
  const came = keys.filter((id) => cards.some((c) => baseOf(c) === id)).length
  const lucky = want === 'all' ? came === keys.length : came > 0
  const list = Object.keys(copies).sort((a, b) => (byId.get(a)?.cost ?? 99) - (byId.get(b)?.cost ?? 99) || a.localeCompare(b, undefined, { numeric: true }))

  return (
    <>
      <div className={`ht-hand${HAND > 5 ? ' big' : ''}`}>
        {cards.map((id, i) => (
          <div key={i} className={`ht-card${keys.includes(baseOf(id)) ? ' key' : ''}`} data-card-id={id}>
            <CardImg key={id} id={id} alt={byId.get(id)?.name ?? id} card={byId.get(id)} />
            {i >= HAND && <span className="ht-tag">{`compra ${i - HAND + 1}`}</span>}
          </div>
        ))}
      </div>
      {invalid ? (
        <p className="ht-redo" role="status">
          {goodCopies ? `Sem ${needs!.label}: esta mão não vale. Refaça.` : `Este deck não tem ${needs!.label}: nenhuma mão vale.`}
        </p>
      ) : (
        needs && <p className="muted small">{`Chance de a mão vir sem ${needs.label}: ${pct(noneOdds(size, goodCopies))}. Aí ela é refeita.`}</p>
      )}
      {keys.length > 0 && !invalid && (
        <p className={`ht-came${lucky ? ' ok' : ''}`}>
          {keys.length === 1 ? (came ? 'Veio a carta importante.' : 'A carta importante não veio.') : came ? `Cartas importantes que vieram: ${came} de ${keys.length}.` : 'Nenhuma carta importante veio.'}
        </p>
      )}
      <div className="row">
        <button className="primary" onClick={() => setHand(deal())}>
          {invalid && goodCopies ? 'Refazer a mão' : 'Nova mão'}
        </button>
        {canTrade && (
          <button disabled={hand.mulligan || hand.seen > HAND} title={`Devolve a mão inteira, embaralha e compra ${HAND} de novo. Só uma vez por partida, antes de comprar.`} onClick={() => setHand(deal(true))}>
            {hand.mulligan ? 'Mulligan usado' : 'Fazer mulligan'}
          </button>
        )}
        <button disabled={hand.seen >= size || (invalid && goodCopies > 0)} onClick={() => setHand({ ...hand, seen: hand.seen + 1 })}>
          Comprar +1
        </button>
      </div>
      {rule?.hint && <p className="muted small">{rule.hint}</p>}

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
              <b>{pct(needs ? odds(keys, 0, want) : drawOdds(size, wanted, HAND, want))}</b>
              <span>{FIRST}</span>
            </div>
            {canTrade && (
              <div className="ht-big ok">
                <b>{pct(odds(keys, 0, want))}</b>
                <span>usando o mulligan</span>
              </div>
            )}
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
                {(rule?.firstDraws ? [true] : [true, false]).map((first) => (
                  <tr key={String(first)}>
                    <th>{rule?.firstDraws ? 'Chance' : first ? 'Indo em primeiro' : 'Indo em segundo'}</th>
                    {TURNS.map((t) => (
                      <td key={t}>{pct(odds(keys, drawsBy(t, first, rule?.firstDraws), want))}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rule?.firstDraws && <p className="muted small">Neste jogo, quem começa também compra no primeiro turno.</p>}
          {!canTrade ? (
            <p className="muted small">Efeitos que compram ou procuram cartas não entram na conta.</p>
          ) : (
            <p className="muted small">A conta com mulligan troca toda mão que não vier com o que você marcou. Efeitos que compram ou procuram cartas não entram.</p>
          )}
        </>
      )}
      {size !== G.parts[0].min && <p className="muted small">{`A conta usa as ${size} cartas que estão no deck agora.`}</p>}

      <p className="muted small">{canTrade ? `Embaixo de cada carta: a chance de ela vir nas ${HAND} primeiras e a chance usando o mulligan.` : `Embaixo de cada carta: a chance de ela vir na mão de ${HAND} cartas.`}</p>
      <div className="ht-list">
        {list.map((id) => {
          const c = byId.get(id)
          const on = keys.includes(id)
          return (
            <button key={id} className={`ht-pick${on ? ' on' : ''}`} data-card-id={id} aria-pressed={on} title={c?.name ?? id} onClick={() => toggle(id)}>
              <CardImg id={id} alt={c?.name ?? id} card={c} />
              <span className="db-n">×{copies[id]}</span>
              {on && <span className="ht-star"><Icon name="star" size={16} /></span>}
              <span className="ht-pct">
                {canTrade && <>{pct(drawOdds(size, [copies[id]], HAND, 'any'))} · </>}
                <b>{pct(odds([id], 0, 'any'))}</b>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}
