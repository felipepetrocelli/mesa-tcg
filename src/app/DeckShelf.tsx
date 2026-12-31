import cardBack from '../assets/look/back-padrao.svg'
import type { Card } from '../features/decks/cards'
import { deckSize, isMine, type Deck } from '../features/decks/decks'
import { CardImg } from '../shared/CardImg'
import { Icon } from '../shared/Icon'

type Props = {
  /** Os mesmos decks (e a mesma ordem) da lista de "Jogar": o índice é o que fica escolhido. */
  decks: Deck[]
  deckIdx: number
  byId?: Map<string, Card>
  onUse: (i: number) => void
  /** Abre o montador neste deck; sem deck, num deck novo. */
  onOpen: (deck: Deck | 'new') => void
}

/** Decks do jogador, com a carta que representa cada um: escolher qual usar ou abrir no montador. */
export function DeckShelf({ decks, deckIdx, byId, onUse, onOpen }: Props) {
  const mine = decks.map((d, i) => ({ d, i })).filter((x) => isMine(x.d))
  return (
    <section className="panel lp-decks">
      <div className="lp-head">
        <h2>Meus decks</h2>
        <button className="primary lp-new" onClick={() => onOpen('new')} title="Abrir o montador de decks">
          <Icon name="plus" size={17} /> Montar deck
        </button>
      </div>
      {mine.length ? (
        <ul className="ds-list">
          {mine.map(({ d, i }) => {
            const lead = d.leader ? byId?.get(d.leader) : undefined
            const on = i === deckIdx
            return (
              <li key={i} className={on ? 'on' : ''}>
                <span className="ds-img" data-card-id={d.leader ?? undefined}>
                  {d.leader ? <CardImg key={d.leader} id={d.leader} alt="" card={lead} /> : <img src={cardBack} alt="" />}
                </span>
                <span className="ds-main">
                  <strong translate="no">{d.name}</strong>
                  <small>{`${deckSize(d)} cartas`}</small>
                  <span className="ds-acts">
                    {on ? (
                      <b className="ds-on">
                        <Icon name="check" size={16} /> Em uso
                      </b>
                    ) : (
                      <button onClick={() => onUse(i)} title={`Jogar com ${d.name}`}>
                        Usar
                      </button>
                    )}
                    <button onClick={() => onOpen(d)} title={`Abrir ${d.name} no montador`}>
                      <Icon name="pencil" size={15} /> Editar
                    </button>
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="no-items">
          <Icon name="cards" size={34} />
          <strong>Você ainda não tem decks neste jogo</strong>
          <p className="muted small">Monte a lista do deck que está na sua mesa ou cole uma lista de outro site. É ela que ajuda a câmera a reconhecer as suas cartas.</p>
        </div>
      )}
    </section>
  )
}
