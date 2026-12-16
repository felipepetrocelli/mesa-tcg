import { useEffect, useMemo, useState } from 'react'
import type React from 'react'
import { loadCatalog, searchCards, type Card } from '../lib/cards'
import { deckSize, deckToCode, deckToText, importDeck, type Deck } from '../lib/decks'
import { readQrFromImage } from '../lib/qr'
import { CardImg } from './CardImg'

type Props = {
  decks: Deck[]
  presets?: Deck[]
  onSave: (decks: Deck[]) => void
  onClose: () => void
  account?: React.ReactNode
}

const empty = (): Deck => ({ name: 'Novo deck', leader: null, cards: {}, updated: Date.now() })

export function DeckBuilder({ decks, presets = [], onSave, onClose, account }: Props) {
  const [all, setAll] = useState<Card[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [editIdx, setEditIdx] = useState<number | null>(decks.length ? 0 : null)
  const [draft, setDraft] = useState<Deck>(() => (decks[0] ? structuredClone(decks[0]) : empty()))
  const [q, setQ] = useState('')
  const [importText, setImportText] = useState('')
  const [importMsg, setImportMsg] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [presetIdx, setPresetIdx] = useState<number | null>(null)

  useEffect(() => {
    loadCatalog()
      .then(setAll)
      .catch((e) => setErr(`Não consegui baixar a lista de cartas (${e.message}).`))
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const byId = useMemo(() => new Map((all ?? []).map((c) => [c.id, c])), [all])
  const results = useMemo(() => (all ? searchCards(all, q, 60) : []), [all, q])
  const leader = draft.leader ? byId.get(draft.leader) : undefined

  const change = (d: Deck) => {
    setDraft(d)
    setDirty(true)
  }
  const add = (c: Card, n = 1) => {
    if (c.category === 'Leader') return change({ ...draft, leader: c.id })
    const cur = draft.cards[c.id] ?? 0
    const next = { ...draft.cards, [c.id]: Math.max(0, cur + n) }
    if (!next[c.id]) delete next[c.id]
    change({ ...draft, cards: next })
  }

  const open = (i: number | null) => {
    setPresetIdx(null)
    setEditIdx(i)
    setDraft(i == null ? empty() : structuredClone(decks[i]))
    setDirty(false)
    setImportMsg(null)
  }
  // Deck pronto: abre uma cópia; salvar cria um deck novo nos decks do jogador.
  const openPreset = (i: number) => {
    const p = presets[i]
    setEditIdx(null)
    setPresetIdx(i)
    setDraft({ name: `${p.name} (minha cópia)`, leader: p.leader, cards: { ...p.cards }, updated: Date.now() })
    setDirty(true)
    setImportMsg(null)
  }
  const save = () => {
    const d = { ...draft, name: draft.name.trim() || 'Sem nome', updated: Date.now() }
    const list = decks.slice()
    if (editIdx == null) {
      list.unshift(d)
      setEditIdx(0)
    } else list[editIdx] = d
    onSave(list)
    setDraft(d)
    setDirty(false)
    setPresetIdx(null)
  }
  const remove = () => {
    if (editIdx == null) return
    if (!confirm(`Apagar o deck "${decks[editIdx].name}"?`)) return
    const list = decks.filter((_, i) => i !== editIdx)
    onSave(list)
    open(list.length ? 0 : null)
  }
  const doImport = (text = importText) => {
    if (!all) return
    const { deck, unknown, fromCode } = importDeck(text, byId)
    const n = deckSize(deck)
    if (!n && !deck.leader) {
      setImportMsg('Não achei cartas. Cole um código de deck, um link de deck ou uma lista com linhas como "4xOP01-016".')
      return
    }
    // Importar em um deck vazio cria um deck novo com o nome do líder.
    const leaderName = deck.leader ? byId.get(deck.leader)?.name : undefined
    const name = deckSize(draft) === 0 && !draft.leader && leaderName ? leaderName : draft.name
    change({ ...draft, name, leader: deck.leader ?? draft.leader, cards: deck.cards })
    setImportMsg(
      `Importado${fromCode ? ' do código' : ''}: ${n} cartas${deck.leader ? ' + líder' : ''}. Clique em Salvar.${unknown.length ? ` Não reconheci: ${unknown.join(', ')}` : ''}`,
    )
    setImportText('')
  }
  const importImage = async (file: Blob) => {
    setImportMsg('Lendo o QR code da imagem…')
    try {
      const data = await readQrFromImage(file)
      if (!data) return setImportMsg('Não achei um QR code de deck nessa imagem. Use a imagem de compartilhar deck (com o QR code) ou cole o código.')
      doImport(data)
    } catch (e) {
      setImportMsg(`Não consegui abrir a imagem (${(e as Error).message}).`)
    }
  }
  // Colar imagem (Ctrl+V) em qualquer lugar da janela de decks.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const img = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'))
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

  const size = deckSize(draft)
  const entries = Object.entries(draft.cards)
    .map(([id, n]) => ({ id, n, c: byId.get(id) }))
    .sort((a, b) => (a.c?.cost ?? 99) - (b.c?.cost ?? 99) || a.id.localeCompare(b.id))
  const over4 = entries.filter((e) => e.n > 4).length

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog deck-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <h2>Meus decks</h2>
          <button onClick={onClose}>Fechar</button>
        </div>
        {err && <div className="error">{err}</div>}
        <div className="deck-layout">
          <aside className="deck-list">
            {account}
            <button className="primary" onClick={() => open(null)}>
              + Novo deck
            </button>
            {decks.map((d, i) => (
              <button key={i} className={`deck-item ${i === editIdx ? 'on' : ''}`} onClick={() => open(i)}>
                <strong>{d.name}</strong>
                <span className="muted small">
                  {d.leader ?? 'sem líder'} · {deckSize(d)} cartas
                </span>
              </button>
            ))}
            {presets.length > 0 && (
              <>
                <div className="deck-list-sep">Decks prontos</div>
                {presets.map((d, i) => (
                  <button key={`p${i}`} className={`deck-item preset ${i === presetIdx ? 'on' : ''}`} onClick={() => openPreset(i)}>
                    <strong>{d.name}</strong>
                    <span className="muted small">
                      {d.leader} · {deckSize(d)} cartas
                    </span>
                  </button>
                ))}
              </>
            )}
          </aside>

          <section className="deck-edit">
            <div className="row">
              <input className="deck-name" value={draft.name} onChange={(e) => change({ ...draft, name: e.target.value })} maxLength={40} />
              <span className={`deck-count ${size === 50 ? 'ok' : ''}`}>{size}/50</span>
              <button className="primary" onClick={save} disabled={!dirty}>
                {presetIdx != null ? 'Salvar nos meus decks' : 'Salvar'}
              </button>
              {editIdx != null && <button onClick={remove}>Apagar</button>}
            </div>
            {presetIdx != null && (
              <p className="muted small preset-note">
                Deck pronto: você pode jogar com ele direto (escolha em "Deck que vou usar") ou editar aqui e clicar em "Salvar nos meus decks" para guardar uma cópia sua.
              </p>
            )}
            {(over4 > 0 || !draft.leader) && (
              <p className="muted small">
                {!draft.leader && 'Falta escolher o líder (busque e clique nele). '}
                {over4 > 0 && 'Tem carta com mais de 4 cópias. '}
              </p>
            )}

            <div className="deck-cols">
              <div className="deck-cards">
                <div className="deck-leader" data-card-id={leader?.id}>
                  {leader ? (
                    <>
                      <CardImg id={leader.id} alt={leader.name} card={leader} className="dc-img" />
                      <div>
                        <div className="muted small">Líder</div>
                        <strong>{leader.name}</strong>
                        <div className="muted small">Vida {leader.cost ?? '?'}</div>
                      </div>
                    </>
                  ) : (
                    <span className="muted">Sem líder</span>
                  )}
                </div>
                {entries.map(({ id, n, c }) => (
                  <div key={id} className="deck-row" data-card-id={id}>
                    <span className="dr-n">{n}x</span>
                    <span className="dr-name">
                      {c?.name ?? id} <span className="muted small">{id}</span>
                    </span>
                    {c && <span className="muted small">{c.cost ?? ''}</span>}
                    <button className="step" onClick={() => c && add(c, -1)}>
                      −
                    </button>
                    <button className="step" onClick={() => c && add(c, 1)}>
                      +
                    </button>
                  </div>
                ))}
                <details className="deck-import" open={size === 0 && !draft.leader}>
                  <summary>Importar / Exportar</summary>
                  <div className="ie-label">Código do deck</div>
                  <div className="row">
                    <input readOnly className="ie-code" value={size || draft.leader ? deckToCode(draft) : ''} onFocus={(e) => e.target.select()} />
                    <button className="small-btn" disabled={!size && !draft.leader} onClick={() => copy('code', deckToCode(draft))}>
                      {copied === 'code' ? 'Copiado!' : 'Copiar'}
                    </button>
                    <button className="small-btn" disabled={!size && !draft.leader} onClick={() => copy('list', deckToText(draft))}>
                      {copied === 'list' ? 'Copiado!' : 'Copiar lista'}
                    </button>
                  </div>
                  <p className="muted small">O código e a lista também funcionam no OPlayTCG.</p>
                  <div className="ie-label">Importar</div>
                  <textarea
                    value={importText}
                    rows={5}
                    placeholder={'Cole um código de deck, um link de deck ou uma lista (ex.: 4xOP13-086)…\nOu cole/abra a imagem do deck com QR code.'}
                    onChange={(e) => setImportText(e.target.value)}
                  />
                  <div className="row">
                    <button onClick={() => doImport()} disabled={!all || !importText.trim()}>
                      Carregar deck
                    </button>
                    <label className="file-btn">
                      Abrir imagem do deck
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) void importImage(f)
                          e.target.value = ''
                        }}
                      />
                    </label>
                  </div>
                </details>
                {importMsg && <p className="muted small import-msg">{importMsg}</p>}
              </div>

              <div className="deck-search">
                <input value={q} placeholder="Buscar carta por nome, código (OP01-016) ou tipo" onChange={(e) => setQ(e.target.value)} />
                {!all && !err && <p className="muted small">Carregando cartas…</p>}
                <div className="deck-results">
                  {results.map((c) => (
                    <button key={c.id} data-card-id={c.id} className="result" onClick={() => add(c)} title={`Adicionar ${c.name}`}>
                      <CardImg id={c.id} alt={c.name} card={c} />
                      <span className="small">
                        {c.name}
                        <br />
                        <span className="muted">
                          {c.id}
                          {draft.cards[c.id] ? ` · ${draft.cards[c.id]}x` : ''}
                          {draft.leader === c.id ? ' · líder' : ''}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
