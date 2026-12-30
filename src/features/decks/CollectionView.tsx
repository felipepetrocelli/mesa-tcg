import { useEffect, useMemo, useState } from 'react'
import type { Session } from '../account/account'
import { loadCatalog, searchCards, type Card } from './cards'
import { baseOf, deckNeeds, deckProgress, MAX_OWNED } from './collection'
import { deckSize, importDeck, type Deck } from './decks'
import { useCollection } from './useCollection'
import { CardImg } from '../../shared/CardImg'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { useWindow } from '../../shared/windows'
import { MissingCards } from './MissingCards'
import { CameraAdd } from './CameraAdd'
import { ExportList } from './ExportList'
import { TradesPanel } from './TradesPanel'

type Props = {
  /** Decks do jogador e decks prontos. */
  decks: Deck[]
  session: Session | null
  /** Aba que abre primeiro. */
  start?: CollectionTab
  onClose: () => void
}
export type CollectionTab = 'cards' | 'decks' | 'trades'

const COLORS: [string, string][] = [
  ['Red', 'Vermelho'],
  ['Green', 'Verde'],
  ['Blue', 'Azul'],
  ['Purple', 'Roxo'],
  ['Black', 'Preto'],
  ['Yellow', 'Amarelo'],
]
const PAGE = 80
const setOf = (id: string) => id.split('-')[0]
const setRank = (x: string) => ['OP', 'EB', 'PRB', 'ST'].findIndex((p) => x.startsWith(p)) >>> 0

