import { useState } from 'react'
import { has } from '../../games'
import { ONE_PIECE } from '../../games/current'
import { LOCALE } from '../../i18n'
import { CardImg } from '../../shared/CardImg'
import { Icon } from '../../shared/Icon'
import { Tabs } from '../../shared/Tabs'
import type { Card } from './cards'
import type { Deck } from './decks'
import { bestVersion, diffLists, listId, MIN_GAMES, score, type Change, type Kind, type Version } from './versions'
import { DIGITAL_ON } from '../../shared/digital'
import './versions.css'

const KINDS: { id: Kind; label: string }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'online', label: 'Online' },
  { id: 'robo', label: 'Contra o robô' },
]

/** Versões de um deck salvo: quanto cada uma ganhou, o que mudou entre elas e voltar para uma antiga. */
export function DeckVersions({ deck, byId, onOpen }: { deck: Deck; byId: Map<string, Card>; onOpen: (v: Version, n: number) => void }) {
  const scored = has('deckScore')
  const [kind, setKind] = useState<Kind>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [otherId, setOtherId] = useState<string | null>(null)
  const list = deck.versions ?? []
  const current = listId(deck)
  const withBot = list.some((v) => score(v, 'robo').games > 0)
  const num = (id: string) => list.findIndex((v) => v.id === id) + 1
  const day = (v: Version) => new Date(v.at).toLocaleDateString(LOCALE)
  const best = bestVersion(list, kind)
  const rate = (v: Version) => {
    const s = score(v, kind)
    return s.games ? `${Math.round((s.wins / s.games) * 100)}%` : '—'
  }
  const cards = (title: string, items: Change[], cls: string) =>
    items.length > 0 && (
      <div className={`dv-side ${cls}`}>
        <b>{title}</b>
        <div className="dv-cards">
          {items.map(({ id, n }) => {
            const c = byId.get(id)
            return (
              <span key={id} className="dv-card" data-card-id={id} title={c?.name ?? id}>
                <CardImg id={id} alt={c?.name ?? id} card={c} />
                <span className="db-n">{cls === 'in' ? `+${n}` : `−${n}`}</span>
              </span>
            )
          })}
        </div>
      </div>
    )

  return (
    <>
      {/* Robô só tem no One Piece. */}
      {ONE_PIECE && <Tabs value={kind} onChange={setKind} items={DIGITAL_ON || withBot ? KINDS : KINDS.filter((k) => k.id !== 'robo')} />}
      {!scored ? (
        <p className="muted small">Cada vez que você muda as cartas e clica em Salvar, a lista anterior fica guardada aqui.</p>
      ) : list.length < 2 ? (
        <p className="muted small">Cada vez que você muda as cartas e clica em Salvar, a lista anterior fica guardada aqui, com as vitórias dela.</p>
      ) : best.state === 'few' ? (
        <p className="muted small">{`Para saber qual ganha mais, jogue pelo menos ${MIN_GAMES} partidas com duas versões.`}</p>
      ) : (
        <p className="dv-best">
          <Icon name="trophy" size={17} />{' '}
          <span>
            {best.state === 'best' ? `A versão ${num(best.ids[0])} é a que mais ganha.` : `Empate no topo: versões ${best.ids.map(num).join(', ')}.`}
            {best.shaky && <small className="muted"> Com menos de 10 partidas, a taxa ainda muda bastante a cada jogo.</small>}
          </span>
        </p>
      )}
      <div className="dv-list">
        {[...list].reverse().map((v) => {
          const n = num(v.id)
          const s = score(v, kind)
          const open = openId === v.id
          const others = list.filter((x) => x.id !== v.id)
          // Começa comparando com a anterior; a primeira, com a seguinte.
          const other = others.find((x) => x.id === otherId) ?? list[n - 2] ?? list[n]
          const d = open && other ? diffLists(other, v) : null
          return (
            <div key={v.id} className="dv-row">
              <button
                className="dv-head"
                aria-expanded={open}
                disabled={!others.length}
                onClick={() => {
                  setOpenId(open ? null : v.id)
                  setOtherId(null)
                }}
              >
                <span className="dv-name">
                  <span>
                    <strong>{`Versão ${n}`}</strong> {v.id === current && <span className="dv-tag">Em uso</span>}
                  </span>
                  <small className="muted">{day(v)}</small>
                </span>
                {scored ? (
                  <>
                    <span className="dv-rate">
                      <b>{rate(v)}</b>
                      <small className="muted">{s.games ? `Venceu ${s.wins} de ${s.games}` : 'Sem partidas'}</small>
                    </span>
                    <span className="stats-bar">{s.games > 0 && <span style={{ width: rate(v) }} className={s.wins >= s.losses ? 'good' : 'bad'} />}</span>
                  </>
                ) : (
                  <>
                    <span />
                    <span />
                  </>
                )}
                {others.length > 0 && <Icon name={open ? 'up' : 'down'} size={16} />}
              </button>
              {d && other && (
                <div className="dv-diff">
                  <label>
                    Comparar com
                    <select value={other.id} onChange={(e) => setOtherId(e.target.value)}>
                      {others.map((x) => (
                        <option key={x.id} value={x.id}>
                          {scored ? `Versão ${num(x.id)} · ${day(x)} · ${rate(x)}` : `Versão ${num(x.id)} · ${day(x)}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  {d.leader && <p className="small">{`Líder: ${byId.get(other.leader ?? '')?.name ?? '?'} → ${byId.get(v.leader ?? '')?.name ?? '?'}`}</p>}
                  {cards(`A mais na versão ${n}`, d.added, 'in')}
                  {cards(`A mais na versão ${num(other.id)}`, d.removed, 'out')}
                  {v.id !== current && (
                    <button className="small-btn" onClick={() => onOpen(v, n)}>
                      <Icon name="undo" size={16} /> Voltar para esta versão
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {scored && (
        <p className="muted small">
          {DIGITAL_ON && ONE_PIECE
            ? 'Contam as partidas terminadas online e contra o robô. As de antes de o app guardar versões não entram. Trocar só a arte da carta não cria versão.'
            : ONE_PIECE
              ? 'Contam as partidas que chegaram ao fim. As de antes de o app guardar versões não entram. Trocar só a arte da carta não cria versão.'
              : 'Contam as partidas que chegaram ao fim.'}
        </p>
      )}
    </>
  )
}
