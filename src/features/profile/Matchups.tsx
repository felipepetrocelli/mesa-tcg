import { useEffect, useMemo, useState } from 'react'
import { bestAndWorst, foesOf, myLeaders, type MatchupRow } from '../../../shared/matchups'
import { MIN_FOE, rateOf, type Foe } from '../../../shared/meta'
import { pick } from '../../i18n'
import { CardImg } from '../../shared/CardImg'
import { Tabs } from '../../shared/Tabs'
import { call, type Session } from '../account/account'
import { loadCatalog, type Card } from '../decks/cards'
import { NoteButton } from '../notes/NoteButton'
import { loadStats, type StatRow } from './stats'
import { DIGITAL_ON } from '../../shared/digital'
import './matchups.css'

const pct = (f: Foe) => Math.round(rateOf(f) * 100)
/** Arte alternativa é o mesmo Líder. */
const base = (id: string) => id.split('_')[0]
const botRows = (rows: StatRow[]): MatchupRow[] =>
  rows.flatMap((r): MatchupRow[] => (r.kind === 'robo' && !r.sealed && r.leader && r.oppLeader ? [[base(r.leader), base(r.oppLeader), r.result === 'win' ? 1 : 0, r.result === 'win' ? 0 : 1]] : []))

/** Meu perfil: contra quais Líderes eu mais ganho e mais perco. Online vem da conta; contra o robô, deste aparelho. */
export function Matchups({ session }: { session: Session }) {
  const [src, setSrc] = useState<'online' | 'bot'>('online')
  const [online, setOnline] = useState<MatchupRow[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [mine, setMine] = useState('')
  const [all, setAll] = useState(false)
  const bot = useMemo(() => botRows(loadStats()), [])
  const { token } = session
  useEffect(() => {
    let on = true
    call<{ rows: MatchupRow[] }>('/api/matchups', { token }).then(
      (r) => on && setOnline(r.rows),
      (e: Error) => on && setErr(e.message),
    )
    return () => void (on = false)
  }, [token])
  // No modo de cartas físicas a tela inicial ainda não baixou o catálogo.
  const [byId, setById] = useState(new Map<string, Card>())
  useEffect(() => void loadCatalog().then((l) => setById(new Map(l.map((c) => [c.id, c]))), () => {}), [])
  const name = (id: string) => byId.get(id)?.name ?? id

  const rows = src === 'bot' ? bot : online
  const leaders = myLeaders(rows ?? [])
  const foes = foesOf(rows ?? [], mine || undefined)
  const { best, worst } = bestAndWorst(foes)
  const score = (f: Foe) => `${f.wins}–${f.losses}`
  const column = (title: string, list: Foe[], none: string, tone: 'good' | 'bad') => (
    <div className={`mu-col ${tone}`}>
      <h4>{title}</h4>
      {!list.length && <p className="muted small">{none}</p>}
      {list.length > 0 && (
        <ol>
          {list.map((f) => (
            <li key={f.id} data-card-id={f.id}>
              <span className="mu-img">
                <CardImg id={f.id} alt="" card={byId.get(f.id)} />
              </span>
              <span className="mu-who">
                <strong translate="no">{name(f.id)}</strong>
                <span className="muted small" translate="no">{f.id}</span>
              </span>
              <span className="mu-rate">
                <b>{pct(f)}%</b>
                <span className="muted small" title="Vitórias e derrotas">{score(f)}</span>
              </span>
              <NoteButton at={{ foe: f.id, mine }} byId={byId} leaders={leaders} compact />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
  return (
    <section className="matchups">
      <h3>Contra cada Líder</h3>
      <div className="mu-filters">
        {(DIGITAL_ON || bot.length > 0) && (
          <Tabs
            value={src}
            onChange={(s) => (setSrc(s), setMine(''), setAll(false))}
            items={[
              { id: 'online', label: 'Online', icon: 'globe' },
              { id: 'bot', label: 'Contra o robô', icon: 'robot' },
            ]}
          />
        )}
        {leaders.length > 1 && (
          <select value={mine} onChange={(e) => setMine(e.target.value)} aria-label="Meu Líder">
            <option value="">Com todos os meus Líderes</option>
            {leaders.map((id) => (
              <option key={id} value={id} translate="no">
                {name(id)} ({id})
              </option>
            ))}
          </select>
        )}
      </div>
      {src === 'online' && err && <p className="error small">{err}</p>}
      {src === 'online' && !online && !err && <p className="muted small">Carregando…</p>}
      {rows && !foes.length && (
        <p className="muted small">{src === 'bot' ? 'Nenhuma partida contra o robô terminada neste aparelho ainda.' : 'Nenhuma partida online com os dois Líderes ainda. Jogue com login para ver aqui contra quem você vai melhor.'}</p>
      )}
      {foes.length > 0 && (
        <>
          <div className="mu-cols">
            {column('Você mais ganha', best, 'Nenhum Líder por enquanto.', 'good')}
            {column('Você mais perde', worst, 'Nenhum Líder por enquanto.', 'bad')}
          </div>
          <p className="muted small">
            {src === 'bot' ? `Entram aqui os Líderes que você enfrentou pelo menos ${MIN_FOE} vezes. São as partidas deste aparelho.` : `Entram aqui os Líderes que você enfrentou pelo menos ${MIN_FOE} vezes. Só você vê.`}
          </p>
          <button className="small-btn" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Esconder a lista' : `Ver todos os Líderes (${foes.length})`}
          </button>
          {all && (
            <table className="stats-table">
              <thead>
                <tr>
                  <th>Contra</th>
                  <th>{pick('V', 'W')}</th>
                  <th>{pick('D', 'L')}</th>
                  <th>Vitórias</th>
                  <th>Notas</th>
                </tr>
              </thead>
              <tbody>
                {foes.map((f) => (
                  <tr key={f.id}>
                    <td data-card-id={f.id}>
                      <span translate="no">{name(f.id)}</span> {byId.has(f.id) && <span className="muted small" translate="no">{f.id}</span>}
                    </td>
                    <td>{f.wins}</td>
                    <td>{f.losses}</td>
                    <td className="mu-cell">
                      <span className="stats-bar" aria-hidden="true">
                        <span style={{ width: `${pct(f)}%` }} className={pct(f) >= 50 ? 'good' : 'bad'} />
                      </span>{' '}
                      {pct(f)}%
                    </td>
                    <td>
                      <NoteButton at={{ foe: f.id, mine }} byId={byId} leaders={leaders} compact />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  )
}
