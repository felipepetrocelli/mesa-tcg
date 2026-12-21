import type { Card } from '../lib/cards'
import type { RepOpt } from '../lib/replace'
import { CardChoice } from './CardChoice'

/** Janela: uma carta sua vai sair do campo por efeito do oponente; você pode pagar um custo para ela ficar. */
export function ReplacePrompt({ targetName, targetId, byId, how, opts, onPick }: { targetName: string; targetId?: string; byId?: Map<string, Card>; how: string; opts: RepOpt[]; onPick: (o: RepOpt | null) => void }) {
  return (
    <CardChoice id="ficar" cardId={targetId} card={targetId ? byId?.get(targetId) : undefined} title={<>🛡 {targetName} vai sair do campo</>} sub={`${how}. Você tem um efeito que pode impedir:`}>
      {opts.map((o, i) => (
        <button key={i} className="primary" onClick={() => onPick(o)}>
          Ficar em campo: {o.label}
        </button>
      ))}
      <button onClick={() => onPick(null)}>Deixar sair</button>
    </CardChoice>
  )
}
