import { useState } from 'react'
import type { Card } from '../lib/cards'
import type { VCard } from '../lib/virtual'
import { CardImg } from './CardImg'

/** Efeito do oponente: você escolhe quais cartas da sua mão vão para o lixo. */
export function HandTrashPrompt({ hand, n, src, byId, onDone }: { hand: VCard[]; n: number; src?: string; byId: Map<string, Card>; onDone: (uids: string[]) => void }) {
  const k = Math.min(n, hand.length)
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (u: string) => setPicked((l) => (l.includes(u) ? l.filter((x) => x !== u) : l.length < k ? [...l, u] : l))
  return (
    <div className="swap-win rep-win">
      <div className="eq-head">
        <div>
          <strong>🗑 Descarte {k} carta{k > 1 ? 's' : ''} da sua mão</strong>
          <div className="muted small">Efeito do oponente{src ? ` (${src})` : ''}. Você escolhe quais.</div>
        </div>
      </div>
      <div className="eq-cands">
        {hand.map((c) => (
          <button key={c.uid} className={`eq-cand ${picked.includes(c.uid) ? 'on' : ''}`} onClick={() => toggle(c.uid)} data-card-id={c.id}>
            <CardImg id={c.id} alt={byId.get(c.id)?.name ?? c.id} card={byId.get(c.id)} />
            <span className="small">{byId.get(c.id)?.name ?? c.id}</span>
          </button>
        ))}
      </div>
      <div className="row">
        <button className="primary" disabled={picked.length !== k} onClick={() => onDone(picked)}>
          Descartar {picked.length}/{k}
        </button>
      </div>
    </div>
  )
}
