import { useEffect, useMemo, useState } from 'react'
import { GAME } from '../../games/current'
import { CardImg } from '../../shared/CardImg'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { usePhone } from '../../shared/usePhone'
import { useWindow } from '../../shared/windows'
import { allCards, decksOf } from './deckParts'
import type { Deck } from './decks'
import { countFilters, matches, NO_FILTER, type CardFilter } from './gameFilter'
import { GameFilters } from './GameFilters'
import { gameSets, markSeen } from './newCards'
import { useGameCards } from './useGameCards'
import './game-deck.css'

/** Cartas da coleção mais nova (ou da escolhida) nos jogos do registro. */
export function GameNewCards({ initialSet, decks, onClose }: { initialSet: string; decks: Deck[]; onClose: () => void }) {
  const { g, err } = useGameCards()
  const [f, setF] = useState<CardFilter>({ ...NO_FILTER, set: initialSet })
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  useWindow(onClose)

  const sets = useMemo(() => (g ? gameSets(g) : []), [g])
  const filters = useMemo(() => (g ? g.data.filters(g.all) : []), [g])
  const set = sets.find((s) => s.code === f.set) ?? sets[0]
  useEffect(() => {
    if (set) markSeen([set])
  }, [set])

  const now = { ...f, set: set?.code ?? '' }
  const found = g && set ? set.cards.filter((c) => matches(c, now, g.data, filters)) : []
  const mine = useMemo(() => decksOf(decks, GAME).map((d) => new Set(Object.keys(allCards(d)).map((id) => g?.byId.get(id)?.same ?? id))), [decks, g])

  const active = countFilters({ ...f, set: '' })
  const box = g && <GameFilters data={g.data} filters={filters} sets={g.sets} f={now} set={(p) => setF((x) => ({ ...x, ...p }))} />

  return (
    <div className="db col new">
      <header className="db-head">
        <h2>
          <Icon name="spark" /> Cartas novas
        </h2>
        <span className="spacer" />
        <button className="dialog-x" onClick={onClose} title="Fechar" aria-label="Fechar">
          <Icon name="close" />
        </button>
      </header>
      {err && <div className="error">{err}</div>}
      {phone ? (
        <button className={`chip ${active ? 'on' : ''}`} onClick={() => setOpen(true)}>
          <Icon name="filter" size={15} /> Filtros{active ? ` (${active})` : ''}
        </button>
      ) : (
        box
      )}
      {open && (
        <Dialog className="db-pop" title="Filtros" icon="filter" onClose={() => setOpen(false)}>
          {box}
          <button className="primary" onClick={() => setOpen(false)}>
            {`Ver ${found.length} cartas`}
          </button>
        </Dialog>
      )}
      {g && <strong>{g.sets.find((s) => s.code === now.set)?.name}</strong>}
      <p className="muted small col-sum">{!g ? !err && 'Carregando cartas…' : `${found.length} cartas. Passe o mouse (no celular, segure) para ler. O número verde mostra em quantos decks seus a carta já está.`}</p>
      <div className="db-results col-grid">
        {found.map((c) => {
          const n = mine.filter((s) => s.has(c.same ?? c.id)).length
          return (
            <div key={c.id} className="new-card" data-card-id={c.id}>
              <CardImg id={c.id} alt={c.name} card={c} />
              {n > 0 && <span className="new-n">{n === 1 ? '1 deck' : `${n} decks`}</span>}
              <span className="db-cap" title={c.name}>
                {g!.data.tag(c)} · {c.name}
              </span>
            </div>
          )
        })}
        {g && !found.length && <p className="muted db-more">Nenhuma carta com esses filtros.</p>}
      </div>
    </div>
  )
}