/** Coleção: marcar as cartas que você tem e ver o que falta para cada deck. */
export function CollectionView({ decks, session, start = 'cards', onClose }: Props) {
  const { owned, sync, change } = useCollection(session)
  const [all, setAll] = useState<Card[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [tab, setTab] = useState<CollectionTab>(start)
  const [q, setQ] = useState('')
  const [set, setSet] = useState('')
  const [color, setColor] = useState('')
  const [only, setOnly] = useState<'all' | 'have' | 'miss'>('all')
  const [shown, setShown] = useState(PAGE)
  const [openDeck, setOpenDeck] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [camOpen, setCamOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [list, setList] = useState('')
  const [listMsg, setListMsg] = useState<string | null>(null)

  useEffect(() => {
    loadCatalog()
      .then(setAll)
      .catch((e: Error) => setErr(`Não consegui baixar a lista de cartas (${e.message}).`))
  }, [])
  useWindow(onClose)

  const base = useMemo(() => (all ?? []).filter((c) => c.id === c.baseId), [all])
  const byId = useMemo(() => new Map((all ?? []).map((c) => [c.id, c])), [all])
  const sets = useMemo(
    () => [...new Set(base.map((c) => setOf(c.id)))].sort((a, b) => setRank(a) - setRank(b) || b.localeCompare(a, undefined, { numeric: true })),
    [base],
  )
  // A lista não muda enquanto a pessoa marca: a carta não some da tela no meio do toque.
  const found = useMemo(() => {
    const pool = q.trim() ? searchCards(base, q, 1000) : [...base].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    return pool.filter((c) => (!set || setOf(c.id) === set) && (!color || c.colors.includes(color)) && (only === 'all' || (only === 'have') === !!owned[c.id]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, q, set, color, only])
  /** Mudou o filtro: volta para o começo da lista. */
  const filter = (apply: () => void) => {
    apply()
    setShown(PAGE)
  }

  const copies = Object.values(owned).reduce((a, b) => a + b, 0)
  const inSet = set ? base.filter((c) => setOf(c.id) === set) : base
  const haveInSet = inSet.filter((c) => owned[c.id]).length

  const rows = useMemo(
    () =>
      decks
        .map((deck, i) => ({ key: `${i}`, deck, p: deckProgress(deck, owned) }))
        .filter((r) => r.p.total > 0),
    [decks, owned],
  )
  const mine = rows.filter((r) => !r.deck.preset)
  // Decks prontos: primeiro os que estão mais perto de ficar completos.
  const ready = rows.filter((r) => r.deck.preset).sort((a, b) => b.p.have / b.p.total - a.p.have / a.p.total)

  const addList = () => {
    const { deck, unknown } = importDeck(list, byId)
    const needs = deckNeeds(deck)
    const n = Object.values(needs).reduce((a, b) => a + b, 0)
    if (!n) return setListMsg('Não achei cartas. Use uma carta por linha, como "4xOP01-016".')
    change(Object.fromEntries(Object.entries(needs).map(([id, k]) => [id, (owned[id] ?? 0) + k])))
    setList('')
    setListMsg(`${n === 1 ? '1 carta somada' : `${n} cartas somadas`} à sua coleção.${unknown.length ? ` Não reconheci: ${unknown.join(', ')}.` : ''}`)
  }

  const deckRow = ({ key, deck, p }: (typeof rows)[number]) => (
    <div key={key} className="col-deck">
      <button className="col-dhead" aria-expanded={openDeck === key} onClick={() => setOpenDeck(openDeck === key ? null : key)}>
        {deck.leader && <CardImg id={baseOf(deck.leader)} alt="" card={byId.get(deck.leader)} />}
        <span className="col-dname">
          <strong>{deck.name}</strong>
          <span className="col-bar">
            <i style={{ width: `${(p.have / p.total) * 100}%` }} />
          </span>
          <small className="muted">
            {p.missing.length ? `Você tem ${p.have} de ${p.total} · ${p.total - p.have === 1 ? 'falta 1' : `faltam ${p.total - p.have}`}` : 'Você tem todas as cartas'}
            {deckSize(deck) < 50 && ' · deck ainda incompleto'}
          </small>
        </span>
        <Icon name={openDeck === key ? 'up' : 'down'} size={16} />
      </button>
      {openDeck === key && <MissingCards deck={deck} owned={owned} byId={byId} onChange={change} />}
    </div>
  )

  return (
    <div className="db col">
      <header className="db-head">
        <h2>
          <Icon name="library" /> Minha coleção
        </h2>
        <Tabs value={tab} onChange={setTab} items={[{ id: 'cards', label: 'Minhas cartas' }, { id: 'decks', label: 'O que falta nos decks' }, { id: 'trades', label: 'Trocas' }]} />
        <span className="spacer" />
        <span className="muted small col-sync">
          {sync === 'saving' ? 'salvando…' : sync === 'saved' ? 'salva na sua conta' : sync === 'error' ? 'não salvou na conta; guardada neste navegador' : 'guardada só neste navegador'}
        </span>
        <button className="dialog-x" onClick={onClose} title="Fechar" aria-label="Fechar">
          <Icon name="close" />
        </button>
      </header>
      {err && <div className="error">{err}</div>}

      {tab === 'cards' ? (
        <>
          <div className="db-frow">
            <input className="db-q col-q" value={q} placeholder="Buscar por nome, código (OP01-016) ou tipo…" onChange={(e) => filter(() => setQ(e.target.value))} />
            <select value={set} aria-label="Coleção" onChange={(e) => filter(() => setSet(e.target.value))}>
              <option value="">Todas as coleções</option>
              {sets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {(
              [
                ['all', 'Todas'],
                ['have', 'Tenho'],
                ['miss', 'Não tenho'],
              ] as const
            ).map(([v, label]) => (
              <button key={v} className={`chip ${only === v ? 'on' : ''}`} onClick={() => filter(() => setOnly(v))}>
                {label}
              </button>
            ))}
            {COLORS.map(([c, label]) => (
              <button key={c} className={`chip color ${color === c ? 'on' : ''}`} onClick={() => filter(() => setColor(color === c ? '' : c))}>
                <i className={`dot c-${c.toLowerCase()}`} />
                {label}
              </button>
            ))}
            <button className={`chip ${listOpen ? 'on' : ''}`} onClick={() => setListOpen(!listOpen)}>
              Somar uma lista
            </button>
            <button className="chip col-cam" disabled={!all} onClick={() => setCamOpen(true)}>
              <Icon name="camera" size={15} /> Somar pela câmera
            </button>
            <button className="chip col-export" disabled={!all || !copies} onClick={() => setExportOpen(true)}>
              <Icon name="download" size={15} /> Exportar
            </button>
          </div>
          {listOpen && (
            <div className="col-list">
              <textarea rows={4} value={list} placeholder={'Uma carta por linha:\n4xOP01-016\n2xST01-012'} onChange={(e) => setList(e.target.value)} />
              <button className="primary" disabled={!all || !list.trim()} onClick={addList}>
                Somar à coleção
              </button>
              {listMsg && <span className="muted small">{listMsg}</span>}
            </div>
          )}
          <p className="muted small col-sum">
            {all ? (
              <>
                {set || 'No total'}: você tem <b>{haveInSet}</b> de {inSet.length} cartas diferentes
                {!set && ` (${copies} contando as repetidas)`}. Toque na carta para somar 1. Artes alternativas contam como a mesma carta.
              </>
            ) : (
              !err && 'Carregando cartas…'
            )}
          </p>
          <div className="db-results col-grid">
            {found.slice(0, shown).map((c) => {
              const n = owned[c.id] ?? 0
              return (
                <div key={c.id} className={`col-card ${n ? 'in' : ''}`} data-card-id={c.id}>
                  <button className="col-img" aria-label={`Somar 1 ${c.name} (${c.id})`} disabled={n >= MAX_OWNED} onClick={() => change({ [c.id]: n + 1 })}>
                    <CardImg id={c.id} alt={c.name} card={c} />
                  </button>
                  <span className="db-cap" title={c.name}>
                    {c.id} · {c.name}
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
            {all && !found.length && <p className="muted db-more">Nenhuma carta com esses filtros.</p>}
          </div>
        </>
      ) : tab === 'trades' ? (
        <TradesPanel session={session} byId={byId} sync={sync} copies={copies} />
      ) : (
        <div className="col-decks">
          <p className="muted small">Cada deck é comparado sozinho com a coleção: a mesma carta pode contar para mais de um deck. Toque num deck para ver o que falta.</p>
          <h3>Meus decks</h3>
          {mine.length ? mine.map(deckRow) : <p className="muted small">Você ainda não montou nenhum deck. Monte em “Meus decks”.</p>}
          <h3>Decks prontos, do mais perto de completar ao mais longe</h3>
          {ready.map(deckRow)}
        </div>
      )}
      {exportOpen && <ExportList owned={owned} byId={byId} onClose={() => setExportOpen(false)} />}
      {camOpen && <CameraAdd owned={owned} byId={byId} onChange={change} onClose={() => setCamOpen(false)} />}
    </div>
  )
}
