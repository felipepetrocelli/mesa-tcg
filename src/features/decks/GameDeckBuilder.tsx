import { useDeferredValue, useMemo, useState } from 'react'
import { G } from '../../games'
import { gameKey } from '../../games/current'
import type { DeckList } from '../../games/types'
import { tr } from '../../i18n'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon, type IconName } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { usePhone, useTouch } from '../../shared/usePhone'
import { useWindow } from '../../shared/windows'
import type { Card } from './cards'
import { deckProgress } from './collection'
import { DeckFriends } from './DeckFriends'
import { allCards, partCards, partSize, withPart } from './deckParts'
import type { Deck } from './decks'
import { DeckVersions } from './DeckVersions'
import { GameDeckList } from './GameDeckList'
import { countFilters, matches, NO_FILTER, onePrint, shortIssue, type CardFilter } from './gameFilter'
import { GameFilters } from './GameFilters'
import { GameImport } from './GameImport'
import { HandTest } from './HandTest'
import { MissingCards } from './MissingCards'
import type { BuilderProps } from './OnePieceDeckBuilder'
import { useCollection } from './useCollection'
import { codeHint, useGameCards, type GameCards } from './useGameCards'
import './game-deck.css'

type Panel = 'io' | 'account' | 'friends' | 'missing' | 'hand' | 'versions' | 'more' | 'filters' | 'lead'
const PANELS: Record<Panel, [string, IconName]> = {
  io: ['Importar ou exportar', 'swap'],
  account: ['Conta', 'user'],
  friends: ['Decks dos amigos', 'friends'],
  missing: ['O que falta neste deck', 'library'],
  hand: ['Testar mão inicial', 'hand'],
  versions: ['Versões do deck', 'history'],
  more: ['Opções do deck', 'more'],
  filters: ['Filtros', 'filter'],
  lead: [G.lead.label, 'star'],
}
const FORMAT = gameKey('mesa.format')
const MAIN = G.parts[0]
/** Parte que aceita qualquer carta (reserva): só entra nela o que o jogador escolher com a aba dela aberta. */
const SIDE = 'side'
const STEP = 80

const empty = (): Deck => ({ name: tr('Novo deck'), game: G.id, leader: null, cards: {}, updated: Date.now() })
/** Carta que o próprio jogo escolheria para representar o deck: a mesma da importação de uma lista. */
const autoLead = (d: DeckList, g: GameCards | null) => (g && G.lead.inside ? g.data.parse(g.data.toText(d, g.byId), g.byId).deck.leader : null)
const readFormat = () => {
  try {
    return localStorage.getItem(FORMAT) ?? ''
  } catch {
    return ''
  }
}

