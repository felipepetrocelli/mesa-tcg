import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { ONE_PIECE } from '../../games/current'
import { metaOf } from '../../data/metaLists'
import { CardImg } from '../../shared/CardImg'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { useWindow } from '../../shared/windows'
import { cardIssue, getFormat } from '../game/formats'
import { loadCatalog, loadDetail, loadPackNames, loadPackTexts, type Card } from './cards'
import { deckSize, type Deck } from './decks'
import { applySwaps, cardSets, copyName, markSeen, setLabel, suggestSwaps, type Swap } from './newCards'

const GameNewCards = lazy(() => import('./GameNewCards').then((m) => ({ default: m.GameNewCards })))

type Props = {
  /** Coleção para abrir ('' = a mais nova). */
  initialSet: string
  /** Só os decks do jogador (os prontos não mudam). */
  decks: Deck[]
  deckIdx: number
  onSave: (decks: Deck[]) => void
  onClose: () => void
}

const COLORS: [string, string][] = [
  ['Red', 'Vermelho'],
  ['Green', 'Verde'],
  ['Blue', 'Azul'],
  ['Purple', 'Roxo'],
  ['Black', 'Preto'],
  ['Yellow', 'Amarelo'],
]
const CATS: [string, string][] = [
  ['Leader', 'Líder'],
  ['Character', 'Personagem'],
  ['Event', 'Evento'],
  ['Stage', 'Estágio'],
]
const swapKey = (s: Swap) => `${s.out.id}>${s.in.id}`

/** Cartas de uma coleção nova e, no One Piece, as trocas que elas sugerem nos decks do jogador. */
export function NewCardsView(p: Props) {
  if (ONE_PIECE) return <OnePieceNewCards {...p} />
  return (
    <Suspense fallback={<div className="lazy-wait">Carregando…</div>}>
      <GameNewCards {...p} />
    </Suspense>
  )
}

