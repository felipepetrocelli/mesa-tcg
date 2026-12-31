import { pick } from '../../i18n'
import { useMemo, useState } from 'react'
import type { Card } from '../decks/cards'
import { resetStats } from '../game/trainSync'
import { aggregate, loadStats, type Agg, type StatRow } from './stats'
import { DIGITAL_ON } from '../../shared/digital'

const KINDS: [string, string][] = [
  ['all', 'Todas'],
  ['online', 'Online'],
  ['robo', 'Contra o robô'],
  ['solo', 'Prática solo'],
]

/** Estatísticas por deck, por líder e contra cada líder (partidas terminadas neste navegador). */
export function StatsView({ byId }: { byId: Map<string, Card> }) {
  const [rows, setRows] = useState<StatRow[]>(loadStats)
  const [err, setErr] = useState<string | null>(null)
  const [kind, setKind] = useState('all')
  const [by, setBy] = useState<'deck' | 'leader' | 'opp'>('leader')
  const sel = useMemo(() => rows.filter((r) => kind === 'all' || r.kind === kind), [rows, kind])
  const name = (id?: string) => (id ? (byId.get(id)?.name ?? id) : '?')
  // No selado o deck é sorteado: não diz nada sobre o Líder.
  const groups = aggregate(by === 'deck' ? sel : sel.filter((r) => !r.sealed), (r) => (by === 'deck' ? r.deck : by === 'leader' ? r.leader : r.oppLeader))
  const wins = sel.filter((r) => r.result === 'win').length
  const label = (a: Agg) => (by === 'deck' ? a.key : `${name(a.key)}${a.key !== '?' ? ` (${a.key})` : ''}`)
  return (
    <div className="stats">
      <div className="row stats-filters">
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          {KINDS.filter(([k]) => DIGITAL_ON || k === 'all' || k === 'online' || rows.some((r) => r.kind === k)).map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
        <div className="seg">
          <button className={by === 'leader' ? 'on' : ''} onClick={() => setBy('leader')}>
            Meu líder
          </button>
          <button className={by === 'deck' ? 'on' : ''} onClick={() => setBy('deck')}>
            Meu deck
          </button>
          <button className={by === 'opp' ? 'on' : ''} onClick={() => setBy('opp')}>
            Contra o líder
          </button>
        </div>
      </div>
      {!sel.length ? (
        <p className="muted">Nenhuma partida terminada ainda{kind !== 'all' ? ' nesse modo' : ''}. As estatísticas contam cada partida que chega ao fim.</p>
      ) : (
        <>
          <p className="small">
            <b>{sel.length}</b> partida{sel.length === 1 ? '' : 's'} · <b>{wins}</b> vitória{wins === 1 ? '' : 's'} · aproveitamento <b>{Math.round((wins / sel.length) * 100)}%</b>
          </p>
          <table className="stats-table">
            <thead>
              <tr>
                <th>{by === 'deck' ? 'Deck' : by === 'leader' ? 'Líder' : 'Líder do oponente'}</th>
                <th>Jogos</th>
                <th>{pick('V', 'W')}</th>
                <th>{pick('D', 'L')}</th>
                <th>Vitórias</th>
                <th>Turnos (média)</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((a) => {
                const pct = Math.round((a.wins / a.games) * 100)
                return (
                  <tr key={a.key}>
                    <td>{label(a)}</td>
                    <td>{a.games}</td>
                    <td>{a.wins}</td>
                    <td>{a.losses}</td>
                    <td>
                      <span className="stats-bar">
                        <span style={{ width: `${pct}%` }} className={pct >= 50 ? 'good' : 'bad'} />
                      </span>{' '}
                      {pct}%
                    </td>
                    <td>{(a.turns / a.games).toFixed(1)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      {rows.length > 0 && (
        <button
          className="mini"
          onClick={() => {
            const text =
              DIGITAL_ON || rows.some((r) => r.train)
                ? 'Apagar todas as estatísticas deste navegador, inclusive as dos confrontos treinados (com login, eles também saem da sua conta)? As vitórias de cada versão dos decks continuam.'
                : 'Apagar todas as estatísticas deste navegador? As vitórias de cada versão dos decks continuam.'
            if (!confirm(text)) return
            resetStats().then(
              () => (setRows([]), DIGITAL_ON || setKind('all')),
              (e: Error) => setErr(e.message),
            )
          }}
        >
          Zerar estatísticas
        </button>
      )}
      {err && <p className="error small">Não consegui zerar: {err}</p>}
    </div>
  )
}
