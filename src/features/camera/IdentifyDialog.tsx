import { useEffect, useMemo, useRef, useState } from 'react'
import { loadCatalog, searchCards, type Card } from '../decks/cards'
import { CardImg } from '../../shared/CardImg'

type Props = {
  crop: string
  onChoose: (c: Card) => void
  onClose: () => void
}

export function IdentifyDialog({ crop, onChoose, onClose }: Props) {
  const [all, setAll] = useState<Card[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadCatalog()
      .then(setAll)
      .catch((e) => setErr(`Não consegui baixar a lista de cartas (${e.message}). Confira a internet.`))
    input.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const results = useMemo(() => (all ? searchCards(all, q) : []), [all, q])

  return (
    <div className="overlay" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <h2>Identificar carta</h2>
          <button onClick={onClose}>Fechar</button>
        </div>
        <div className="identify">
          <div className="crop">
            <img src={crop} alt="Recorte do vídeo" />
            <p className="muted small">Recorte do vídeo do oponente</p>
          </div>
          <div className="search">
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && results[0] && onChoose(results[0])}
              placeholder="Nome ou código (ex.: Chopper, OP01-016)"
            />
            {err && <div className="error">{err}</div>}
            {!all && !err && <p className="muted">Carregando cartas…</p>}
            {all && q && results.length === 0 && <p className="muted">Nenhuma carta encontrada.</p>}
            {all && !q && <p className="muted small">{all.length} cartas disponíveis. Digite o nome ou o código impresso no canto da carta.</p>}
            <div className="results">
              {results.map((c) => (
                <button key={c.id} data-card-id={c.id} className="result" onClick={() => onChoose(c)} title={`${c.name} · ${c.id}`}>
                  <CardImg id={c.id} alt={c.name} card={c} />
                  <span className="r-name">{c.name}</span>
                  <span className="r-id">
                    {c.id}
                    {c.id !== c.baseId ? ' (arte alt.)' : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