/** Montar deck nos jogos do registro (src/games): busca com filtros à esquerda, deck à direita. O One Piece tem o dele. */
export function GameDeckBuilder({ decks, start: first = decks.length ? 0 : null, onSave, onClose, account, session }: Omit<BuilderProps, 'presets'>) {
  const { g, err } = useGameCards()
  const [editIdx, setEditIdx] = useState<number | null>(first)
  const [draft, setDraft] = useState<Deck>(() => (first != null && decks[first] ? structuredClone(decks[first]) : empty()))
  /** Deck como foi aberto: diz se a carta que o representa foi escolhida ou é a automática. */
  const [start, setStart] = useState<Deck>(draft)
  const [picked, setPicked] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [q, setQ] = useState('')
  const [f, setF] = useState<CardFilter>(NO_FILTER)
  const [only, setOnly] = useState({ owned: false, legal: false, prints: false, lead: !G.lead.inside && G.lead.required && !draft.leader })
  const [shown, setShown] = useState(STEP)
  const [panel, setPanel] = useState<Panel | null>(null)
  const [side, setSide] = useState<'cards' | 'deck'>('cards')
  const [part, setPart] = useState(MAIN.id)
  const [savedFormat, setSavedFormat] = useState(readFormat)
  const [flash, setFlash] = useState<string | null>(null)
  const phone = usePhone()
  const touch = useTouch()
  const { owned, change: setOwned } = useCollection(session ?? null)
  const hasCollection = Object.keys(owned).length > 0

  const leave = () => {
    if (!dirty || confirm('Sair sem salvar as mudanças do deck?')) onClose()
  }
  useWindow(leave)

  const data = g?.data
  const byId = useMemo(() => g?.byId ?? new Map<string, Card>(), [g])
  const formats = data?.formats ?? []
  const format = formats.find((x) => x.id === savedFormat) ?? formats[0]
  const formatId = format?.id ?? ''
  const filters = useMemo(() => (g ? g.data.filters(g.all) : []), [g])
  const order = useMemo(() => new Map(g ? [...g.byId.keys()].map((id, i) => [id, i]) : []), [g])

  const total = G.parts.reduce((t, p) => t + partSize(draft, p.id, G), 0)
  const size = partSize(draft, MAIN.id, G)
  const need = format?.main ?? MAIN.min
  const inDeck = useMemo(() => allCards(draft), [draft])
  const startAuto = useMemo(() => autoLead(start, g), [start, g])
  const auto = useMemo(() => autoLead(draft, g), [draft, g])
  const kept = draft.leader && (!G.lead.inside || (inDeck[draft.leader] && (picked || !g || draft.leader !== startAuto)))
  const leadId = kept ? draft.leader : auto
  const lead = leadId ? byId.get(leadId) : undefined
  const deck = useMemo<Deck>(() => ({ ...draft, leader: leadId }), [draft, leadId])
  const problems = useMemo(() => (g ? g.data.issues(deck, g.byId, formatId) : []), [g, deck, formatId])
  const progress = deckProgress(deck, owned, byId)

  /** Cópias de cada carta no deck; com as reimpressões escondidas, soma as impressões. */
  const copies = useMemo(() => {
    const m = new Map<string, number>()
    for (const [id, n] of Object.entries(inDeck)) {
      const k = only.prints ? id : (byId.get(id)?.same ?? id)
      m.set(k, (m.get(k) ?? 0) + n)
    }
    return m
  }, [inDeck, only.prints, byId])

  const search = useDeferredValue(q)
  const results = useMemo(() => {
    if (!g) return []
    const pool = search.trim() ? g.data.search(g.all, search, 4000) : g.all
    const list = pool.filter(
      (c) =>
        (only.lead ? g.data.canLead(c) : g.data.partOf(c) !== 'lead') && (!only.owned || owned[c.id]) && (!only.legal || !g.data.cardIssue(c, formatId)) && matches(c, f, g.data, filters),
    )
    return only.prints ? list : onePrint(list, search, (c) => order.get(c.id) ?? 0)
  }, [g, search, f, only, owned, formatId, filters, order])
  const active = countFilters(f)
  const setFilter = (p: Partial<CardFilter>) => {
    setF((x) => ({ ...x, ...p }))
    setShown(STEP)
  }
  const setCheck = (p: Partial<typeof only>) => {
    setOnly((x) => ({ ...x, ...p }))
    setShown(STEP)
  }

  const note = (t: string) => {
    setFlash(t)
    window.setTimeout(() => setFlash((x) => (x === t ? null : x)), 2200)
  }
  const change = (d: Deck) => {
    setDraft(d)
    setDirty(true)
  }
  /** Põe ou tira uma cópia. `exact`: esta impressão (lista do deck); sem isso, a impressão que o deck já usa. */
  const add = (c: Card, n: 1 | -1, exact = false) => {
    if (!data) return
    const auto = data.partOf(c)
    if (auto === 'lead') {
      if (n < 0) return
      change({ ...draft, leader: c.id, name: !draft.leader && draft.name === tr('Novo deck') ? c.name : draft.name })
      return setCheck({ lead: false })
    }
    const to = exact || part === SIDE ? part : auto
    const cards = partCards(draft, to, G)
    const id = exact || only.prints || cards[c.id] ? c.id : (Object.keys(cards).find((k) => byId.get(k)?.same === c.same) ?? c.id)
    if (n < 0 && !cards[id]) return
    if (n > 0 && data.room(deck, c, byId, formatId) <= 0) {
      const max = G.parts.find((p) => p.id === to)!.max
      return note(partSize(draft, to, G) >= max ? `O deck já tem ${max} cartas.` : `Não cabe mais nenhuma cópia de ${c.name}.`)
    }
    const next = { ...cards, [id]: (cards[id] ?? 0) + n }
    if (!next[id]) delete next[id]
    change(withPart(draft, to, next, G))
  }

  /** Abre um deck salvo (null = novo). */
  const open = (i: number | null, list = decks) => {
    const d = i == null ? empty() : structuredClone(list[i])
    setEditIdx(i)
    setDraft(d)
    setStart(d)
    setPicked(false)
    setDirty(false)
    setPart(MAIN.id)
    setCheck({ lead: !G.lead.inside && G.lead.required && !d.leader })
  }
  /** Troca as cartas do deck aberto (lista colada, versão antiga). */
  const replace = (d: DeckList, name = draft.name) => {
    const { parts: _, ...rest } = draft
    change({ ...rest, name, leader: d.leader, cards: { ...d.cards }, ...(d.parts && Object.keys(d.parts).length && { parts: structuredClone(d.parts) }) })
    setPicked(false)
    setStart({ ...empty(), leader: d.leader, cards: d.cards, parts: d.parts })
  }
  const save = (asNew = false) => {
    // As versões são as do deck salvo (uma partida pode ter terminado com esta tela aberta); deck novo começa sem nenhuma.
    const { versions: _, ...mine } = deck
    const old = editIdx != null && !asNew ? decks[editIdx].versions : undefined
    const d: Deck = { ...mine, game: G.id, name: draft.name.trim() || tr('Sem nome'), updated: Date.now(), ...(old && { versions: old }) }
    const list = decks.slice()
    if (editIdx == null || asNew) {
      delete d.page
      if (asNew && editIdx != null && d.name === decks[editIdx].name) d.name = `${d.name} (2)`
      list.unshift(d)
      setEditIdx(0)
    } else list[editIdx] = d
    onSave(list)
    setDraft(d)
    setDirty(false)
    note(asNew ? 'Salvo como deck novo.' : 'Deck salvo.')
  }
  const remove = () => {
    if (editIdx == null || !confirm(`Apagar o deck "${decks[editIdx].name}"?`)) return
    const list = decks.filter((_, i) => i !== editIdx)
    onSave(list)
    open(list.length ? 0 : null, list)
  }
  const go = (p: Panel) => () => setPanel(p)

  const pickDeck = (
    <select
      className="db-pick"
      aria-label="Deck aberto"
      value={editIdx ?? 'new'}
      onChange={(e) => {
        if (dirty && !confirm('Trocar de deck sem salvar as mudanças?')) return
        open(e.target.value === 'new' ? null : Number(e.target.value))
      }}
    >
      <option value="new">+ Novo deck</option>
      {decks.length > 0 && (
        <optgroup label="Meus decks">
          {decks.map((d, i) => (
            <option key={i} value={i}>
              {d.name} ({partSize(d, MAIN.id, G)})
            </option>
          ))}
        </optgroup>
      )}
    </select>
  )
  const pickFormat = (
    <select
      className="db-format"
      aria-label="Formato"
      value={formatId}
      title={format?.hint}
      onChange={(e) => {
        setSavedFormat(e.target.value)
        try {
          localStorage.setItem(FORMAT, e.target.value)
        } catch {
          /* sem armazenamento: vale só enquanto a tela estiver aberta */
        }
      }}
    >
      {formats.map((x) => (
        <option key={x.id} value={x.id}>
          {x.label}
        </option>
      ))}
    </select>
  )
  const valid = g && (
    <span className={`db-valid ${problems.length ? 'bad' : 'ok'}`} title={problems.join('\n')}>
      {problems.length ? `${problems[0]}${problems.length > 1 ? ` (+${problems.length - 1})` : ''}` : 'Deck válido'}
    </span>
  )
  const actions = (
    <>
      {editIdx != null && (
        <button onClick={() => save(true)} title="Guarda uma cópia com as mudanças e mantém o deck original">
          <Icon name="copy" size={17} /> Salvar como novo
        </button>
      )}
      {progress.total > 0 && (
        <button title="Compara este deck com a sua coleção" onClick={go('missing')}>
          <Icon name="library" size={17} /> {!hasCollection ? 'O que falta?' : progress.missing.length ? `Você tem ${progress.have}/${progress.total}` : 'Você tem todas'}
        </button>
      )}
      {size > 0 && (
        <button title="Compra mãos deste deck e mostra a chance de abrir com as cartas que importam" onClick={go('hand')}>
          <Icon name="hand" size={17} /> Testar mão
        </button>
      )}
      {editIdx != null && (
        <button title="Mostra as listas que este deck já teve" onClick={go('versions')}>
          <Icon name="history" size={17} /> Versões
        </button>
      )}
      <button onClick={go('io')}>
        <Icon name="swap" size={17} /> Importar / Exportar
      </button>
      {account && (
        <button onClick={go('friends')}>
          <Icon name="friends" size={17} /> Amigos
        </button>
      )}
      {account && (
        <button onClick={go('account')}>
          <Icon name="user" size={17} /> Conta
        </button>
      )}
      {editIdx != null && (
        <button className="db-del" onClick={remove}>
          <Icon name="trash" size={17} /> Apagar
        </button>
      )}
    </>
  )
  const filterBox = g && (
    <GameFilters data={g.data} filters={filters} sets={g.sets} f={f} set={setFilter}>
      {hasCollection && (
        <label className="chip check" title="Mostrar só cartas marcadas na sua coleção">
          <input type="checkbox" checked={only.owned} onChange={(e) => setCheck({ owned: e.target.checked })} /> Só as que tenho
        </label>
      )}
      <label className="chip check" title={format?.hint}>
        <input type="checkbox" checked={only.legal} onChange={(e) => setCheck({ legal: e.target.checked })} /> Só válidas no formato
      </label>
      <label className="chip check" title="Mostrar também as reimpressões e as artes especiais de cada carta">
        <input type="checkbox" checked={only.prints} onChange={(e) => setCheck({ prints: e.target.checked })} /> Todas as versões
      </label>
    </GameFilters>
  )
  /** Escolher a carta que representa o deck: entre as do deck ou, se ela fica fora dele, na lista de cartas. */
  const chooseLead = () => {
    if (G.lead.inside) return setPanel('lead')
    setPanel(null)
    setSide('cards')
    setCheck({ lead: true })
  }
  const leads = Object.keys(inDeck).flatMap((id) => (byId.has(id) && data?.canLead(byId.get(id)!) ? [byId.get(id)!] : []))

  const dialog = (p: Panel) => {
    switch (p) {
      case 'more':
        return (
          <div className="db-more-list">
            <label>
              Deck aberto
              {pickDeck}
            </label>
            <label>
              Formato
              {pickFormat}
            </label>
            {valid}
            {(leads.length > 0 || !G.lead.inside) && (
              <button onClick={chooseLead}>
                <Icon name="star" size={17} /> {G.lead.label}
              </button>
            )}
            {actions}
          </div>
        )
      case 'filters':
        return (
          <>
            {filterBox}
            <button className="primary" onClick={() => setPanel(null)}>
              {`Ver ${results.length} cartas`}
            </button>
          </>
        )
      case 'account':
        return account
      case 'missing':
        return <MissingCards deck={deck} owned={owned} byId={byId} onChange={setOwned} />
      case 'hand':
        return <HandTest key={JSON.stringify(draft.cards)} deck={deck} byId={byId} rule={data?.hand} />
      case 'versions':
        return (
          editIdx != null && (
            <DeckVersions
              deck={decks[editIdx]}
              byId={byId}
              onOpen={(v, n) => {
                if (dirty && !confirm('Trocar as cartas sem salvar as mudanças?')) return
                replace(v)
                setPanel(null)
                note(`Versão ${n} aberta. Clique em "Salvar" para usar.`)
              }}
            />
          )
        )
      case 'friends':
        return (
          <DeckFriends
            session={session ?? null}
            draft={deck}
            onPublic={(v) => change({ ...draft, public: v })}
            onOpen={(d, from) => {
              open(null)
              setStart({ ...empty(), ...d })
              change({ ...empty(), ...d, name: `${d.name} (de ${from})` })
              setPanel(null)
              note(`Deck de ${from} aberto. Clique em "Salvar" para guardar.`)
            }}
          />
        )
      case 'lead':
        return (
          <>
            <p className="muted small">É a carta que aparece ao lado do nome do deck. Ela não muda as cartas do deck.</p>
            <div className="gd-leads">
              {leads.map((c) => (
                <button
                  key={c.id}
                  className={`db-card ${c.id === leadId ? 'in' : ''}`}
                  aria-pressed={c.id === leadId}
                  data-card-id={c.id}
                  onClick={() => {
                    change({ ...draft, leader: c.id })
                    setPicked(true)
                    setPanel(null)
                  }}
                >
                  <CardImg id={c.id} alt="" card={c} />
                  <span className="db-cap">{c.name}</span>
                </button>
              ))}
            </div>
          </>
        )
      default:
        return (
          <GameImport
            deck={deck}
            g={g}
            onImport={(d) => {
              const name = d.leader ? byId.get(d.leader)?.name : undefined
              // Lista colada em um deck vazio dá o nome da carta principal ao deck.
              replace(d, !total && draft.name === tr('Novo deck') && name ? name : draft.name)
            }}
          />
        )
    }
  }

  return (
    <div className="db">
      <header className="db-head">
        {!phone && (
          <>
            <h2>
              <Icon name="cards" /> Montar deck
            </h2>
            {pickDeck}
          </>
        )}
        <input className="db-name" value={draft.name} onChange={(e) => change({ ...draft, name: e.target.value })} maxLength={40} title="Nome do deck" aria-label="Nome do deck" />
        <span className={`db-count ${size > (format?.main ?? MAIN.max) ? 'bad' : size >= need ? 'ok' : ''}`}>
          {size}/{need}
        </span>
        {!phone && pickFormat}
        {!phone && valid}
        {!phone && <span className="spacer" />}
        <button className="primary" onClick={() => save()} disabled={!dirty}>
          {!phone && editIdx == null ? 'Salvar nos meus decks' : 'Salvar'}
        </button>
        {phone && (
          <button className="db-morebtn" onClick={go('more')} title="Mais opções" aria-label="Mais opções">
            <Icon name="more" />
          </button>
        )}
        <button className="dialog-x" onClick={leave} title="Fechar" aria-label="Fechar">
          <Icon name="close" />
        </button>
        {!phone && <div className="db-acts">{actions}</div>}
      </header>
      {err && <div className="error">{err}</div>}
      {flash && (
        <div className="db-flash" role="status">
          {flash}
        </div>
      )}
      {panel && (
        <Dialog className={`db-pop ${panel}`} title={PANELS[panel][0]} icon={PANELS[panel][1]} onClose={() => setPanel(null)}>
          {dialog(panel)}
        </Dialog>
      )}

      {phone && (
        <Tabs
          className="db-side"
          value={side}
          onChange={setSide}
          items={[
            { id: 'cards', label: 'Cartas', icon: 'search' },
            { id: 'deck', label: `Meu deck (${total})`, icon: 'cards' },
          ]}
        />
      )}
      <div className={`db-body${phone ? ` only-${side}` : ''}`}>
        <section className="db-search">
          {(!phone || (!lead && G.lead.required)) && (
            <div className="db-leader">
              {lead ? (
                <>
                  <span className="db-leader-img" data-card-id={lead.id}>
                    <CardImg key={lead.id} id={lead.id} alt="" card={lead} />
                  </span>
                  <div className="db-leader-txt">
                    <span className="muted small">{G.lead.label}</span>
                    <strong>{lead.name}</strong>
                  </div>
                  <button className="small-btn" onClick={chooseLead}>
                    Trocar
                  </button>
                </>
              ) : (
                <span className="db-leader-empty">{G.lead.required ? `Comece escolhendo: ${G.lead.label}. Clique numa carta da lista abaixo.` : 'Clique nas cartas da lista para montar o deck, ou cole uma lista pronta em “Importar / Exportar”.'}</span>
              )}
            </div>
          )}
          <div className="db-qrow">
            <input
              className="db-q"
              type="search"
              value={q}
              aria-label="Buscar cartas"
              placeholder={`Buscar por nome ou código (${codeHint(data)})`}
              onChange={(e) => {
                setQ(e.target.value)
                setShown(STEP)
              }}
            />
            {phone && (
              <button className={active ? 'on' : ''} onClick={go('filters')}>
                <Icon name="filter" size={17} /> Filtros{active ? ` (${active})` : ''}
              </button>
            )}
          </div>
          {!phone && filterBox}
          <div className="db-frow db-fsum">
            <span className="muted small">{g ? (results.length === 1 ? '1 carta' : `${results.length} cartas`) : err ? '' : 'Carregando cartas…'}</span>
            {(active > 0 || q) && (
              <button
                className="link-btn"
                onClick={() => {
                  setQ('')
                  setFilter(NO_FILTER)
                }}
              >
                Limpar filtros{active ? ` (${active})` : ''}
              </button>
            )}
            <span className="muted small db-tip">{touch ? 'Toque adiciona · o botão − tira' : 'Clique adiciona · botão direito tira'}</span>
          </div>
          <div className="db-results">
            {g &&
              results.slice(0, shown).map((c) => {
                const isLead = !G.lead.inside && c.id === leadId
                const n = copies.get(only.prints ? c.id : (c.same ?? c.id)) ?? 0
                const bad = g.data.cardIssue(c, formatId)
                return (
                  <div key={c.id} className="db-cell">
                    <button
                      data-card-id={c.id}
                      className={`db-card ${n || isLead ? 'in' : ''} ${bad ? 'illegal' : ''}`}
                      onClick={() => add(c, 1)}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        add(c, -1)
                      }}
                      title={`${c.name} · ${g.data.tag(c)}${bad ? ` · ${bad}` : ''}`}
                    >
                      <CardImg id={c.id} alt={c.name} card={c} />
                      {bad && <span className="db-ban">{shortIssue(bad)}</span>}
                      {(n > 0 || isLead) && <span className="db-n">{isLead ? '✓' : `×${n}`}</span>}
                      <span className="db-cap">{c.name}</span>
                    </button>
                    {touch && n > 0 && (
                      <button className="db-minus" title="Tirar 1" aria-label={`Tirar 1 ${c.name}`} onClick={() => add(c, -1)}>
                        −
                      </button>
                    )}
                  </div>
                )
              })}
            {results.length > shown && (
              <button className="db-more" onClick={() => setShown(shown + 120)}>
                Mostrar mais ({results.length - shown})
              </button>
            )}
            {g && !results.length && <p className="muted db-more">Nenhuma carta com esses filtros.</p>}
          </div>
        </section>
        <GameDeckList
          deck={deck}
          data={data}
          byId={byId}
          format={formatId}
          problems={problems}
          part={part}
          onPart={setPart}
          onAdd={(id, n) => byId.has(id) && add(byId.get(id)!, n, true)}
          onClear={() => {
            if (!confirm('Tirar todas as cartas do deck?')) return
            const { parts: _, ...rest } = draft
            change({ ...rest, cards: {} })
          }}
        />
      </div>
    </div>
  )
}
