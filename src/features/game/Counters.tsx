import { useState } from 'react'
import { G } from '../../games'
import { ONE_PIECE } from '../../games/current'
import type { CounterDef } from '../../games/types'
import { Dialog } from '../../shared/Dialog'
import type { PlayerState } from '../../shared/types'
import { clampCounter, counterValue, setCounter } from './counters'
import './counters.css'

type Props = {
  state: PlayerState
  editable: boolean
  onChange?: (s: PlayerState) => void
}

/** Contadores de um jogador na mesa por câmera (GameDef.counters). One Piece tem também os DON!!. */
export function Counters(p: Props) {
  return ONE_PIECE ? <OnePieceCounters {...p} /> : <GameCounters {...p} />
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

function OnePieceCounters({ state, editable, onChange }: Props) {
  const set = (patch: Partial<PlayerState>) => {
    const next = { ...state, ...patch }
    next.don = clamp(next.don, 0, 10)
    next.donActive = clamp(next.donActive, 0, next.don)
    next.life = clampCounter(G.counters[0], next.life)
    onChange?.(next)
  }
  const Btn = ({ label, act }: { label: string; act: () => void }) =>
    editable ? (
      <button className="step" onClick={act}>
        {label}
      </button>
    ) : null

  return (
    <div className={`counters ${editable ? 'mine' : 'theirs'}`}>
      <div className="counter">
        <span className="c-label">Vida</span>
        <Btn label="−" act={() => set({ life: state.life - 1 })} />
        <span className="c-value life">{state.life}</span>
        <Btn label="+" act={() => set({ life: state.life + 1 })} />
      </div>
      <div className="counter">
        <span className="c-label">DON!!</span>
        <Btn label="−" act={() => set({ don: state.don - 1 })} />
        <span className="c-value">{state.don}/10</span>
        <Btn label="+" act={() => set({ don: state.don + 1, donActive: state.donActive + 1 })} />
      </div>
      <div className="counter">
        <span className="c-label">DON!! ativos</span>
        <Btn label="−" act={() => set({ donActive: state.donActive - 1 })} />
        <span className="c-value">{state.donActive}</span>
        <Btn label="+" act={() => set({ donActive: state.donActive + 1 })} />
      </div>
    </div>
  )
}

/** Com muitos contadores (Magic), o principal fica à vista e os outros abrem em uma janela; os que já mudaram aparecem sempre. */
const MAX_SHOWN = 3

function GameCounters({ state, editable, onChange }: Props) {
  const [open, setOpen] = useState<CounterDef | 'all' | null>(null)
  const defs = G.counters
  const many = defs.length > MAX_SHOWN
  const shown = defs.filter((d, i) => i === 0 || (editable && !many) || counterValue(state, d) !== d.start)
  const set = (d: CounterDef, n: number) => {
    const next = setCounter(state, d, n)
    if (counterValue(next, d) !== counterValue(state, d)) onChange?.(next)
  }
  return (
    <div className={`counters by-game ${editable ? 'mine' : 'theirs'}`}>
      {shown.map((d) => (
        <Counter key={d.id} def={d} main={d === defs[0]} n={counterValue(state, d)} editable={editable} onSet={(n) => set(d, n)} onOpen={() => setOpen(d)} />
      ))}
      {editable && many && (
        <button className="mini" onClick={() => setOpen('all')}>
          Outros contadores
        </button>
      )}
      {open === 'all' && (
        <Dialog icon="tag" title="Outros contadores" className="counter-dialog" onClose={() => setOpen(null)}>
          <div className="counters by-game mine in-dialog">
            {defs.slice(1).map((d) => (
              <Counter key={d.id} def={d} n={counterValue(state, d)} editable onSet={(n) => set(d, n)} onOpen={() => setOpen(d)} />
            ))}
          </div>
        </Dialog>
      )}
      {open && open !== 'all' && <CounterDialog def={open} n={counterValue(state, open)} onSet={(n) => set(open, n)} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Counter({ def, n, main, editable, onSet, onOpen }: { def: CounterDef; n: number; main?: boolean; editable: boolean; onSet: (n: number) => void; onOpen: () => void }) {
  const steps = def.steps ?? [1]
  const step = (by: number, name: string) => (
    <button key={by} className="step" disabled={clampCounter(def, n + by) === n} aria-label={`${def.label} ${by > 0 ? 'mais' : 'menos'} ${Math.abs(by)}`} onClick={() => onSet(n + by)}>
      {name}
    </button>
  )
  const text = (by: number) => (steps.length === 1 && steps[0] === 1 ? (by > 0 ? '+' : '−') : `${by > 0 ? '+' : '−'}${Math.abs(by)}`)
  const typed = editable && (def.free || !!def.starts)
  return (
    <div className="counter" title={def.hint}>
      <span className="c-label">{def.label}</span>
      {editable && [...steps].reverse().map((s) => step(-s, text(-s)))}
      {typed ? (
        <button className={`c-value c-open ${main ? 'main' : ''}`} title="Digitar um valor" onClick={onOpen}>
          {n}
        </button>
      ) : (
        <span className={`c-value ${main ? 'main' : ''}`}>{n}</span>
      )}
      {editable && steps.map((s) => step(s, text(s)))}
      {editable && def.act && (
        <button className="primary c-act" disabled={clampCounter(def, n + def.act.add) === n} onClick={() => onSet(n + def.act!.add)}>
          {def.act.label}
        </button>
      )}
    </div>
  )
}

/** Digitar quanto soma ou tira, dividir por dois e escolher o começo. */
function CounterDialog({ def, n, onSet, onClose }: { def: CounterDef; n: number; onSet: (n: number) => void; onClose: () => void }) {
  const [raw, setRaw] = useState('')
  const v = Math.round(Number(raw)) || 0
  const done = (x: number) => {
    onSet(x)
    onClose()
  }
  return (
    <Dialog icon="tag" title={def.label} className="counter-dialog" onClose={onClose}>
      <p className="counter-now">
        <b>{n}</b>
      </p>
      {def.free && (
        <form
          onSubmit={(e) => {
            // Enter tira: dano é o que mais acontece.
            e.preventDefault()
            if (v > 0) done(n - v)
          }}
        >
          <input type="number" inputMode="numeric" min={1} placeholder="Quanto?" aria-label="Quanto?" value={raw} autoFocus onChange={(e) => setRaw(e.target.value)} />
          <div className="counter-acts">
            <button type="submit" className="primary" disabled={v <= 0}>
              Tirar
            </button>
            <button type="button" disabled={v <= 0} onClick={() => done(n + v)}>
              Somar
            </button>
            <button type="button" onClick={() => done(Math.ceil(n / 2))}>
              Metade
            </button>
          </div>
        </form>
      )}
      {def.starts && (
        <div className="counter-acts">
          {def.starts.map((s) => (
            <button key={s} onClick={() => done(s)}>
              Começar com {s}
            </button>
          ))}
        </div>
      )}
    </Dialog>
  )
}
