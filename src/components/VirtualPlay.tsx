import { useState } from 'react'
import type { Card } from '../lib/cards'
import type { Deck } from '../lib/decks'
import { deckSize } from '../lib/decks'
import {
  attachDon,
  draw,
  mapCard,
  moveTo,
  mulligan,
  newGame,
  shuffle,
  startGame,
  takeLife,
  type PublicBoard,
  type VCard,
  type VState,
  type Zone,
} from '../lib/virtual'
import { CardImg } from './CardImg'

type Where = 'hand' | 'chars' | 'stage' | 'leader' | 'trash' | 'deck' | 'life'

export function zoneOf(s: VState, uid: string): Where | null {
  if (s.leader?.uid === uid) return 'leader'
  if (s.stage?.uid === uid) return 'stage'
  if (s.chars.some((c) => c.uid === uid)) return 'chars'
  if (s.hand.some((c) => c.uid === uid)) return 'hand'
  if (s.trash.some((c) => c.uid === uid)) return 'trash'
  if (s.deck.some((c) => c.uid === uid)) return 'deck'
  if (s.life.some((c) => c.uid === uid)) return 'life'
  return null
}

function findCard(s: VState, uid: string): VCard | null {
  for (const c of [s.leader, s.stage, ...s.chars, ...s.hand, ...s.trash, ...s.deck, ...s.life]) if (c?.uid === uid) return c
  return null
}

/** Ação: novo estado + texto do registro (público = o oponente também vê). */
export type Act = (next: VState, log?: { text: string; public?: boolean }) => void

type Props = {
  state: VState | null
  act: Act
  reset: (s: VState | null) => void
  byId: Map<string, Card>
  decks: Deck[]
  deckIdx: number
  setDeckIdx: (i: number) => void
  onOpenDecks: () => void
  onFocus: (c: Card) => void
  onReveal: (c: Card) => void
  onUndo?: () => void
}

/** Uma carta do tabuleiro virtual. */
export function VCardView({
  c,
  card,
  selected,
  onClick,
  small,
}: {
  c: VCard
  card?: Card
  selected?: boolean
  onClick?: () => void
  small?: boolean
}) {
  return (
    <button className={`vp-card ${c.rested ? 'rested' : ''} ${selected ? 'sel' : ''} ${small ? 'sm' : ''}`} onClick={onClick} title={card ? `${card.name} · ${c.id}` : c.id}>
      <CardImg id={c.id} alt={card?.name ?? c.id} card={card} className="vc-img" />
      {!!c.don && <span className="vc-don">+{c.don} DON</span>}
    </button>
  )
}

export function CardBack({ n, label }: { n: number; label: string }) {
  return (
    <div className="vback">
      <span className="vb-n">{n}</span>
      <span className="vb-l">{label}</span>
    </div>
  )
}

