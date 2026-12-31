import { Icon } from '../../shared/Icon'
import { useState } from 'react'
import type { Analysis, TurnReport } from './analysis'
import type { Match } from './history'
import { DIGITAL_ON } from '../../shared/digital'

const pct = (p: number) => `${Math.round(p * 100)}%`
const W = 300
const H = 130
const L = 30
const R = 10
const T = 8
const B = 20

/** Análise da partida: a chance de vitória turno a turno e os turnos que mais mexeram nela. Clicar num turno leva o replay até ele. */
export function MatchAnalysis({ m, report, at, onGo }: { m: Match; report: Analysis | null; at: number; onGo: (frame: number) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  if (!report)
    return (
      <p className="muted small an-body">
        {m.frames.some((f) => f.a && f.b) ? 'A partida foi curta demais para analisar.' : 'A análise precisa do tabuleiro digital dos dois jogadores. Nesta partida, alguém jogou com cartas físicas.'}
      </p>
    )
  const { turns, key } = report
  const isKey = (r: TurnReport) => key.includes(r)
  const step = (W - L - R) / turns.length
  // Ponto 0 = antes do primeiro turno; ponto i+1 = depois do turno i.
  const px = (i: number) => L + i * step
  const py = (p: number) => T + (1 - p) * (H - T - B)
  const line = [turns[0].before, ...turns.map((r) => r.after)].map((p, i) => `${px(i).toFixed(1)},${py(p).toFixed(1)}`).join(' ')
  const now = turns.findIndex((r) => at >= r.from && at <= r.to)
  const shown = hover ?? now
  const every = Math.ceil(turns.length / 10)
  const read = shown >= 0 ? turns[shown] : null
  const name = (r: TurnReport) => (r.who === 'a' ? m.me.name : m.opp.name)
  const move = (r: TurnReport) => (
    <span className={`an-move ${r.after >= r.before ? 'up' : 'down'}`}>
      <Icon name={r.after >= r.before ? 'up' : 'down'} size={14} /> {pct(r.before)} → {pct(r.after)}
    </span>
  )
  return (
    <div className="an-body">
      <strong>Chance de vitória: {m.me.name}</strong>
      <svg className="an-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chance de vitória de ${m.me.name} no fim de cada turno`} onMouseLeave={() => setHover(null)}>
        {[1, 0.5, 0].map((p) => (
          <g key={p}>
            <line x1={L} x2={W - R} y1={py(p)} y2={py(p)} className={p === 0.5 ? 'an-mid' : 'an-grid'} />
            <text x={L - 4} y={py(p) + 3} textAnchor="end">
              {pct(p)}
            </text>
          </g>
        ))}
        {shown >= 0 && <rect x={px(shown)} y={T} width={step} height={H - T - B} className="an-now" />}
        <polyline points={line} className="an-line" />
        {turns.map((r, i) => isKey(r) && <path key={r.t} className={`an-dot ${r.after >= r.before ? 'up' : 'down'}`} d={r.after >= r.before ? 'M0-5.5 5 4-5 4Z' : 'M0 5.5 5-4-5-4Z'} transform={`translate(${px(i + 1)} ${py(r.after)})`} />)}
        {turns.map((r, i) => (
          <g key={r.t}>
            {i % every === 0 && (
              <text x={px(i) + step / 2} y={H - 6} textAnchor="middle">
                {r.t}
              </text>
            )}
            <rect x={px(i)} y={0} width={step} height={H} className="an-hit" onMouseEnter={() => setHover(i)} onClick={() => onGo(r.from)} />
          </g>
        ))}
      </svg>
      <div className="an-read small">
        {read ? (
          <>
            Turno {read.t} ({name(read)}) {move(read)}
          </>
        ) : (
          <span className="muted">Cada coluna é um turno. Clique para ver no tabuleiro.</span>
        )}
      </div>

      <strong>{key.length ? 'Turnos que decidiram' : 'Partida equilibrada'}</strong>
      {!key.length && <p className="muted small">Nenhum turno mudou muito a chance de vitória.</p>}
      {key.map((r) => (
        <button key={r.t} className={`an-key ${now >= 0 && turns[now] === r ? 'on-now' : ''}`} onClick={() => onGo(r.from)} title="Ver este turno no tabuleiro">
          <span className="an-key-head">
            <b>
              Turno {r.t}: {r.title}
            </b>
            <span>
              {m.me.name} {move(r)}
            </span>
          </span>
          {!r.final && (
            <span className="muted">
              No fim do turno ({m.me.name} × {m.opp.name}): vidas {r.state.life.join(' × ')} · mão {r.state.hand.join(' × ')} · poder em campo {r.state.field.map((x) => x * 1000).join(' × ')}
            </span>
          )}
          {r.facts.length > 0 && (
            <ul>
              {r.facts.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
        </button>
      ))}

      <details className="an-all">
        <summary>Todos os turnos</summary>
        {turns.map((r) => (
          <button key={r.t} onClick={() => onGo(r.from)}>
            <span>
              {r.t}. {name(r)}
            </span>
            {move(r)}
          </button>
        ))}
      </details>
      <p className="muted small">
        {DIGITAL_ON
          ? 'É uma estimativa pelas vidas, cartas na mão e Personagens em campo no fim de cada turno. Ela não vê o texto das cartas nem o que está na mão, e foi calibrada com 8 mil partidas entre robôs.'
          : 'É uma estimativa pelas vidas, cartas na mão e Personagens em campo no fim de cada turno. Ela não vê o texto das cartas nem o que está na mão, e foi calibrada com 8 mil partidas simuladas.'}
      </p>
    </div>
  )
}
