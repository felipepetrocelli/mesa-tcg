import type { ReactNode } from 'react'
import type { Filter, GameData } from '../../games/types'
import type { CardFilter } from './gameFilter'
import type { GameSet } from './useGameCards'

type Props = { data: GameData; filters: Filter[]; sets: GameSet[]; f: CardFilter; set: (p: Partial<CardFilter>) => void; /** Caixas de marcar da tela ("Só as que tenho"…). */ children?: ReactNode }

/** Filtros de cartas do jogo escolhido: tipo, cor, coleção e o que mais o jogo tiver. */
export function GameFilters({ data, filters, sets, f, set, children }: Props) {
  return (
    <div className="db-filters">
      <div className="db-frow">
        {data.categories.map(([c, label]) => (
          <button key={c} className={`chip ${f.cat === c ? 'on' : ''}`} aria-pressed={f.cat === c} onClick={() => set({ cat: f.cat === c ? '' : c })}>
            {label}
          </button>
        ))}
      </div>
      <div className="db-frow" role="group" aria-label={data.colors.label}>
        {data.colors.list.map(([c, label, css]) => {
          const on = f.colors.includes(c)
          return (
            <button key={c} className={`chip color ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set({ colors: on ? f.colors.filter((x) => x !== c) : [...f.colors, c] })}>
              <i className="dot" style={{ background: css }} />
              {label}
            </button>
          )
        })}
      </div>
      <div className="db-frow gf-selects">
        <select value={f.set} aria-label="Coleção" onChange={(e) => set({ set: e.target.value })}>
          <option value="">Todas as coleções</option>
          {sets.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </select>
        {filters.map((x) => (
          <select key={x.id} value={f.more[x.id] ?? ''} aria-label={x.label} onChange={(e) => set({ more: { ...f.more, [x.id]: e.target.value } })}>
            <option value="">{x.label}</option>
            {x.options.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        ))}
      </div>
      {children && <div className="db-frow">{children}</div>}
    </div>
  )
}