export function VirtualPlay({ state: s, act, reset, byId, decks, deckIdx, setDeckIdx, onOpenDecks, onFocus, onReveal, onUndo }: Props) {
  const [sel, setSel] = useState<string | null>(null)
  const [view, setView] = useState<'trash' | 'deck' | null>(null)
  const [peek, setPeek] = useState(5)

  if (!s) {
    const d = decks[deckIdx] ?? decks[0]
    return (
      <div className="panel vplay">
        <h2>Deck virtual</h2>
        {decks.length === 0 ? (
          <p className="muted">Você ainda não tem decks. Monte um ou cole a lista de um deck.</p>
        ) : (
          <div className="row">
            <select value={decks[deckIdx] ? deckIdx : 0} onChange={(e) => setDeckIdx(Number(e.target.value))}>
              {decks.map((d, i) => (
                <option key={i} value={i}>
                  {d.name} ({deckSize(d)} cartas)
                </option>
              ))}
            </select>
            <button
              className="primary"
              disabled={!d || !d.leader || deckSize(d) === 0}
              onClick={() => d && act(newGame(d), { text: `embaralhou o deck "${d.name}" e comprou 5 cartas.`, public: true })}
            >
              Embaralhar e comprar 5
            </button>
          </div>
        )}
        {d && !d.leader && <p className="muted small">Esse deck não tem líder. Abra "Meus decks" e escolha um.</p>}
        <button onClick={onOpenDecks}>Meus decks</button>
      </div>
    )
  }

  const name = (c: VCard | null | undefined) => (c ? (byId.get(c.id)?.name ?? c.id) : '')
  const leaderCard = s.leader ? byId.get(s.leader.id) : undefined
  const leaderLife = leaderCard?.cost ?? 5
  const selCard = sel ? findCard(s, sel) : null
  const selZone = sel ? zoneOf(s, sel) : null
  const pick = (c: VCard) => {
    setSel(c.uid === sel ? null : c.uid)
    const card = byId.get(c.id)
    if (card) onFocus(card)
  }

  const ZONE_NAME: Record<Zone, string> = {
    hand: 'para a mão',
    chars: 'como Personagem',
    stage: 'no Palco',
    trash: 'no lixo',
    deckTop: 'no topo do deck',
    deckBottom: 'no fundo do deck',
    life: 'na vida',
    leader: '',
  }
  const move = (zone: Zone) => {
    if (!selCard || !selZone) return
    const from = selZone
    const hidden = (from === 'hand' || from === 'deck' || from === 'life') && (zone === 'hand' || zone === 'deckTop' || zone === 'deckBottom' || zone === 'life')
    const n = name(selCard)
    let text: string
    if (from === 'hand' && (zone === 'chars' || zone === 'stage')) text = `jogou ${n} ${ZONE_NAME[zone]}.`
    else if (zone === 'trash' && (from === 'chars' || from === 'stage')) text = `${n} foi para o lixo (KO).`
    else if (zone === 'trash' && from === 'hand') text = `usou/descartou ${n} (lixo).`
    else if (hidden) text = `moveu uma carta ${from === 'hand' ? 'da mão' : from === 'deck' ? 'do deck' : 'da vida'} ${ZONE_NAME[zone]}.`
    else text = `colocou ${n} ${ZONE_NAME[zone]}.`
    act(moveTo(s, selCard.uid, zone), { text, public: true })
    if (zone !== 'chars' && zone !== 'stage') setSel(null)
  }
  const toggleRest = () => {
    if (!selCard) return
    act(
      mapCard(s, selCard.uid, (c) => ({ ...c, rested: !c.rested })),
      { text: `${selCard.rested ? 'desvirou' : 'descansou'} ${name(selCard)}.`, public: true },
    )
  }
  const donOn = () => selCard && act(attachDon(s, selCard.uid), { text: `deu +1 DON!! para ${name(selCard)}.`, public: true })
  const donOff = () =>
    selCard &&
    selCard.don &&
    act({ ...mapCard(s, selCard.uid, (c) => ({ ...c, don: (c.don ?? 1) - 1 })), donRested: s.donRested + 1 }, { text: `tirou 1 DON!! de ${name(selCard)}.`, public: true })

  const startDisabled = s.started
  const attachedTotal = [s.leader, s.stage, ...s.chars].reduce((a, c) => a + (c?.don ?? 0), 0)

  const viewing = view === 'trash' ? [...s.trash].reverse() : view === 'deck' ? s.deck.slice(0, peek) : []

  return (
    <div className="panel vplay">
      <div className="vplay-head">
        <h2>Seu tabuleiro virtual</h2>
        <span className="muted small">{s.deckName}</span>
        <span className="spacer" />
        {onUndo && (
          <button onClick={onUndo} title="Desfaz a última ação">
            ↶ Desfazer
          </button>
        )}
        <button
          onClick={() => {
            if (confirm('Encerrar esta partida virtual? O tabuleiro será limpo.')) {
              reset(null)
              setSel(null)
            }
          }}
        >
          Nova partida
        </button>
      </div>

      {!s.started && (
        <div className="vplay-setup">
          <span>Mão inicial ({s.hand.length} cartas).</span>
          <button
            disabled={s.mulliganUsed}
            onClick={() => act(mulligan(s), { text: 'fez mulligan (trocou a mão inicial).', public: true })}
          >
            {s.mulliganUsed ? 'Mulligan já usado' : 'Mulligan (trocar mão)'}
          </button>
          <button
            className="primary"
            disabled={startDisabled}
            onClick={() => act(startGame(s, leaderLife), { text: `manteve a mão e colocou ${leaderLife} vidas.`, public: true })}
          >
            Manter mão e colocar {leaderLife} vidas
          </button>
        </div>
      )}

      <div className="vmat">
        <div className="vrow">
          <div className="vp-zone chars">
            <span className="vz-label">Personagens ({s.chars.length})</span>
            <div className="vz-cards">
              {s.chars.map((c) => (
                <VCardView key={c.uid} c={c} card={byId.get(c.id)} selected={sel === c.uid} onClick={() => pick(c)} />
              ))}
            </div>
          </div>
        </div>
        <div className="vrow">
          <div className="vp-zone">
            <span className="vz-label">Vida</span>
            <CardBack n={s.life.length} label="vidas" />
            <div className="vz-btns">
              <button className="small-btn" disabled={!s.life.length} onClick={() => act(takeLife(s), { text: `tomou 1 de dano (vida ${s.life.length} → ${s.life.length - 1}).`, public: true })}>
                Tomar dano
              </button>
              <button
                className="small-btn"
                disabled={!s.life.length}
                onClick={() => act(moveTo(s, s.life[s.life.length - 1].uid, 'trash'), { text: `mandou 1 vida para o lixo.`, public: true })}
              >
                Vida → lixo
              </button>
              <button
                className="small-btn"
                disabled={!s.deck.length}
                onClick={() => act(moveTo(s, s.deck[0].uid, 'life'), { text: `adicionou o topo do deck à vida.`, public: true })}
              >
                Topo do deck → vida
              </button>
            </div>
          </div>
          <div className="vp-zone">
            <span className="vz-label">Líder</span>
            {s.leader && <VCardView c={s.leader} card={leaderCard} selected={sel === s.leader.uid} onClick={() => pick(s.leader!)} />}
          </div>
          <div className="vp-zone">
            <span className="vz-label">Palco</span>
            {s.stage ? <VCardView c={s.stage} card={byId.get(s.stage.id)} selected={sel === s.stage.uid} onClick={() => pick(s.stage!)} /> : <div className="vempty" />}
          </div>
          <div className="vp-zone">
            <span className="vz-label">Deck</span>
            <CardBack n={s.deck.length} label="cartas" />
            <div className="vz-btns">
              <button className="small-btn" disabled={!s.deck.length} onClick={() => act(draw(s), { text: 'comprou 1 carta.', public: true })}>
                Comprar 1
              </button>
              <button className="small-btn" onClick={() => setView(view === 'deck' ? null : 'deck')}>
                {view === 'deck' ? 'Fechar' : 'Olhar / buscar'}
              </button>
              <button className="small-btn" onClick={() => act({ ...s, deck: shuffle(s.deck) }, { text: 'embaralhou o deck.', public: true })}>
                Embaralhar
              </button>
            </div>
          </div>
          <div className="vp-zone">
            <span className="vz-label">Lixo ({s.trash.length})</span>
            {s.trash.length ? (
              <VCardView c={s.trash[s.trash.length - 1]} card={byId.get(s.trash[s.trash.length - 1].id)} onClick={() => setView(view === 'trash' ? null : 'trash')} />
            ) : (
              <div className="vempty" />
            )}
          </div>
          <div className="vp-zone don">
            <span className="vz-label">DON!!</span>
            <div className="don-counts">
              <span title="Ativos">
                <b>{s.donActive}</b> ativos
              </span>
              <span title="Descansados">
                <b>{s.donRested}</b> descansados
              </span>
              <span title="Anexados em cartas">
                <b>{attachedTotal}</b> anexados
              </span>
              <span className="muted" title="Deck de DON!!">
                {s.donDeck} no deck
              </span>
            </div>
            <div className="vz-btns">
              <button
                className="small-btn"
                disabled={!s.donActive}
                onClick={() => act({ ...s, donActive: s.donActive - 1, donRested: s.donRested + 1 }, { text: `pagou 1 DON!! (${s.donActive - 1} ativos).`, public: true })}
              >
                Pagar 1
              </button>
              <button
                className="small-btn"
                disabled={!s.donActive && !s.donRested}
                onClick={() =>
                  act(
                    s.donRested ? { ...s, donRested: s.donRested - 1, donDeck: s.donDeck + 1 } : { ...s, donActive: s.donActive - 1, donDeck: s.donDeck + 1 },
                    { text: 'devolveu 1 DON!! ao deck de DON!!.', public: true },
                  )
                }
              >
                Devolver 1
              </button>
              <button
                className="small-btn"
                disabled={!s.donDeck}
                onClick={() => act({ ...s, donDeck: s.donDeck - 1, donActive: s.donActive + 1 }, { text: 'pegou +1 DON!! do deck de DON!!.', public: true })}
              >
                +1 do deck
              </button>
            </div>
          </div>
        </div>
      </div>

      {view && (
        <div className="vviewer">
          <div className="row">
            <strong>{view === 'trash' ? `Lixo (${s.trash.length})` : `Deck: ${Math.min(peek, s.deck.length)} de ${s.deck.length} cartas, a partir do topo`}</strong>
            {view === 'deck' && (
              <>
                <button className="small-btn" onClick={() => setPeek(5)}>
                  Topo 5
                </button>
                <button className="small-btn" onClick={() => setPeek(s.deck.length)}>
                  Deck inteiro
                </button>
              </>
            )}
            <span className="spacer" />
            <button
              className="small-btn"
              onClick={() => {
                if (view === 'deck') act({ ...s, deck: shuffle(s.deck) }, { text: 'embaralhou o deck.', public: true })
                setView(null)
              }}
            >
              {view === 'deck' ? 'Fechar e embaralhar' : 'Fechar'}
            </button>
            {view === 'deck' && (
              <button className="small-btn" onClick={() => setView(null)}>
                Fechar sem embaralhar
              </button>
            )}
          </div>
          <div className="vz-cards">
            {viewing.map((c) => (
              <VCardView key={c.uid} c={c} card={byId.get(c.id)} small selected={sel === c.uid} onClick={() => pick(c)} />
            ))}
          </div>
        </div>
      )}

      {selCard && selZone && (
        <div className="vactions">
          <strong>{name(selCard)}</strong>
          {(selZone === 'chars' || selZone === 'stage' || selZone === 'leader') && (
            <>
              <button onClick={toggleRest}>{selCard.rested ? 'Desvirar' : 'Descansar'}</button>
              <button onClick={donOn} disabled={!s.donActive}>
                +1 DON!!
              </button>
              <button onClick={donOff} disabled={!selCard.don}>
                −1 DON!!
              </button>
            </>
          )}
          {selZone !== 'leader' && (
            <>
              {selZone !== 'chars' && <button onClick={() => move('chars')}>Personagem</button>}
              {selZone !== 'stage' && <button onClick={() => move('stage')}>Palco</button>}
              {selZone !== 'hand' && <button onClick={() => move('hand')}>Mão</button>}
              {selZone !== 'trash' && <button onClick={() => move('trash')}>{selZone === 'hand' ? 'Usar / descartar' : 'Lixo'}</button>}
              <button onClick={() => move('deckTop')}>Topo do deck</button>
              <button onClick={() => move('deckBottom')}>Fundo do deck</button>
              {selZone !== 'life' && <button onClick={() => move('life')}>Vida</button>}
            </>
          )}
          {(selZone === 'hand' || selZone === 'deck') && (
            <button
              onClick={() => {
                const card = byId.get(selCard.id)
                if (card) onReveal(card)
              }}
            >
              Revelar ao oponente
            </button>
          )}
          <button onClick={() => setSel(null)}>✕</button>
        </div>
      )}

      <div className="vhand">
        <span className="vz-label">Sua mão ({s.hand.length}) · só você vê</span>
        <div className="vz-cards">
          {s.hand.map((c) => (
            <VCardView key={c.uid} c={c} card={byId.get(c.id)} selected={sel === c.uid} onClick={() => pick(c)} />
          ))}
        </div>
      </div>
    </div>
  )
}

