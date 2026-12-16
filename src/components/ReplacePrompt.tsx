import type { RepOpt } from '../lib/replace'

/** Janela: uma carta sua vai sair do campo por efeito do oponente; você pode pagar um custo para ela ficar. */
export function ReplacePrompt({ targetName, how, opts, onPick }: { targetName: string; how: string; opts: RepOpt[]; onPick: (o: RepOpt | null) => void }) {
  return (
    <div className="swap-win rep-win">
      <div className="eq-head">
        <div>
          <strong>🛡 {targetName} vai sair do campo</strong>
          <div className="muted small">{how}. Você tem um efeito que pode impedir:</div>
        </div>
      </div>
      <div className="eq-actions">
        {opts.map((o, i) => (
          <button key={i} className="primary" onClick={() => onPick(o)}>
            Ficar em campo: {o.label}
          </button>
        ))}
        <button onClick={() => onPick(null)}>Deixar sair</button>
      </div>
    </div>
  )
}
