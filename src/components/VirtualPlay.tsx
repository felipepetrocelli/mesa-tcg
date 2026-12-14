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
  onReveal: (c: Card, quiet?: boolean) => void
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
    <button data-card-id={c.id} className={`vp-card ${c.rested ? 'rested' : ''} ${selected ? 'sel' : ''} ${small ? 'sm' : ''}`} onClick={onClick} title={card ? `${card.name} · ${c.id}` : c.id}>
      <CardImg id={c.id} alt={card?.name ?? c.id} card={card} className="vc-img" />
      {!!c.don && <span className="vc-don">+{c.don} DON</span>}
    </button>
  )
}

/** Pilha de vida (cartas viradas, sobrepostas). */
export function LifeStack({ n }: { n: number }) {
  return (
    <div className="life-stack" style={{ height: `calc(var(--cw) * 0.72 + ${Math.max(0, n - 1)} * var(--cw) * 0.16)` }}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="life-card" style={{ top: `calc(${i} * var(--cw) * 0.16)` }} />
      ))}
    </div>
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
  /** Cartas do deck que estou olhando (busca no topo). null = deck inteiro. */
  const [looked, setLooked] = useState<string[] | null>(null)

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
    if (from === 'deck' && zone === 'hand') {
      // Carta buscada no deck vai para a mão revelada ao oponente.
      text = `adicionou ${n} do deck à mão (revelada).`
      act(moveTo(s, selCard.uid, zone), { text, public: true })
      const card = byId.get(selCard.id)
      if (card) onReveal(card, true)
      setSel(null)
      return
    }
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

  const viewing = view === 'trash' ? [...s.trash].reverse() : view === 'deck' ? (looked ? s.deck.filter((c) => looked.includes(c.uid)) : s.deck) : []
  const lookTop = (n: number) => {
    const k = Math.min(n, s.deck.length)
    setLooked(s.deck.slice(0, k).map((c) => c.uid))
    setView('deck')
    act(s, { text: `olhou ${k} carta${k > 1 ? 's' : ''} do topo do deck.`, public: true })
  }
  const restToBottom = () => {
    const rest = viewing.map((c) => c.uid)
    if (!rest.length) return
    const keep = s.deck.filter((c) => !rest.includes(c.uid))
    act({ ...s, deck: [...keep, ...viewing] }, { text: `colocou ${rest.length} carta${rest.length > 1 ? 's' : ''} no fundo do deck.`, public: true })
    setView(null)
    setSel(null)
  }

  return (
    <div className="panel vplay">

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

      <div className="mat mine">
        <div className="area a-life">
          <span className="a-label">Vida · {s.life.length}</span>
          <LifeStack n={s.life.length} />
          <div className="a-btns">
            <button className="mini" disabled={!s.life.length} title="Tomar dano: a carta de cima da vida vai para a mão" onClick={() => act(takeLife(s), { text: `tomou 1 de dano (vida ${s.life.length} → ${s.life.length - 1}).`, public: true })}>
              Dano
            </button>
            <button className="mini" disabled={!s.life.length} title="Carta de cima da vida vai para o lixo" onClick={() => act(moveTo(s, s.life[s.life.length - 1].uid, 'trash'), { text: 'mandou 1 vida para o lixo.', public: true })}>
              → lixo
            </button>
            <button className="mini" disabled={!s.deck.length} title="Topo do deck vai para a vida" onClick={() => act(moveTo(s, s.deck[0].uid, 'life'), { text: 'adicionou o topo do deck à vida.', public: true })}>
              + vida
            </button>
          </div>
        </div>
        <div className="area a-chars">
          <span className="a-label">Personagens · {s.chars.length}/5</span>
          <div className="a-cards">
            {s.chars.map((c) => (
              <VCardView key={c.uid} c={c} card={byId.get(c.id)} selected={sel === c.uid} onClick={() => pick(c)} />
            ))}
          </div>
        </div>
        <div className="area a-leader">
          <span className="a-label">Líder</span>
          {s.leader && <VCardView c={s.leader} card={leaderCard} selected={sel === s.leader.uid} onClick={() => pick(s.leader!)} />}
        </div>
        <div className="area a-stage">
          <span className="a-label">Palco</span>
          {s.stage ? <VCardView c={s.stage} card={byId.get(s.stage.id)} selected={sel === s.stage.uid} onClick={() => pick(s.stage!)} /> : <div className="vempty" />}
        </div>
        <div className="area a-deck">
          <span className="a-label">Deck</span>
          <CardBack n={s.deck.length} label="cartas" />
          <div className="a-btns">
            <button className="mini" disabled={!s.deck.length} onClick={() => act(draw(s), { text: 'comprou 1 carta.', public: true })}>
              Comprar
            </button>
            <button
              className={`mini ${view === 'deck' ? 'on' : ''}`}
              onClick={() => {
                if (view === 'deck') return setView(null)
                setLooked([])
                setView('deck')
              }}
            >
              Buscar
            </button>
            <button className="mini" onClick={() => act({ ...s, deck: shuffle(s.deck) }, { text: 'embaralhou o deck.', public: true })}>
              Embaralhar
            </button>
          </div>
        </div>
        <div className="area a-dondeck">
          <span className="a-label">DON!! deck</span>
          <div className="don-back">{s.donDeck}</div>
          <button className="mini" disabled={!s.donDeck} onClick={() => act({ ...s, donDeck: s.donDeck - 1, donActive: s.donActive + 1 }, { text: 'pegou +1 DON!! do deck de DON!!.', public: true })}>
            +1
          </button>
        </div>
        <div className="area a-cost">
          <span className="a-label">
            Área de custo · {s.donActive} ativos · {s.donRested} descansados{attachedTotal ? ` · ${attachedTotal} anexados` : ''}
          </span>
          <div className="don-back" title="Deck de DON!!">{s.donDeck}</div>
          <button className="mini" disabled={!s.donDeck} title="Pegar 1 DON!! do deck de DON!!" onClick={() => act({ ...s, donDeck: s.donDeck - 1, donActive: s.donActive + 1 }, { text: 'pegou +1 DON!! do deck de DON!!.', public: true })}>
            +1
          </button>
          <div className="don-row">
            {Array.from({ length: s.donActive }, (_, i) => (
              <button
                key={'a' + i}
                className="don-chip"
                title="Clique para pagar (descansar) 1 DON!!"
                onClick={() => act({ ...s, donActive: s.donActive - 1, donRested: s.donRested + 1 }, { text: `pagou 1 DON!! (${s.donActive - 1} ativos).`, public: true })}
              >
                DON!!
              </button>
            ))}
            {Array.from({ length: s.donRested }, (_, i) => (
              <span key={'r' + i} className="don-chip rested">
                DON!!
              </span>
            ))}
            {!s.donActive && !s.donRested && <span className="muted small">sem DON!!</span>}
          </div>
          <div className="a-btns">
            <button
              className="mini"
              disabled={!s.donActive && !s.donRested}
              onClick={() =>
                act(s.donRested ? { ...s, donRested: s.donRested - 1, donDeck: s.donDeck + 1 } : { ...s, donActive: s.donActive - 1, donDeck: s.donDeck + 1 }, {
                  text: 'devolveu 1 DON!! ao deck de DON!!.',
                  public: true,
                })
              }
            >
              Devolver 1
            </button>
          </div>
        </div>
        <div className="area a-trash">
          <span className="a-label">Lixo · {s.trash.length}</span>
          {s.trash.length ? (
            <VCardView c={s.trash[s.trash.length - 1]} card={byId.get(s.trash[s.trash.length - 1].id)} onClick={() => setView(view === 'trash' ? null : 'trash')} />
          ) : (
            <div className="vempty" />
          )}
        </div>
      </div>

      {view && (
        <div className="vviewer">
          <div className="row">
            <strong>
              {view === 'trash'
                ? `Lixo (${s.trash.length})`
                : looked
                  ? `Olhando ${viewing.length} do topo (deck: ${s.deck.length})`
                  : `Deck inteiro (${s.deck.length})`}
            </strong>
            {view === 'deck' && (
              <>
                <span className="muted small">Olhar do topo:</span>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <button key={n} className="small-btn peek-n" disabled={n > s.deck.length} onClick={() => lookTop(n)}>
                    {n}
                  </button>
                ))}
                <button
                  className="small-btn"
                  onClick={() => {
                    setLooked(null)
                    act(s, { text: 'procurou no deck inteiro.', public: true })
                  }}
                >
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
            {view === 'deck' && looked && viewing.length > 0 && (
              <button className="small-btn" onClick={restToBottom}>
                Restantes → fundo do deck
              </button>
            )}
            {view === 'deck' && (
              <button className="small-btn" onClick={() => setView(null)}>
                Fechar sem embaralhar
              </button>
            )}
          </div>
          {view === 'deck' && looked?.length === 0 && <p className="muted small">Escolha quantas cartas do topo quer olhar (1 a 10) ou o deck inteiro.</p>}
          {view === 'deck' && viewing.length > 0 && <p className="muted small">Clique numa carta e escolha "Mão": ela vai para a sua mão e aparece para o oponente.</p>}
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
        <span className="hand-label">
          Mão · {s.hand.length}
          <small>só você vê</small>
        </span>
        <div className="vz-cards">
          {s.hand.map((c) => (
            <VCardView key={c.uid} c={c} card={byId.get(c.id)} selected={sel === c.uid} onClick={() => pick(c)} />
          ))}
        </div>
        <div className="hand-tools">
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
      </div>
    </div>
  )
}

