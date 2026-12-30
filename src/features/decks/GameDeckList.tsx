import { G } from '../../games'
import type { DeckList, GameData } from '../../games/types'
import { CardImg } from '../../shared/CardImg'
import { Tabs } from '../../shared/Tabs'
import { usePhone } from '../../shared/usePhone'
import type { Card } from './cards'
import { partCards, partSize } from './deckParts'
import { shortIssue } from './gameFilter'

type Props = {
  deck: DeckList
  data: GameData | undefined
  byId: Map<string, Card>
  format: string
  problems: string[]
  part: string
  onPart: (id: string) => void
  onAdd: (id: string, n: 1 | -1) => void
  onClear: () => void
}
type Entry = { id: string; n: number; c?: Card }
const count = (l: Entry[], test: (c: Card) => boolean = () => true) => l.reduce((t, e) => t + (!e.c || test(e.c) ? e.n : 0), 0)

/** O deck aberto: números, problemas e as cartas de cada parte, agrupadas. */
export function GameDeckList({ deck, data, byId, format, problems, part, onPart, onAdd, onClear }: Props) {
  const phone = usePhone()
  const kind = (c?: Card) => data?.categories.findIndex(([v]) => v === c?.category) ?? 0
  const entries: Entry[] = Object.entries(partCards(deck, part, G))
    .map(([id, n]) => ({ id, n, c: byId.get(id) }))
    .sort((a, b) => kind(a.c) - kind(b.c) || (a.c?.cost ?? 0) - (b.c?.cost ?? 0) || b.n - a.n || (a.c?.name ?? a.id).localeCompare(b.c?.name ?? b.id))
  const groups = new Map<string, Entry[]>()
  for (const e of entries) {
    const g = e.c && data ? data.group(e.c) : 'Outras'
    groups.set(g, [...(groups.get(g) ?? []), e])
  }
  const colors = data?.colors.list.map(([c, label, css]) => ({ c, label, css, n: count(entries, (x) => x.colors.includes(c)) })).filter((x) => x.n) ?? []
  // Curva de custo só nos jogos em que a carta tem custo.
  const costs = entries.filter((e) => e.c?.cost != null)
  const curve = Array.from({ length: 11 }, (_, k) => costs.reduce((t, e) => t + (Math.min(e.c!.cost!, 10) === k ? e.n : 0), 0))
  const top = Math.max(1, ...curve)
  return (
    <section className="db-deck">
      <div className="db-stats">
        {costs.length > 0 && (
          <div className="st-block">
            <span className="st-title">{data?.curve?.title ?? 'Curva de custo'}</span>
            <div className="st-curve">
              {curve.map((n, k) => (
                <div key={k} className="st-bar" title={`${data?.curve?.each ?? 'Custo'} ${k === 10 ? '10+' : k}: ${n} cartas`}>
                  <span className="st-n">{n || ''}</span>
                  <i style={{ height: `${(n / top) * 100}%` }} />
                  <span className="st-k">{k === 10 ? '10+' : k}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="st-block">
          <span className="st-title">No deck</span>
          {data?.stats(deck, byId).map(([label, value]) => (
            <span key={label} className="st-line">
              <b>{value}</b> {label}
            </span>
          ))}
        </div>
        {colors.length > 0 && (
          <div className="st-block">
            <span className="st-title">{data?.colors.label}</span>
            {colors.map((x) => (
              <span key={x.c} className="st-line">
                <i className="dot" style={{ background: x.css }} /> <b>{x.n}</b> {x.label}
              </span>
            ))}
          </div>
        )}
      </div>
      {problems.length > 1 && (
        <ul className="db-problems">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {G.parts.length > 1 && <Tabs className="gd-parts" value={part} onChange={onPart} items={G.parts.map((p) => ({ id: p.id, label: `${p.label} (${partSize(deck, p.id, G)})` }))} />}
      <div className="db-groups">
        {[...groups].map(([label, items]) => (
          <div key={label} className="db-group">
            <span className="db-gtitle">
              {label} · {count(items)}
            </span>
            <div className="db-gcards">
              {items.map(({ id, n, c }) => {
                const bad = c && data?.cardIssue(c, format)
                const room = c && data ? data.room(deck, c, byId, format) : 0
                // Deck cheio também deixa `room` negativo: a carta só está sobrando quando o limite é o dela.
                const over = room < 0 && room < G.parts.reduce((t, p) => t + p.max, 0) - G.parts.reduce((t, p) => t + partSize(deck, p.id, G), 0)
                return (
                  <div key={id} className={`db-dcard ${over || bad ? 'warn' : ''}`} data-card-id={id}>
                    {c ? <CardImg id={id} alt={c.name} card={c} /> : <span className="small">{id}</span>}
                    {bad && <span className="db-ban" title={bad}>{shortIssue(bad)}</span>}
                    <span className="db-n">×{n}</span>
                    <span className="db-ctl">
                      <button onClick={() => onAdd(id, -1)} title="Tirar 1" aria-label={`Tirar 1 ${c?.name ?? id}`}>
                        −
                      </button>
                      <button onClick={() => onAdd(id, 1)} title="Pôr mais 1" aria-label={`Pôr mais 1 ${c?.name ?? id}`} disabled={room <= 0}>
                        +
                      </button>
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
        {!entries.length && <span className="muted small db-hint">{phone ? 'Toque em “Cartas” para escolher.' : 'Clique nas cartas da esquerda para adicionar.'}</span>}
      </div>
      {entries.length > 0 && (
        <button className="link-btn db-clear" onClick={onClear}>
          Tirar todas as cartas
        </button>
      )}
    </section>
  )
}
