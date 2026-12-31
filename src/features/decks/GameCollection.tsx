import { useDeferredValue, useMemo, useState } from 'react'
import { GAME } from '../../games/current'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { usePhone } from '../../shared/usePhone'
import { useWindow } from '../../shared/windows'
import type { Session } from '../account/account'
import { CameraAdd } from './CameraAdd'
import type { Card } from './cards'
import { deckProgress, MAX_OWNED } from './collection'
import { DeckNeedRow } from './DeckNeedRow'
import { allCards, decksOf } from './deckParts'
import type { Deck } from './decks'
import { ExportList } from './ExportList'
import { countFilters, matches, NO_FILTER, type CardFilter } from './gameFilter'
import { GameFilters } from './GameFilters'
import { useCollection } from './useCollection'
import { codeHint, inSet, useGameCards } from './useGameCards'
import './game-deck.css'

type Props = { decks: Deck[]; session: Session | null; onClose: () => void }
const PAGE = 80
const NONE = new Map<string, Card>()

/** Coleção nos jogos do registro (src/games): cada impressão é marcada separada, com o progresso por coleção. */
export function GameCollection({ decks, session, onClose }: Props) {
  const { owned, sync, change } = useCollection(session)
  const { g, err } = useGameCards()
  const phone = usePhone()
  const [tab, setTab] = useState<'cards' | 'decks'>('cards')
  const [q, setQ] = useState('')
  const [f, setF] = useState<CardFilter>(NO_FILTER)
  const [only, setOnly] = useState<'all' | 'have' | 'miss'>('all')
  const [shown, setShown] = useState(PAGE)
  const [openDeck, setOpenDeck] = useState<string | null>(null)
  const [win, setWin] = useState<'list' | 'cam' | 'export' | 'filters' | null>(null)
  const [list, setList] = useState('')
  const [listMsg, setListMsg] = useState<string | null>(null)
  useWindow(onClose)

  const byId = g?.byId ?? NONE
  const filters = useMemo(() => (g ? g.data.filters(g.all) : []), [g])
  const search = useDeferredValue(q)
  // A lista não muda enquanto a pessoa marca: a carta não some da tela no meio do toque.
  const found = useMemo(() => {
    if (!g) return []
    const pool = search.trim() ? g.data.search(g.all, search, 4000) : g.all
    return pool.filter((c) => (only === 'all' || (only === 'have') === !!owned[c.id]) && matches(c, f, g.data, filters))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, search, f, filters, only])
  /** Mudou o filtro: volta para o começo da lista. */
  const filter = (apply: () => void) => {
    apply()
    setShown(PAGE)
  }

  const copies = Object.values(owned).reduce((a, b) => a + b, 0)
  const kinds = Object.keys(owned).length
  const setCards = useMemo(() => (g && f.set ? g.all.filter((c) => inSet(g.data, c, f.set)) : []), [g, f.set])
  const haveInSet = setCards.filter((c) => owned[c.id]).length
  const setName = g?.sets.find((s) => s.code === f.set)?.name
  const active = countFilters({ ...f, set: '' })

  const rows = useMemo(
    () =>
      decksOf(decks, GAME)
        .map((deck, i) => ({ key: `${i}`, deck, p: deckProgress(deck, owned, byId) }))
        .filter((r) => !r.deck.preset && r.p.total > 0),
    [decks, owned, byId],
  )

  const addList = () => {
    if (!g) return
    const { deck, unknown, guessed } = g.data.parse(list, byId)
    const cards = allCards(deck)
    const n = Object.values(cards).reduce((a, b) => a + b, 0)
    if (!n) return setListMsg(`Não achei cartas. Use uma carta por linha, como "${g.data.importHint}".`)
    change(Object.fromEntries(Object.entries(cards).map(([id, k]) => [id, (owned[id] ?? 0) + k])))
    setList('')
    setListMsg(
      `${n === 1 ? '1 carta somada' : `${n} cartas somadas`} à sua coleção.${unknown.length ? ` Não reconheci: ${unknown.join(', ')}.` : ''}${guessed.length ? ` Pelo nome, escolhi: ${guessed.join('; ')} (confira).` : ''}`,
    )
  }
  const filterBox = g && <GameFilters data={g.data} filters={filters} sets={g.sets} f={f} set={(p) => filter(() => setF((x) => ({ ...x, ...p })))} />

  const acts = (
    <>
      <button className="chip" disabled={!g} onClick={() => setWin('list')}>
        <Icon name="plus" size={15} /> Somar uma lista
      </button>
      <button className="chip col-cam" disabled={!g} onClick={() => setWin('cam')}>
        <Icon name="camera" size={15} /> Somar pela câmera
      </button>
      <button className="chip col-export" disabled={!g || !copies} onClick={() => setWin('export')}>
        <Icon name="download" size={15} /> Exportar
      </button>
    </>
  )

  return (
    <div className="db col">
      <header className="db-head">
        <h2>
          <Icon name="library" /> Minha coleção
        </h2>
        <Tabs value={tab} onChange={setTab} items={[{ id: 'cards', label: 'Minhas cartas' }, { id: 'decks', label: 'O que falta nos decks' }]} />
        <span className="spacer" />
        <span className="muted small col-sync">
          {sync === 'saving' ? 'salvando…' : sync === 'saved' ? 'salva na sua conta' : sync === 'error' ? 'não salvou na conta; guardada neste navegador' : 'guardada só neste navegador'}
        </span>
        {!phone && tab === 'cards' && <span className="col-acts">{acts}</span>}
        <button className="dialog-x" onClick={onClose} title="Fechar" aria-label="Fechar">
          <Icon name="close" />
        </button>
      </header>
      {err && <div className="error">{err}</div>}

      {tab === 'cards' ? (
        <>
          <div className="db-frow">
            <input className="db-q col-q" type="search" value={q} aria-label="Buscar cartas" placeholder={`Buscar por nome ou código (${codeHint(g?.data)})`} onChange={(e) => filter(() => setQ(e.target.value))} />
            {phone && g && (
              <select value={f.set} aria-label="Coleção" onChange={(e) => filter(() => setF({ ...f, set: e.target.value }))}>
                <option value="">Todas as coleções</option>
                {g.sets.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            {(
              [
                ['all', 'Todas'],
                ['have', 'Tenho'],
                ['miss', 'Não tenho'],
              ] as const
            ).map(([v, label]) => (
              <button key={v} className={`chip ${only === v ? 'on' : ''}`} aria-pressed={only === v} onClick={() => filter(() => setOnly(v))}>
                {label}
              </button>
            ))}
            {phone && (
              <button className={`chip ${active ? 'on' : ''}`} onClick={() => setWin('filters')}>
                <Icon name="filter" size={15} /> Filtros{active ? ` (${active})` : ''}
              </button>
            )}
            {phone && acts}
          </div>
          {!phone && filterBox}
          {!g ? (
            <p className="muted small col-sum">{!err && 'Carregando cartas…'}</p>
          ) : f.set ? (
            <div className="gd-progress">
              <p className="muted small col-sum">
                {setName}: você tem <b>{haveInSet}</b> de {setCards.length}
              </p>
              <span className="col-bar">
                <i style={{ width: `${(haveInSet / Math.max(1, setCards.length)) * 100}%` }} />
              </span>
            </div>
          ) : (
            <p className="muted small col-sum">{`Você tem ${kinds} cartas diferentes (${copies} contando as repetidas). Escolha uma coleção para ver o quanto falta. Toque na carta para somar 1.`}</p>
          )}
          <div className="db-results col-grid">
            {found.slice(0, shown).map((c) => {
              const n = owned[c.id] ?? 0
              const tag = g!.data.tag(c)
              return (
                <div key={c.id} className={`col-card ${n ? 'in' : ''}`} data-card-id={c.id}>
                  <button className="col-img" aria-label={`Somar 1 ${c.name} (${tag})`} disabled={n >= MAX_OWNED} onClick={() => change({ [c.id]: n + 1 })}>
                    <CardImg id={c.id} alt={c.name} card={c} />
                  </button>
                  <span className="db-cap" title={c.name}>
                    {tag} · {c.name}
                  </span>
                  <span className="col-ctl">
                    <button aria-label={`Tirar 1 ${c.name}`} disabled={!n} onClick={() => change({ [c.id]: n - 1 })}>
                      −
                    </button>
                    <b>{n}</b>
                    <button aria-label={`Pôr mais 1 ${c.name}`} disabled={n >= MAX_OWNED} onClick={() => change({ [c.id]: n + 1 })}>
                      +
                    </button>
                  </span>
                </div>
              )
            })}
            {found.length > shown && (
              <button className="db-more" onClick={() => setShown(shown + PAGE)}>
                Mostrar mais ({found.length - shown})
              </button>
            )}
            {g && !found.length && <p className="muted db-more">Nenhuma carta com esses filtros.</p>}
          </div>
        </>
      ) : (
        <div className="col-decks">
          <p className="muted small">Cada deck é comparado sozinho com a coleção: a mesma carta pode contar para mais de um deck. Toque num deck para ver o que falta.</p>
          <h3>Meus decks</h3>
          {rows.length ? (
            rows.map(({ key, deck, p }) => <DeckNeedRow key={key} deck={deck} p={p} open={openDeck === key} onToggle={() => setOpenDeck(openDeck === key ? null : key)} owned={owned} byId={byId} onChange={change} />)
          ) : (
            <p className="muted small">Você ainda não montou nenhum deck. Monte em “Meus decks”.</p>
          )}
        </div>
      )}
      {win === 'filters' && (
        <Dialog className="db-pop" title="Filtros" icon="filter" onClose={() => setWin(null)}>
          {filterBox}
          <button className="primary" onClick={() => setWin(null)}>
            {`Ver ${found.length} cartas`}
          </button>
        </Dialog>
      )}
      {win === 'list' && (
        <Dialog className="db-pop" title="Somar uma lista" icon="plus" onClose={() => setWin(null)}>
          <textarea rows={6} value={list} aria-label="Lista de cartas" placeholder={`Uma carta por linha:\n${g?.data.importHint ?? ''}`} onChange={(e) => setList(e.target.value)} />
          <button className="primary" disabled={!g || !list.trim()} onClick={addList}>
            Somar à coleção
          </button>
          {listMsg && (
            <p className="muted small" role="status">
              {listMsg}
            </p>
          )}
        </Dialog>
      )}
      {win === 'export' && <ExportList owned={owned} byId={byId} onClose={() => setWin(null)} />}
      {win === 'cam' && <CameraAdd owned={owned} byId={byId} onChange={change} onClose={() => setWin(null)} />}
    </div>
  )
}
