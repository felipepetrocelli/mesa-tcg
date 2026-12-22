import type { PlayerState } from '../../shared/types'

type Props = {
  state: PlayerState
  editable: boolean
  onChange?: (s: PlayerState) => void
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

export function Counters({ state, editable, onChange }: Props) {
  const set = (patch: Partial<PlayerState>) => {
    const next = { ...state, ...patch }
    next.don = clamp(next.don, 0, 10)
    next.donActive = clamp(next.donActive, 0, next.don)
    next.life = clamp(next.life, 0, 20)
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
