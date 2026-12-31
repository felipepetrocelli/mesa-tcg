import { useState } from 'react'
import { G } from '../../games'
import type { DeckList, ImportResult } from '../../games/types'
import { CopyButton } from '../../shared/CopyButton'
import { partSize } from './deckParts'
import type { GameCards } from './useGameCards'

/** Colar uma lista de deck ou copiar a do deck aberto. */
export function GameImport({ deck, g, onImport }: { deck: DeckList; g: GameCards | null; onImport: (d: ImportResult['deck']) => void }) {
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const size = (d: DeckList) => G.parts.reduce((t, p) => t + partSize(d, p.id, G), d.leader && !G.lead.inside ? 1 : 0)
  const list = g && size(deck) ? g.data.toText(deck, g.byId) : ''
  const load = () => {
    if (!g) return
    if (/^https?:\/\/\S+$/.test(text.trim())) return setMsg('Aqui ainda não dá para abrir links. Copie a lista do site e cole o texto.')
    const { deck: d, unknown, guessed } = g.data.parse(text, g.byId)
    const n = size(d)
    if (!n && !d.leader) return setMsg(`Não achei cartas. Use uma carta por linha, como "${g.data.importHint}".`)
    onImport(d)
    setText('')
    setMsg(`Importado: ${n} cartas. Clique em Salvar.${unknown.length ? ` Não reconheci: ${unknown.join(', ')}.` : ''}${guessed.length ? ` Pelo nome, escolhi: ${guessed.join('; ')} (confira).` : ''}`)
  }
  return (
    <>
      <div className="ie-label">Lista do deck</div>
      {list ? (
        <>
          <textarea readOnly rows={6} value={list} aria-label="Lista do deck" onFocus={(e) => e.target.select()} />
          <div className="row">
            <CopyButton key={list} text={list} label="Copiar lista" className="small-btn" />
          </div>
        </>
      ) : (
        <p className="muted small">Este deck ainda está vazio.</p>
      )}
      <div className="ie-label">Importar</div>
      <textarea value={text} rows={5} aria-label="Lista para importar" placeholder={`Cole a lista do deck, uma carta por linha:\n${g?.data.importHint ?? ''}`} onChange={(e) => setText(e.target.value)} />
      <div className="row">
        <button className="primary" onClick={load} disabled={!g || !text.trim()}>
          Carregar deck
        </button>
      </div>
      {msg && (
        <p className="muted small import-msg" role="status">
          {msg}
        </p>
      )}
    </>
  )
}
