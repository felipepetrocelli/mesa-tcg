import { tr } from '../../i18n'
import { DeckFriends } from './DeckFriends'
import type { Session } from '../account/account'
import { META, metaOf } from '../../data/metaLists'
import { PRESETS_UPDATED } from '../../data/presetDecks'
import { useEffect, useMemo, useState } from 'react'
import { maxCopies } from '../game/rules'
import type React from 'react'
import { loadCatalog, searchCards, type Card } from './cards'
import { deckSize, deckToCode, deckToText, fetchDeckUrl, importDeck, isDeckPageUrl, type Deck } from './decks'
import { readQrFromImage } from './qr'
import { deckProgress, baseOf } from './collection'
import { useCollection } from './useCollection'
import { MissingCards } from './MissingCards'
import { HandTest } from './HandTest'
import { DeckVersions } from './DeckVersions'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon, type IconName } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import { usePhone, useTouch } from '../../shared/usePhone'
import { useWindow } from '../../shared/windows'
import { cardIssue, formatIssues, getFormat, setFormat, FORMAT_NAME, RULES_DATE, type Format } from '../game/formats'
import { DIGITAL_ON } from '../../shared/digital'

export type BuilderProps = {
  decks: Deck[]
  /** Deck aberto no começo (null = um deck novo). Sem isto, o primeiro. */
  start?: number | null
  presets?: Deck[]
  onSave: (decks: Deck[]) => void
  onClose: () => void
  account?: React.ReactNode
  /** Conta (para trocar decks com amigos). */
  session?: Session | null
}

type Panel = 'io' | 'account' | 'friends' | 'missing' | 'hand' | 'versions' | 'more' | 'filters' | 'meta'
const PANELS: Record<Panel, [string, IconName]> = {
  io: ['Importar ou exportar', 'swap'],
  account: ['Conta', 'user'],
  friends: ['Decks dos amigos', 'friends'],
  missing: ['O que falta neste deck', 'library'],
  hand: ['Testar mão inicial', 'hand'],
  versions: ['Versões do deck', 'history'],
  more: ['Opções do deck', 'more'],
  filters: ['Filtros', 'filter'],
  meta: ['Mais usadas no meta', 'chart'],
}

const empty = (): Deck => ({ name: tr('Novo deck'), leader: null, cards: {}, updated: Date.now() })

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
const KEYWORDS: [string, string][] = [
  ['Blocker', '[Blocker]'],
  ['Rush', '[Rush]'],
  ['Trigger', '[Trigger]'],
  ['Counter', 'Evento [Counter]'],
  ['Double Attack', '[Double Attack]'],
  ['Banish', '[Banish]'],
  ['On Play', '[On Play]'],
  ['When Attacking', '[When Attacking]'],
  ['On K.O.', '[On K.O.]'],
  ['Activate: Main', '[Activate: Main]'],
  ["On Your Opponent's Attack", "[On Your Opponent's Attack]"],
  ['Unblockable', '[Unblockable]'],
]
const POWER: [string, string, number, number][] = [
  ['', 'Qualquer poder', -1, 1e9],
  ['0-3', 'até 3000', 0, 3000],
  ['4-5', '4000–5000', 4000, 5000],
  ['6-7', '6000–7000', 6000, 7000],
  ['8+', '8000 ou mais', 8000, 1e9],
]
const PT_COLOR = Object.fromEntries(COLORS)
const PT_CAT = Object.fromEntries(CATS)

type Filters = {
  cat: string
  colors: string[]
  leaderColors: boolean
  costs: number[]
  counter: string
  power: string
  type: string
  attr: string
  kw: string
  set: string
  legal: boolean
  owned: boolean
}
const NO_FILTERS: Filters = { cat: '', colors: [], leaderColors: true, costs: [], counter: '', power: '', type: '', attr: '', kw: '', set: '', legal: false, owned: false }