/** Tabuleiro virtual do oponente (só a parte pública). */
export function OppBoardView({ b, byId, onFocus }: { b: PublicBoard; byId: Map<string, Card>; onFocus: (c: Card) => void }) {
  const f = (c: VCard) => {
    const card = byId.get(c.id)
    if (card) onFocus(card)
  }
  const top = b.trash[b.trash.length - 1]
  const attached = [b.leader, b.stage, ...b.chars].reduce((a, c) => a + (c?.don ?? 0), 0)
  return (
    <div className="panel vplay opp">
      <div className="vplay-head">
        <h2>Tabuleiro virtual do oponente</h2>
        <span className="muted small">{b.deckName}</span>
      </div>
      <div className="vmat">
        <div className="vrow">
          <div className="vp-zone">
            <span className="vz-label">Mão</span>
            <CardBack n={b.handCount} label="cartas" />
          </div>
          <div className="vp-zone">
            <span className="vz-label">Deck</span>
            <CardBack n={b.deckCount} label="cartas" />
          </div>
          <div className="vp-zone">
            <span className="vz-label">Lixo ({b.trash.length})</span>
            {top ? <VCardView c={top} card={byId.get(top.id)} onClick={() => f(top)} /> : <div className="vempty" />}
          </div>
          <div className="vp-zone don">
            <span className="vz-label">DON!!</span>
            <div className="don-counts">
              <span>
                <b>{b.donActive}</b> ativos
              </span>
              <span>
                <b>{b.donRested}</b> descansados
              </span>
              <span>
                <b>{attached}</b> anexados
              </span>
              <span className="muted">{b.donDeck} no deck</span>
            </div>
          </div>
          <div className="vp-zone">
            <span className="vz-label">Vida</span>
            <CardBack n={b.lifeCount} label="vidas" />
          </div>
          <div className="vp-zone">
            <span className="vz-label">Palco</span>
            {b.stage ? <VCardView c={b.stage} card={byId.get(b.stage.id)} onClick={() => f(b.stage!)} /> : <div className="vempty" />}
          </div>
          <div className="vp-zone">
            <span className="vz-label">Líder</span>
            {b.leader && <VCardView c={b.leader} card={byId.get(b.leader.id)} onClick={() => f(b.leader!)} />}
          </div>
        </div>
        <div className="vrow">
          <div className="vp-zone chars">
            <span className="vz-label">Personagens ({b.chars.length})</span>
            <div className="vz-cards">
              {b.chars.map((c) => (
                <VCardView key={c.uid} c={c} card={byId.get(c.id)} onClick={() => f(c)} />
              ))}
            </div>
          </div>
        </div>
        {b.trash.length > 1 && (
          <details className="vtrash-list">
            <summary className="small">Ver lixo inteiro</summary>
            <div className="vz-cards">
              {[...b.trash].reverse().map((c) => (
                <VCardView key={c.uid} c={c} card={byId.get(c.id)} small onClick={() => f(c)} />
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  )
}
