/** Melhor de 3 na tela da partida: placar da série e a escolha de quem começa. */
import { createPortal } from 'react-dom'
import { played, seriesDone, type Seat, type Series } from '../../../shared/series'
import './series.css'

/** Placar do ponto de vista de quem está nesta tela. */
export const scoreFor = (s: Series, me: Seat): [number, number] => [s.w[me], s.w[me ? 0 : 1]]

/** Jogo atual e placar (só na melhor de 3). */
export function SeriesScore({ series, seat, names }: { series: Series; seat: Seat; names: [string, string] }) {
  if (series.best !== 3) return null
  const [a, b] = scoreFor(series, seat)
  return (
    <div className="series-score" role="status" aria-label={`Melhor de 3: ${names[0]} ${a}, ${names[1]} ${b}`}>
      <span className="ss-game">{seriesDone(series) ? 'Melhor de 3: fim' : `Melhor de 3: jogo ${series.game}`}</span>
      <span className="ss-line">
        <span className="ss-name" translate="no">{names[0]}</span>
        <b>
          {a} × {b}
        </b>
        <span className="ss-name" translate="no">{names[1]}</span>
      </span>
    </div>
  )
}

/** Celular: o placar completo fica na gaveta, então a mesa mostra só os números (você × oponente). */
export function SeriesMini({ series, seat }: { series: Series; seat: Seat }) {
  const [a, b] = scoreFor(series, seat)
  return (
    <span className="series-mini" title={`Melhor de 3: jogo ${series.game}`}>
      {a} × {b}
    </span>
  )
}

/** Quem perdeu o jogo anterior escolhe quem começa este. */
export function FirstPick({ series, oppName, onChoose }: { series: Series; oppName: string; onChoose: (meFirst: boolean) => void }) {
  return createPortal(
    <div className="end-confirm floating first-pick" role="dialog" aria-label="Quem começa?">
      <span>
        Você perdeu o jogo {played(series)}, então escolhe quem começa o jogo {series.game}.
      </span>
      <span className="ec-btns">
        <button className="primary" onClick={() => onChoose(true)}>
          Eu começo
        </button>
        <button onClick={() => onChoose(false)}>{oppName} começa</button>
      </span>
    </div>,
    document.body,
  )
}