/** Tabuleiro virtual do oponente (só a parte pública). */
export function OppBoardView({ b, byId, onFocus }: { b: PublicBoard; byId: Map<string, Card>; onFocus: (c: Card) => void }) {
  const [showTrash, setShowTrash] = useState(false)
  const f = (c: VCard) => {
    const card = byId.get(c.id)
    if (card) onFocus(card)
  }
  const top = b.trash[b.trash.length - 1]
  const attached = [b.leader, b.stage, ...b.chars].reduce((a, c) => a + (c?.don ?? 0), 0)
  return (
    <div className="panel vplay opp">
      <div className="opp-hand">
        <span className="muted small">{b.deckName}</span>
        <span className="a-label">Mão · {b.handCount}</span>
        <div className="hand-backs">
          {Array.from({ length: Math.min(b.handCount, 12) }, (_, i) => (
            <span key={i} className="mini-back" />
          ))}
        </div>
      </div>
      <div className="mat theirs">
        <div className="area a-life">
          <span className="a-label">Vida · {b.lifeCount}</span>
          <LifeStack n={b.lifeCount} />
        </div>
        <div className="area a-chars">
          <span className="a-label">Personagens · {b.chars.length}/5</span>
          <div className="a-cards">
            {b.chars.map((c) => (
              <VCardView key={c.uid} c={c} card={byId.get(c.id)} onClick={() => f(c)} />
            ))}
          </div>
        </div>
        <div className="area a-leader">
          <span className="a-label">Líder</span>
          {b.leader && <VCardView c={b.leader} card={byId.get(b.leader.id)} onClick={() => f(b.leader!)} />}
        </div>
        <div className="area a-stage">
          <span className="a-label">Palco</span>
          {b.stage ? <VCardView c={b.stage} card={byId.get(b.stage.id)} onClick={() => f(b.stage!)} /> : <div className="vempty" />}
        </div>
        <div className="area a-deck">
          <span className="a-label">Deck</span>
          <CardBack n={b.deckCount} label="cartas" />
        </div>
        <div className="area a-dondeck">
          <span className="a-label">DON!! deck</span>
          <div className="don-back">{b.donDeck}</div>
        </div>
        <div className="area a-cost">
          <span className="a-label">
            Área de custo · {b.donActive} ativos · {b.donRested} descansados{attached ? ` · ${attached} anexados` : ''}
          </span>
          <div className="don-back" title="Deck de DON!!">{b.donDeck}</div>
          <div className="don-row">
            {Array.from({ length: b.donActive }, (_, i) => (
              <span key={'a' + i} className="don-chip">
                DON!!
              </span>
            ))}
            {Array.from({ length: b.donRested }, (_, i) => (
              <span key={'r' + i} className="don-chip rested">
                DON!!
              </span>
            ))}
          </div>
        </div>
        <div className="area a-trash">
          <span className="a-label">Lixo · {b.trash.length}</span>
          {top ? <VCardView c={top} card={byId.get(top.id)} onClick={() => setShowTrash((v) => !v)} /> : <div className="vempty" />}
        </div>
      </div>
      {showTrash && b.trash.length > 0 && (
        <div className="vviewer">
          <div className="row">
            <strong>Lixo do oponente ({b.trash.length})</strong>
            <span className="spacer" />
            <button className="small-btn" onClick={() => setShowTrash(false)}>
              Fechar
            </button>
          </div>
          <div className="vz-cards">
            {[...b.trash].reverse().map((c) => (
              <VCardView key={c.uid} c={c} card={byId.get(c.id)} small onClick={() => f(c)} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
