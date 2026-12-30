import { Dialog } from '../../shared/Dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cardTag, loadCatalog, searchCards, type Card } from '../decks/cards'
import { G } from '../../games'
import { ONE_PIECE } from '../../games/current'
import { CardImg } from '../../shared/CardImg'

type Props = {
  crop: string
  onChoose: (c: Card) => void
  /** É um DON!! ou não é carta: não ler mais. */
  onIgnore: () => void
  onClose: () => void
}

export function IdentifyDialog({ crop, onChoose, onIgnore, onClose }: Props) {
  const [all, setAll] = useState<Card[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    loadCatalog()
      .then(setAll)
      .catch((e) => setErr(`Não consegui baixar a lista de cartas (${e.message}). Confira a internet.`))
    input.current?.focus()
  }, [])

  const results = useMemo(() => (all ? searchCards(all, q) : []), [all, q])

  return (
    <Dialog icon="search" title="Identificar carta" onClose={onClose}>
        <div className="identify">
          <div className="crop">
            <img src={crop} alt="Recorte do vídeo" />
            <p className="muted small">Recorte do vídeo</p>
            <button className="ignore" onClick={onIgnore}>{ONE_PIECE ? 'É DON!! ou não é carta' : 'Não é carta ou está virada'}</button>
            <p className="muted small">O app para de ler essa imagem na mesa.</p>
          </div>
          <div className="search">
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && results[0] && onChoose(results[0])}
              placeholder={ONE_PIECE ? 'Nome ou código (ex.: Chopper, OP01-016)' : G.id === 'pokemon' ? 'Nome ou código (ex.: Pikachu, SVI 181)' : 'Nome da carta'}
            />
            {err && <div className="error">{err}</div>}
            {!all && !err && <p className="muted">Carregando cartas…</p>}
            {all && q && results.length === 0 && <p className="muted">Nenhuma carta encontrada.</p>}
            {all && !q && <p className="muted small">{all.length} cartas disponíveis. Digite o nome ou o código impresso no canto da carta.</p>}
            <div className="results">
              {results.map((c) => (
                <button key={c.id} data-card-id={c.id} className="result" onClick={() => onChoose(c)} title={`${c.name} · ${cardTag(c.id, c)}`}>
                  <CardImg id={c.id} alt={c.name} card={c} />
                  <span className="r-name">{c.name}</span>
                  <span className="r-id">
                    {cardTag(c.id, c)}
                    {c.id !== c.baseId ? ' (arte alt.)' : ''}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
    </Dialog>
  )
}
