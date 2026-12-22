import { LOCALE, pick } from '../../i18n'
import { pct, type Tally, type TrainSummary } from './training'
import './train.css'

const part = (label: string, t: Tally) => (
  <span>
    {label}: {t.games ? <b>{pct(t)}%</b> : '—'} <span className="muted">({t.wins} de {t.games})</span>
  </span>
)

/** Placar de um confronto: taxa de vitória, começando e indo depois, e os últimos resultados. */
export function TrainScore({ sum, compact }: { sum: TrainSummary; compact?: boolean }) {
  if (!sum.games) return <p className="muted small train-none">Nenhuma partida terminada neste confronto ainda.</p>
  const p = pct(sum)
  const losses = sum.games - sum.wins
  return (
    <div className={`train-score ${compact ? 'compact' : ''}`}>
      <div className="train-rate">
        <strong>{p}%</strong>
        <span>
          {sum.wins} vitória{sum.wins === 1 ? '' : 's'} e {losses} derrota{losses === 1 ? '' : 's'}
        </span>
      </div>
      <div className="train-bar">
        <span className={p >= 50 ? 'good' : 'bad'} style={{ width: `${p}%` }} />
      </div>
      <div className="train-last" title="Últimas partidas, a mais nova à direita">
        {sum.last.map((r, i) => (
          <span key={i} className={r}>
            {r === 'win' ? pick('V', 'W') : pick('D', 'L')}
          </span>
        ))}
      </div>
      {!compact && (
        <>
          <div className="train-parts small">
            {part('Começando', sum.first)}
            {part('Indo depois', sum.second)}
            <span>
              Média: <b>{sum.turns.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b> turnos
            </span>
          </div>
          {sum.games < 10 && <p className="muted small">Com menos de 10 partidas, a taxa ainda muda bastante a cada jogo.</p>}
        </>
      )}
    </div>
  )
}