/** Tela de montar deck: busca com filtros à esquerda, deck agrupado com estatísticas à direita. */
export function OnePieceDeckBuilder({ decks, start = decks.length ? 0 : null, presets = [], onSave, onClose, account, session }: BuilderProps) {
  const [all, setAll] = useState<Card[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [editIdx, setEditIdx] = useState<number | null>(start)
  const [draft, setDraft] = useState<Deck>(() => (start != null && decks[start] ? structuredClone(decks[start]) : empty()))
  const [q, setQ] = useState('')
  const [f, setF] = useState<Filters>(() => ({ ...NO_FILTERS, cat: start != null && decks[start]?.leader ? '' : 'Leader' }))
  const [more, setMore] = useState(false)
  const [shown, setShown] = useState(80)
  const [panel, setPanel] = useState<Panel | null>(null)
  const phone = usePhone()
  const touch = useTouch()
  /** Celular: a lista de cartas ou o deck, um por vez. */
  const [side, setSide] = useState<'cards' | 'deck'>('cards')
  const { owned, change: setOwned } = useCollection(session ?? null)
  const hasCollection = Object.keys(owned).length > 0
  const [format, setFormat_] = useState<Format>(getFormat)
  const [importText, setImportText] = useState('')
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [presetIdx, setPresetIdx] = useState<number | null>(null)
  const [flash, setFlash] = useState<string | null>(null)

  useEffect(() => {
    loadCatalog()
      .then(setAll)
      .catch((e) => setErr(`Não consegui baixar a lista de cartas (${e.message}).`))
  }, [])
  const leave = () => {
    if (!dirty || confirm('Sair sem salvar as mudanças do deck?')) onClose()
  }
  useWindow(leave)

  const base = useMemo(() => (all ?? []).filter((c) => c.id === c.baseId), [all])
  const byId = useMemo(() => new Map((all ?? []).map((c) => [c.id, c])), [all])
  const leader = draft.leader ? byId.get(draft.leader) : undefined
  const meta = metaOf(draft.leader)
  const [metaOpen, setMetaOpen] = useState(false)

  // Listas para os filtros.
  const allTypes = useMemo(() => [...new Set(base.flatMap((c) => c.types))].sort(), [base])
  const allAttrs = useMemo(() => [...new Set(base.flatMap((c) => c.attributes ?? []))].sort(), [base])
  const allSets = useMemo(() => {
    const s = [...new Set(base.map((c) => c.id.split('-')[0]))]
    const rank = (x: string) => (x.startsWith('OP') ? 0 : x.startsWith('EB') ? 1 : x.startsWith('PRB') ? 2 : x.startsWith('ST') ? 3 : 4)
    return s.sort((a, b) => rank(a) - rank(b) || b.localeCompare(a, undefined, { numeric: true }))
  }, [base])

  const passes = (c: Card) => {
    if (f.owned && !owned[baseOf(c.id)]) return false
    if (f.legal && cardIssue(c.id, format)) return false
    if (f.cat && c.category !== f.cat) return false
    if (!f.cat && c.category === 'Leader' && leader) return false
    if (f.colors.length && !c.colors.some((x) => f.colors.includes(x))) return false
    if (f.leaderColors && leader && c.category !== 'Leader' && !c.colors.some((x) => leader.colors.includes(x))) return false
    if (f.costs.length) {
      const k = Math.min(c.cost ?? 0, 10)
      if (!f.costs.includes(k)) return false
    }
    if (f.counter === '0' && (c.counter ?? 0) !== 0) return false
    if (f.counter === '1000' && c.counter !== 1000) return false
    if (f.counter === '2000' && c.counter !== 2000) return false
    if (f.power) {
      const r = POWER.find((p) => p[0] === f.power)
      if (r && (c.power == null || c.power < r[2] || c.power > r[3])) return false
    }
    if (f.type && !c.types.some((t) => t.toLowerCase().includes(f.type.toLowerCase()))) return false
    if (f.attr && !(c.attributes ?? []).includes(f.attr)) return false
    if (f.kw) {
      if (f.kw === 'Counter' ? !(c.category === 'Event' && c.keywords?.includes('Counter')) : !c.keywords?.includes(f.kw)) return false
    }
    if (f.set && c.id.split('-')[0] !== f.set) return false
    return true
  }
  const results = useMemo(() => {
    if (!all) return []
    const pool = q.trim() ? searchCards(base, q, 400) : base
    const out = pool.filter(passes)
    if (!q.trim()) out.sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0) || a.id.localeCompare(b.id, undefined, { numeric: true }))
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, base, q, f, leader, owned, format])
  const activeFilters = [f.cat, f.colors.length, f.costs.length, f.counter, f.power, f.type, f.attr, f.kw, f.set].filter(Boolean).length
  const setFilter = (p: Partial<Filters>) => {
    setF((x) => ({ ...x, ...p }))
    setShown(80)
  }
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])

  const change = (d: Deck) => {
    setDraft(d)
    setDirty(true)
  }
  const add = (c: Card, n = 1) => {
    if (c.category === 'Leader') {
      if (n < 0) return
      change({ ...draft, leader: c.id, name: !draft.leader && draft.name === tr('Novo deck') ? c.name : draft.name })
      if (f.cat === 'Leader') setFilter({ cat: '' })
      return
    }
    const cur = draft.cards[c.id] ?? 0
    if (n > 0 && cur >= maxCopies(c.id)) return note(`Máximo de 4 cópias de ${c.name}.`)
    if (n > 0 && deckSize(draft) >= 50) return note('O deck já tem 50 cartas.')
    const next = { ...draft.cards, [c.id]: Math.max(0, cur + n) }
    if (!next[c.id]) delete next[c.id]
    change({ ...draft, cards: next })
  }
  const note = (t: string) => {
    setFlash(t)
    window.setTimeout(() => setFlash((x) => (x === t ? null : x)), 2200)
  }

  const open = (i: number | null) => {
    setPresetIdx(null)
    setEditIdx(i)
    const d = i == null ? empty() : structuredClone(decks[i])
    setDraft(d)
    setDirty(false)
    setImportMsg(null)
    setFilter({ cat: d.leader ? '' : 'Leader' })
  }
  // Deck pronto: abre uma cópia; salvar cria um deck novo nos decks do jogador.
  const openPreset = (i: number) => {
    const p = presets[i]
    setEditIdx(null)
    setPresetIdx(i)
    setDraft({ name: `${p.name} (minha cópia)`, leader: p.leader, cards: { ...p.cards }, updated: Date.now() })
    setDirty(true)
    setImportMsg(null)
    setFilter({ cat: '' })
  }
  const save = (asNew = false) => {
    // As versões são as do deck salvo (uma partida pode ter terminado com esta tela aberta); deck novo começa sem nenhuma.
    const { versions: _, ...mine } = draft
    const kept = editIdx != null && !asNew ? decks[editIdx].versions : undefined
    const d: Deck = { ...mine, name: draft.name.trim() || 'Sem nome', updated: Date.now(), ...(kept && { versions: kept }) }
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
    setPresetIdx(null)
    note(asNew ? 'Salvo como deck novo.' : 'Deck salvo.')
  }
  const remove = () => {
    if (editIdx == null) return
    if (!confirm(`Apagar o deck "${decks[editIdx].name}"?`)) return
    const list = decks.filter((_, i) => i !== editIdx)
    onSave(list)
    open(list.length ? 0 : null)
  }
  const clearAll = () => {
    if (!deckSize(draft) || !confirm('Tirar todas as cartas do deck (o líder fica)?')) return
    change({ ...draft, cards: {} })
  }
  const doImport = (text = importText) => {
    if (!all) return
    if (isDeckPageUrl(text)) {
      setImportMsg('Abrindo o link…')
      fetchDeckUrl(text).then(
        (list) => doImport(list),
        (e: Error) => setImportMsg(e.message),
      )
      return
    }
    const { deck, unknown, guessed, fromCode } = importDeck(text, byId)
    const n = deckSize(deck)
    if (!n && !deck.leader) {
      setImportMsg('Não achei cartas. Cole um código de deck, um link de deck ou uma lista com linhas como "4xOP01-016".')
      return
    }
    // Importar em um deck vazio cria um deck novo com o nome do líder.
    const leaderName = deck.leader ? byId.get(deck.leader)?.name : undefined
    const name = deckSize(draft) === 0 && !draft.leader && leaderName ? leaderName : draft.name
    change({ ...draft, name, leader: deck.leader ?? draft.leader, cards: deck.cards })
    setFilter({ cat: '' })
    setImportMsg(`Importado${fromCode ? ' do código' : ''}: ${n} cartas${deck.leader ? ' + líder' : ''}. Clique em Salvar.${unknown.length ? ` Não reconheci: ${unknown.join(', ')}.` : ''}${guessed?.length ? ` Pelo nome, escolhi: ${guessed.join('; ')} (confira).` : ''}`)
    setImportText('')
  }
  const importImage = async (file: Blob) => {
    setPanel('io')
    setImportMsg('Lendo o QR code da imagem…')
    try {
      const data = await readQrFromImage(file)
      if (!data) return setImportMsg('Não achei um QR code de deck nessa imagem. Use a imagem de compartilhar deck (com o QR code) ou cole o código.')
      doImport(data)
    } catch (e) {
      setImportMsg(`Não consegui abrir a imagem (${(e as Error).message}).`)
    }
  }
  // Colar imagem (Ctrl+V) em qualquer lugar da tela de decks.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const img = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'))
      if (img) {
        e.preventDefault()
        void importImage(img)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })
  const [copied, setCopied] = useState<string | null>(null)
  const copy = (what: string, text: string) => {
    void navigator.clipboard.writeText(text)
    setCopied(what)
    setTimeout(() => setCopied(null), 1500)
  }

  // Deck e estatísticas.
  const size = deckSize(draft)
  const entries = Object.entries(draft.cards)
    .map(([id, n]) => ({ id, n, c: byId.get(id) }))
    .sort((a, b) => (a.c?.cost ?? 99) - (b.c?.cost ?? 99) || a.id.localeCompare(b.id, undefined, { numeric: true }))
  const groups = CATS.slice(1).map(([cat, label]) => ({ cat, label, items: entries.filter((e) => (e.c?.category ?? 'Character') === cat) }))
  const curve = Array.from({ length: 11 }, (_, k) => entries.filter((e) => Math.min(e.c?.cost ?? 0, 10) === k).reduce((t, e) => t + e.n, 0))
  const curveMax = Math.max(1, ...curve)
  const avgCost = size ? entries.reduce((t, e) => t + (e.c?.cost ?? 0) * e.n, 0) / size : 0
  const colorCount = COLORS.map(([c]) => [c, entries.filter((e) => e.c?.colors.includes(c)).reduce((t, e) => t + e.n, 0)] as const).filter((x) => x[1])
  const counters = {
    c1000: entries.filter((e) => e.c?.counter === 1000).reduce((t, e) => t + e.n, 0),
    c2000: entries.filter((e) => e.c?.counter === 2000).reduce((t, e) => t + e.n, 0),
  }
  const typeCount = new Map<string, number>()
  for (const e of entries) for (const t of e.c?.types ?? []) typeCount.set(t, (typeCount.get(t) ?? 0) + e.n)
  const topTypes = [...typeCount].sort((a, b) => b[1] - a[1]).slice(0, 4)

  const progress = deckProgress(draft, owned)

  // Checagem do deck.
  const problems: string[] = []
  if (!leader) problems.push('Falta o líder')
  if (size !== 50) problems.push(size < 50 ? `Faltam ${50 - size} cartas` : `${size - 50} cartas a mais`)
  const over4 = entries.filter((e) => e.n > maxCopies(e.id))
  if (over4.length) problems.push(`Mais de 4 cópias: ${over4.map((e) => e.c?.name ?? e.id).join(', ')}`)
  const offColor = leader ? entries.filter((e) => e.c && !e.c.colors.some((x) => leader.colors.includes(x))) : []
  if (offColor.length) problems.push(`Fora das cores do líder: ${offColor.map((e) => e.c?.name ?? e.id).join(', ')}`)
  problems.push(...formatIssues(draft, byId, format))

  const deckValue = presetIdx != null ? `p:${presetIdx}` : editIdx != null ? `m:${editIdx}` : 'new'

  const pickDeck = (
    <>
        <select
          className="db-pick"
          value={deckValue}
          onChange={(e) => {
            const v = e.target.value
            if (dirty && !confirm('Trocar de deck sem salvar as mudanças?')) return
            if (v === 'new') open(null)
            else if (v.startsWith('m:')) open(Number(v.slice(2)))
            else openPreset(Number(v.slice(2)))
          }}
        >
          <option value="new">+ Novo deck</option>
          {decks.length > 0 && (
            <optgroup label="Meus decks">
              {decks.map((d, i) => (
                <option key={i} value={`m:${i}`}>
                  {d.name} ({deckSize(d)})
                </option>
              ))}
            </optgroup>
          )}
          {presets.length > 0 && (
            <optgroup label={`Decks prontos (meta de ${PRESETS_UPDATED.split('-').reverse().join('/')})`}>
              {presets.map((d, i) => (
                <option key={i} value={`p:${i}`}>
                  {d.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
    </>
  )
  const pickFormat = (
    <>
        <select
          className="db-format"
          value={format}
          title={`Formato do deck. Standard: lista oficial de banidas de ${RULES_DATE} e só cartas do Bloco 2 em diante. Livre: sem restrições.`}
          onChange={(e) => {
            const v = e.target.value as Format
            setFormat_(v)
            setFormat(v)
          }}
        >
          {(Object.keys(FORMAT_NAME) as Format[]).map((k) => (
            <option key={k} value={k}>
              {FORMAT_NAME[k]}
            </option>
          ))}
        </select>
    </>
  )
  const valid = (
    <>
        <span className={`db-valid ${problems.length ? 'bad' : 'ok'}`} title={problems.join('\n')}>
          {problems.length ? `${problems[0]}${problems.length > 1 ? ` (+${problems.length - 1})` : ''}` : 'Deck válido'}
        </span>
    </>
  )
  const actions = (
    <>
        {editIdx != null && (
          <button onClick={() => save(true)} title="Guarda uma cópia com as mudanças e mantém o deck original">
            <Icon name="copy" size={17} /> Salvar como novo
          </button>
        )}
        {progress.total > 0 && (
          <button title="Compara este deck com a sua coleção" onClick={() => setPanel('missing')}>
            <Icon name="library" size={17} /> {!hasCollection ? 'O que falta?' : progress.missing.length ? `Você tem ${progress.have}/${progress.total}` : 'Você tem todas'}
          </button>
        )}
        {size > 0 && (
          <button title="Compra mãos deste deck e mostra a chance de abrir com as cartas que importam" onClick={() => setPanel('hand')}>
            <Icon name="hand" size={17} /> Testar mão
          </button>
        )}
        {editIdx != null && (
          <button title="Mostra as listas que este deck já teve e quanto cada uma ganhou" onClick={() => setPanel('versions')}>
            <Icon name="history" size={17} /> Versões
          </button>
        )}
        <button onClick={() => setPanel('io')}>
          <Icon name="swap" size={17} /> Importar / Exportar
        </button>
        {account && (
          <button onClick={() => setPanel('friends')}>
            <Icon name="friends" size={17} /> Amigos
          </button>
        )}
        {account && (
          <button onClick={() => setPanel('account')}>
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
  const metaList = (
    <>
              <div className="db-meta-list">
                {meta.map(({ id, n }) => {
                  const c = byId.get(id)
                  if (!c) return null
                  const have = draft.cards[id] ?? 0
                  return (
                    <button key={id} className={`db-meta-card${have >= n ? ' have' : ''}`} data-card-id={id} title={`${c.name}: o meta usa ${n}. Clique para adicionar 1.`} onClick={() => add(c)}>
                      <CardImg id={id} alt={c.name} card={c} />
                      <span className="db-meta-n">
                        {have}/{n}
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="row">
                <button
                  className="small-btn"
                  onClick={() => {
                    const cards: Record<string, number> = {}
                    for (const { id, n } of meta) if (byId.has(id)) cards[id] = n
                    change({ ...draft, cards })
                    note('Deck trocado pela lista do meta. Ajuste à vontade.')
                  }}
                >
                  Usar a lista toda
                </button>
                <span className="muted small">Números: no seu deck / o meta usa.</span>
              </div>
    </>
  )
  const filters = (
    <>
          <div className="db-filters">
            <div className="db-frow">
              {CATS.map(([c, label]) => (
                <button key={c} className={`chip ${f.cat === c ? 'on' : ''}`} onClick={() => setFilter({ cat: f.cat === c ? '' : c })}>
                  {label}
                </button>
              ))}
            </div>
            <div className="db-frow">
              {COLORS.map(([c, label]) => (
                <button key={c} className={`chip color ${f.colors.includes(c) ? 'on' : ''}`} title={label} onClick={() => setFilter({ colors: toggle(f.colors, c) })}>
                  <i className={`dot c-${c.toLowerCase()}`} />
                  {label}
                </button>
              ))}
              {leader && (
                <label className="chip check" title="Mostrar só cartas que combinam com as cores do líder">
                  <input type="checkbox" checked={f.leaderColors} onChange={(e) => setFilter({ leaderColors: e.target.checked })} /> Só cores do líder
                </label>
              )}
              {hasCollection && (
                <label className="chip check" title="Mostrar só cartas marcadas na sua coleção">
                  <input type="checkbox" checked={f.owned} onChange={(e) => setFilter({ owned: e.target.checked })} /> Só as que tenho
                </label>
              )}
              {format !== 'livre' && (
                <label className="chip check" title="Esconder cartas proibidas ou que saíram do formato">
                  <input type="checkbox" checked={f.legal} onChange={(e) => setFilter({ legal: e.target.checked })} /> Só válidas no {FORMAT_NAME[format]}
                </label>
              )}
            </div>
            <div className="db-frow">
              <span className="db-flabel">Custo</span>
              {Array.from({ length: 11 }, (_, k) => (
                <button key={k} className={`chip num ${f.costs.includes(k) ? 'on' : ''}`} onClick={() => setFilter({ costs: toggle(f.costs, k) })}>
                  {k === 10 ? '10+' : k}
                </button>
              ))}
            </div>
            <div className="db-frow">
              <span className="db-flabel">Counter</span>
              {[
                ['0', 'Sem'],
                ['1000', '+1000'],
                ['2000', '+2000'],
              ].map(([v, label]) => (
                <button key={v} className={`chip ${f.counter === v ? 'on' : ''}`} onClick={() => setFilter({ counter: f.counter === v ? '' : v })}>
                  {label}
                </button>
              ))}
              <select value={f.power} onChange={(e) => setFilter({ power: e.target.value })}>
                {POWER.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
              <button className={`chip ${more ? 'on' : ''}`} onClick={() => setMore(!more)}>
                {more ? 'Menos filtros' : 'Mais filtros'}
              </button>
            </div>
            {more && (
              <div className="db-frow">
                <input list="db-types" className="db-type" value={f.type} placeholder="Tipo (ex.: Straw Hat Crew)" onChange={(e) => setFilter({ type: e.target.value })} />
                <datalist id="db-types">
                  {(leader ? [...leader.types, ...allTypes.filter((t) => !leader.types.includes(t))] : allTypes).map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
                <select value={f.kw} onChange={(e) => setFilter({ kw: e.target.value })}>
                  <option value="">Palavra-chave</option>
                  {KEYWORDS.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
                <select value={f.attr} onChange={(e) => setFilter({ attr: e.target.value })}>
                  <option value="">Atributo</option>
                  {allAttrs.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
                <select value={f.set} onChange={(e) => setFilter({ set: e.target.value })}>
                  <option value="">Coleção</option>
                  {allSets.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {leader && leader.types.length > 0 && (
                  <button className="chip" onClick={() => setFilter({ type: leader.types[0] })} title="Filtrar pelo tipo do líder">
                    Tipo do líder
                  </button>
                )}
              </div>
            )}
          </div>
    </>
  )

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
        <input className="db-name" value={draft.name} onChange={(e) => change({ ...draft, name: e.target.value })} maxLength={40} title="Nome do deck" />
        <span className={`db-count ${size === 50 ? 'ok' : size > 50 ? 'bad' : ''}`}>{size}/50</span>
        {!phone && pickFormat}
        {!phone && valid}
        {!phone && <span className="spacer" />}
        <button className="primary" onClick={() => save()} disabled={!dirty}>
          {!phone && (presetIdx != null || editIdx == null) ? 'Salvar nos meus decks' : 'Salvar'}
        </button>
        {phone && (
          <button className="db-morebtn" onClick={() => setPanel('more')} title="Mais opções" aria-label="Mais opções">
            <Icon name="more" />
          </button>
        )}
        <button className="dialog-x" onClick={leave} title="Fechar" aria-label="Fechar">
          <Icon name="close" />
        </button>
        {!phone && <div className="db-acts">{actions}</div>}
      </header>
      {err && <div className="error">{err}</div>}
      {presetIdx != null && <p className="db-note">{DIGITAL_ON ? 'Deck pronto: dá para jogar com ele direto, ou mudar aqui e clicar em "Salvar" para guardar uma cópia sua.' : 'Deck pronto: mude o que quiser e clique em "Salvar" para guardar uma cópia sua.'}</p>}
      {flash && <div className="db-flash">{flash}</div>}

      {panel && (
        <Dialog className={`db-pop ${panel}`} title={PANELS[panel][0]} icon={PANELS[panel][1]} onClose={() => setPanel(null)}>
          {panel === 'more' ? (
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
              {leader && (
                <button
                  onClick={() => {
                    setPanel(null)
                    setSide('cards')
                    setFilter({ cat: 'Leader' })
                  }}
                >
                  <Icon name="repeat" size={17} /> Trocar líder
                </button>
              )}
              {meta.length > 0 && (
                <button onClick={() => setPanel('meta')}>
                  <Icon name="chart" size={17} /> Mais usadas no meta
                </button>
              )}
              {actions}
            </div>
          ) : panel === 'filters' ? (
            <>
              {filters}
              <button className="primary" onClick={() => setPanel(null)}>
                {`Ver ${results.length} cartas`}
              </button>
            </>
          ) : panel === 'meta' ? (
            metaList
          ) : panel === 'account' ? (
            account
          ) : panel === 'missing' ? (
            <MissingCards deck={draft} owned={owned} byId={byId} onChange={setOwned} />
          ) : panel === 'hand' ? (
            <HandTest key={JSON.stringify([draft.leader, draft.cards])} deck={draft} byId={byId} />
          ) : panel === 'versions' && editIdx != null ? (
            <DeckVersions
              deck={decks[editIdx]}
              byId={byId}
              onOpen={(v, n) => {
                if (dirty && !confirm('Trocar as cartas sem salvar as mudanças?')) return
                change({ ...draft, leader: v.leader, cards: { ...v.cards } })
                setPanel(null)
                note(`Versão ${n} aberta. Clique em "Salvar" para usar.`)
              }}
            />
          ) : panel === 'friends' ? (
            <DeckFriends
              session={session ?? null}
              draft={draft}
              onPublic={(v) => {
                setDraft({ ...draft, public: v })
                setDirty(true)
              }}
              onOpen={(d, from) => {
                setEditIdx(null)
                setPresetIdx(null)
                setDraft({ name: `${d.name} (de ${from})`, leader: d.leader, cards: { ...d.cards }, updated: Date.now() })
                setDirty(true)
                setPanel(null)
                note(`Deck de ${from} aberto. Clique em "Salvar" para guardar.`)
              }}
            />
          ) : (
            <>
              <div className="ie-label">Código do deck</div>
              <div className="row">
                <input readOnly className="ie-code" value={size || draft.leader ? deckToCode(draft) : ''} onFocus={(e) => e.target.select()} />
                <button className="small-btn" disabled={!size && !draft.leader} onClick={() => copy('code', deckToCode(draft))}>
                  {copied === 'code' ? 'Copiado!' : 'Copiar código'}
                </button>
                <button className="small-btn" disabled={!size && !draft.leader} onClick={() => copy('list', deckToText(draft))}>
                  {copied === 'list' ? 'Copiado!' : 'Copiar lista'}
                </button>
              </div>
              <p className="muted small">O código e a lista também funcionam no OPlayTCG e no OPTCGSim.</p>
              <div className="ie-label">Importar</div>
              <textarea
                value={importText}
                rows={4}
                placeholder={'Cole um código de deck, um link (Limitless, Egman, OnePieceTopDecks…) ou uma lista de qualquer site (4xOP13-086, 4 Nami (EB02-017), 4 Nami…).\nOu cole (Ctrl+V) a imagem do deck com QR code.'}
                onChange={(e) => setImportText(e.target.value)}
              />
              <div className="row">
                <button className="primary" onClick={() => doImport()} disabled={!all || !importText.trim()}>
                  Carregar deck
                </button>
                <label className="file-btn">
                  Abrir imagem do deck
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (file) void importImage(file)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
              {importMsg && <p className="muted small import-msg">{importMsg}</p>}
            </>
          )}
        </Dialog>
      )}

      {phone && (
        <Tabs
          className="db-side"
          value={side}
          onChange={setSide}
          items={[
            { id: 'cards', label: 'Cartas', icon: 'search' },
            { id: 'deck', label: `Meu deck (${size})`, icon: 'cards' },
          ]}
        />
      )}
      <div className={`db-body${phone ? ` only-${side}` : ''}`}>
        {/* ——— Busca ——— */}
        <section className="db-search">
          {(!phone || !leader) && (
          <div className="db-leader">
            {leader ? (
              <>
                <span className="db-leader-img" data-card-id={leader.id}>
                  <CardImg id={leader.id} alt={leader.name} card={leader} />
                </span>
                <div className="db-leader-txt">
                  <span className="muted small">Líder</span>
                  <strong>{leader.name}</strong>
                  <span className="db-dots">
                    {leader.colors.map((c) => (
                      <i key={c} className={`dot c-${c.toLowerCase()}`} title={PT_COLOR[c]} />
                    ))}
                    <span className="muted small">
                      {leader.colors.map((c) => PT_COLOR[c] ?? c).join(' / ')} · vida {leader.cost ?? '?'} · {leader.power}
                    </span>
                  </span>
                </div>
                <button className="small-btn" onClick={() => setFilter({ cat: 'Leader' })}>
                  Trocar líder
                </button>
              </>
            ) : (
              <span className="db-leader-empty">Comece escolhendo o <strong>líder</strong>: clique num líder da lista abaixo.</span>
            )}
          </div>
          )}
          {!phone && meta.length > 0 && (
            <details className="db-meta" open={metaOpen} onToggle={(e) => setMetaOpen((e.target as HTMLDetailsElement).open)}>
              <summary>
                Mais usadas no meta com este líder <span className="muted small">({META.updated.split('-').reverse().join('/')})</span>
              </summary>
              {metaList}
            </details>
          )}

          <div className="db-qrow">
          <input className="db-q" value={q} placeholder="Buscar por nome, código (OP01-016) ou tipo…" onChange={(e) => {
              setQ(e.target.value)
              setShown(80)
            }} />
            {phone && (
              <button className={activeFilters ? 'on' : ''} onClick={() => setPanel('filters')}>
                <Icon name="filter" size={17} /> Filtros{activeFilters ? ` (${activeFilters})` : ''}
              </button>
            )}
          </div>
          {!phone && filters}
            <div className="db-frow db-fsum">
              <span className="muted small">{all ? `${results.length} cartas` : 'Carregando cartas…'}</span>
              {(activeFilters > 0 || q) && (
                <button
                  className="link-btn"
                  onClick={() => {
                    setQ('')
                    setFilter({ ...NO_FILTERS, leaderColors: f.leaderColors, cat: leader ? '' : 'Leader' })
                  }}
                >
                  Limpar filtros{activeFilters ? ` (${activeFilters})` : ''}
                </button>
              )}
              <span className="muted small db-tip">{touch ? 'Toque adiciona · o botão − tira' : 'Clique adiciona · botão direito tira'}</span>
            </div>

          <div className="db-results">
            {results.slice(0, shown).map((c) => {
              const n = c.category === 'Leader' ? (draft.leader === c.id ? 1 : 0) : (draft.cards[c.id] ?? 0)
              const bad = cardIssue(c.id, format)
              return (
                <div key={c.id} className="db-cell">
                <button
                  data-card-id={c.id}
                  className={`db-card ${n ? 'in' : ''} ${bad ? 'illegal' : ''}`}
                  onClick={() => add(c)}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    add(c, -1)
                  }}
                  title={`${c.name} · ${c.id}${c.category === 'Leader' ? ' (clique para usar como líder)' : ''}${bad ? ` · ${bad}` : ''}`}
                >
                  <CardImg id={c.id} alt={c.name} card={c} />
                  {bad && <span className="db-ban">{bad === 'Proibida' ? 'Proibida' : 'Rotacionou'}</span>}
                  {n > 0 && <span className="db-n">{c.category === 'Leader' ? 'Líder' : `×${n}`}</span>}
                  <span className="db-cap">{c.name}</span>
                </button>
                {touch && n > 0 && c.category !== 'Leader' && (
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
            {all && !results.length && <p className="muted">Nenhuma carta com esses filtros.</p>}
          </div>
        </section>

        {/* ——— Deck ——— */}
        <section className="db-deck">
          <div className="db-stats">
            <div className="st-block">
              <span className="st-title">Curva de custo · média {avgCost.toFixed(1)}</span>
              <div className="st-curve">
                {curve.map((n, k) => (
                  <div key={k} className="st-bar" title={`Custo ${k === 10 ? '10+' : k}: ${n} cartas`}>
                    <span className="st-n">{n || ''}</span>
                    <i style={{ height: `${(n / curveMax) * 100}%` }} />
                    <span className="st-k">{k === 10 ? '10+' : k}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="st-block">
              <span className="st-title">Tipos de carta</span>
              {groups.map((g) => (
                <span key={g.cat} className="st-line">
                  <b>{g.items.reduce((t, e) => t + e.n, 0)}</b> {PT_CAT[g.cat]}
                </span>
              ))}
            </div>
            <div className="st-block">
              <span className="st-title">Counter</span>
              <span className="st-line">
                <b>{counters.c1000}</b> +1000
              </span>
              <span className="st-line">
                <b>{counters.c2000}</b> +2000
              </span>
              <span className="st-line">
                <b>{size - counters.c1000 - counters.c2000}</b> sem
              </span>
            </div>
            <div className="st-block">
              <span className="st-title">Cores</span>
              {colorCount.map(([c, n]) => (
                <span key={c} className="st-line">
                  <i className={`dot c-${c.toLowerCase()}`} /> <b>{n}</b> {PT_COLOR[c]}
                </span>
              ))}
            </div>
            <div className="st-block">
              <span className="st-title">Tipos mais usados</span>
              {topTypes.map(([t, n]) => (
                <span key={t} className="st-line" title={t}>
                  <b>{n}</b> {t}
                </span>
              ))}
            </div>
          </div>
          {problems.length > 1 && (
            <ul className="db-problems">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}

          <div className="db-groups">
            <div className="db-group">
              <span className="db-gtitle">Líder</span>
              <div className="db-gcards">
                {leader ? (
                  <div className={`db-dcard leader ${cardIssue(leader.id, format) ? 'warn' : ''}`} data-card-id={leader.id}>
                    <CardImg id={leader.id} alt={leader.name} card={leader} />
                    {cardIssue(leader.id, format) && <span className="db-ban">{cardIssue(leader.id, format) === 'Proibida' ? 'Proibida' : 'Rotacionou'}</span>}
                  </div>
                ) : (
                  <div className="db-dcard empty">Sem líder</div>
                )}
              </div>
            </div>
            {groups.map(
              (g) =>
                (g.items.length > 0 || g.cat === 'Character') && (
                  <div key={g.cat} className="db-group">
                    <span className="db-gtitle">
                      {g.label === 'Personagem' ? 'Personagens' : g.label === 'Evento' ? 'Eventos' : 'Estágios'} · {g.items.reduce((t, e) => t + e.n, 0)}
                    </span>
                    <div className="db-gcards">
                      {g.items.map(({ id, n, c }) => (
                        <div key={id} className={`db-dcard ${n > maxCopies(id) || cardIssue(id, format) || (leader && c && !c.colors.some((x) => leader.colors.includes(x))) ? 'warn' : ''}`} data-card-id={id}>
                          {c ? <CardImg id={id} alt={c.name} card={c} /> : <span className="small">{id}</span>}
                          {cardIssue(id, format) && <span className="db-ban">{cardIssue(id, format) === 'Proibida' ? 'Proibida' : 'Rotacionou'}</span>}
                          <span className="db-n">×{n}</span>
                          <span className="db-ctl">
                            <button onClick={() => c && add(c, -1)} title="Tirar 1">
                              −
                            </button>
                            <button onClick={() => c && add(c, 1)} title="Pôr mais 1" disabled={n >= maxCopies(id) || size >= 50}>
                              +
                            </button>
                          </span>
                        </div>
                      ))}
                      {g.cat === 'Character' && !g.items.length && <span className="muted small db-hint">{phone ? 'Toque em “Cartas” para escolher.' : 'Clique nas cartas da esquerda para adicionar.'}</span>}
                    </div>
                  </div>
                ),
            )}
          </div>
          {size > 0 && (
            <button className="link-btn db-clear" onClick={clearAll}>
              Tirar todas as cartas
            </button>
          )}
        </section>
      </div>
    </div>
  )
}