function OnePieceNewCards({ initialSet, decks, deckIdx, onSave, onClose }: Props) {
  const [all, setAll] = useState<Card[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<'cards' | 'swaps'>('cards')
  const [code, setCode] = useState(initialSet)
  const [color, setColor] = useState('')
  const [cat, setCat] = useState('')
  const [pick, setPick] = useState(() => (decks[deckIdx] ? deckIdx : 0))
  /** Trocas do deck escolhido; null = ainda calculando. */
  const [swaps, setSwaps] = useState<Swap[] | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set())
  const [done, setDone] = useState<{ text: string; before: Deck[]; pick: number } | null>(null)

  useEffect(() => {
    loadCatalog()
      .then(setAll)
      .catch((e: Error) => setErr(`Não consegui baixar a lista de cartas (${e.message}).`))
    void loadPackNames().then(setNames)
  }, [])
  useWindow(onClose)

  const sets = useMemo(() => cardSets(all ?? []), [all])
  const byId = useMemo(() => new Map((all ?? []).map((c) => [c.id, c])), [all])
  const set = sets.find((s) => s.code === code) ?? sets[0]
  useEffect(() => {
    if (set) markSeen([set])
  }, [set])

  const deck = decks[pick] as Deck | undefined
  useEffect(() => {
    if (tab !== 'swaps' || !set || !deck) return
    let stop = false
    setSwaps(null)
    setErr(null)
    const mine = [deck.leader, ...Object.keys(deck.cards)].flatMap((id) => byId.get(id ?? '') ?? [])
    Promise.all([loadPackTexts(set.packId, set.cards), ...mine.map(loadDetail)])
      .then(() => {
        if (stop) return
        const format = getFormat()
        const meta = new Map(metaOf(deck.leader).map((m) => [m.id, m.n]))
        setSwaps(suggestSwaps({ deck, fresh: set.cards, byId, meta, issue: (id) => cardIssue(id, format) }))
        setOff(new Set())
      })
      .catch((e: Error) => !stop && setErr(`Não consegui baixar o texto das cartas (${e.message}).`))
    return () => {
      stop = true
    }
  }, [tab, set, deck, byId])

  const chosen = (swaps ?? []).filter((s) => !off.has(swapKey(s)))
  const count = chosen.reduce((t, s) => t + s.n, 0)
  const apply = (asNew: boolean) => {
    if (!deck || !chosen.length || !set) return
    const next: Deck = { ...deck, cards: applySwaps(deck.cards, chosen), updated: Date.now() }
    const cards = count === 1 ? '1 carta trocada' : `${count} cartas trocadas`
    if (asNew) {
      next.name = copyName(deck.name, setLabel(set.code), decks)
      // A cópia nasce particular, mesmo que o original seja público.
      delete next.public
      delete next.page
      delete next.versions
      onSave([next, ...decks])
      setDone({ text: `${cards}, no deck novo "${next.name}".`, before: decks, pick })
      setPick(0)
    } else {
      onSave(decks.map((d, i) => (i === pick ? next : d)))
      setDone({ text: `${cards} no deck "${deck.name}".`, before: decks, pick })
    }
  }
  const undo = () => {
    if (!done) return
    // Data nova: senão a versão trocada, mais recente, voltaria da nuvem.
    onSave(done.before.map((d, i) => (i === done.pick ? { ...d, updated: Date.now() } : d)))
    setPick(done.pick)
    setDone(null)
  }

  const found = (set?.cards ?? []).filter((c) => (!color || c.colors.includes(color)) && (!cat || c.category === cat))
  const inMine = (id: string) => decks.filter((d) => d.leader?.split('_')[0] === id || Object.keys(d.cards).some((k) => k.split('_')[0] === id)).length
  const leader = deck?.leader ? byId.get(deck.leader) : undefined
  const side = (label: string, c: Card, cls = '') => (
    <span className={`new-side ${cls}`} data-card-id={c.id}>
      <b>{label}</b>
      <CardImg key={c.id} id={c.id} alt={c.name} card={c} />
      <span className="db-cap" title={c.name}>
        {c.name}
      </span>
    </span>
  )

  return (
    <div className="db col new">
      <header className="db-head">
        <h2>
          <Icon name="spark" /> Cartas novas
        </h2>
        <Tabs value={tab} onChange={setTab} items={[{ id: 'cards', label: 'Cartas da coleção' }, { id: 'swaps', label: 'Trocas nos meus decks' }]} />
        <span className="spacer" />
        <button className="dialog-x" onClick={onClose} title="Fechar" aria-label="Fechar">
          <Icon name="close" />
        </button>
      </header>
      {err && <div className="error">{err}</div>}
      {done && (
        <div className="resume-bar small">
          <span>{done.text}</span>
          <button className="mini" onClick={undo}>
            Desfazer
          </button>
        </div>
      )}
      <div className="db-frow new-set">
        <select
          value={set?.code ?? ''}
          aria-label="Coleção"
          onChange={(e) => {
            setCode(e.target.value)
            setDone(null)
          }}
        >
          {sets.map((s) => (
            <option key={s.code} value={s.code}>
              {[setLabel(s.code), names[s.packId]].filter(Boolean).join(' · ')}
            </option>
          ))}
        </select>
        {tab === 'cards' && (
          <>
            {CATS.map(([c, label]) => (
              <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(cat === c ? '' : c)}>
                {label}
              </button>
            ))}
            {COLORS.map(([c, label]) => (
              <button key={c} className={`chip color ${color === c ? 'on' : ''}`} onClick={() => setColor(color === c ? '' : c)}>
                <i className={`dot c-${c.toLowerCase()}`} />
                {label}
              </button>
            ))}
          </>
        )}
      </div>

      {tab === 'cards' ? (
        <>
          <p className="muted small col-sum">{!all ? !err && 'Carregando cartas…' : `${found.length} cartas. Passe o mouse (no celular, segure) para ler. O número verde mostra em quantos decks seus a carta já está.`}</p>
          <div className="db-results col-grid">
            {found.map((c) => {
              const n = inMine(c.id)
              return (
                <div key={c.id} className="new-card" data-card-id={c.id}>
                  <CardImg id={c.id} alt={c.name} card={c} />
                  {n > 0 && <span className="new-n">{n === 1 ? '1 deck' : `${n} decks`}</span>}
                  <span className="db-cap" title={c.name}>
                    {c.id} · {c.name}
                  </span>
                </div>
              )
            })}
            {all && !found.length && <p className="muted db-more">Nenhuma carta com esses filtros.</p>}
          </div>
        </>
      ) : !deck ? (
        <p className="muted">Você ainda não montou nenhum deck. Monte em “Meus decks” e volte aqui para ver as trocas.</p>
      ) : (
        <div className="col-decks">
          <div className="new-deck">
            <label>
              Deck
              <select
                value={pick}
                onChange={(e) => {
                  setPick(Number(e.target.value))
                  setDone(null)
                }}
              >
                {decks.map((d, i) => (
                  <option key={i} value={i}>
                    {d.name} ({deckSize(d)} cartas)
                  </option>
                ))}
              </select>
            </label>
            {leader && <span className="muted small">Líder: {leader.name}</span>}
          </div>
          {!all || (!swaps && !err) ? (
            <p className="muted small">Comparando as cartas…</p>
          ) : !leader ? (
            <p className="muted">Este deck está sem Líder. Escolha um em “Meus decks” para ver as trocas.</p>
          ) : !swaps ? null : !swaps.length ? (
            <p className="muted">{`Nenhuma carta da ${setLabel(set.code)} melhora claramente este deck. Dê uma olhada em “Cartas da coleção” mesmo assim.`}</p>
          ) : (
            <>
              <p className="muted small">São ideias, comparando tipo, efeito, custo, poder e counter com o resto do deck. Desmarque o que não quiser trocar.</p>
              <div className="new-swaps">
                {swaps.map((s) => {
                  const k = swapKey(s)
                  const on = !off.has(k)
                  return (
                    <label key={k} className={`new-swap ${on ? 'on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        aria-label={`Trocar ${s.out.name} por ${s.in.name}`}
                        onChange={() => {
                          const next = new Set(off)
                          if (on) next.add(k)
                          else next.delete(k)
                          setOff(next)
                        }}
                      />
                      {side(`Sai ${s.n}x`, s.out)}
                      <span aria-hidden="true">→</span>
                      {side(`Entra ${s.n}x`, s.in, 'in')}
                      <ul className="new-why">
                        {s.why.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </label>
                  )
                })}
              </div>
              <div className="new-acts">
                <button className="primary" disabled={!chosen.length} onClick={() => apply(false)}>
                  Trocar neste deck
                </button>
                <button disabled={!chosen.length} onClick={() => apply(true)}>
                  Salvar como deck novo
                </button>
                <span className="muted small">{count === 1 ? '1 carta marcada' : `${count} cartas marcadas`}</span>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
