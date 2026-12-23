import { Icon } from '../../shared/Icon'
import { useState } from 'react'
import type { Card } from '../decks/cards'
import { DON_PICK, type RepOpt } from './replace'
import type { PublicBoard, VCard, VState } from './virtual'
import { CardChoice } from './CardChoice'
import { CardImg } from '../../shared/CardImg'

type Props = {
  targetName: string
  targetId?: string
  byId?: Map<string, Card>
  how: string
  opts: RepOpt[]
  /** Meu tabuleiro e o do oponente: de onde saem as cartas do custo. */
  mine?: VState | null
  opp?: PublicBoard | null
  onPick: (o: RepOpt | null, picked?: string[]) => void
}

/** Janela: uma carta sua vai sair do campo (ou ser descansada) por efeito do oponente; você pode pagar um custo para ela ficar. */
export function ReplacePrompt({ targetName, targetId, byId, how, opts, mine, opp, onPick }: Props) {
  const [paying, setPaying] = useState<{ o: RepOpt; picked: string[] } | null>(null)
  const must = opts.some((o) => o.must)
  const pool = (o: RepOpt): VCard[] => {
    const p = o.pick
    if (!p) return []
    const all = p.zone === 'hand' ? (mine?.hand ?? []) : p.zone === 'opp' ? (opp?.chars ?? []) : [mine?.leader, mine?.stage, ...(mine?.chars ?? [])].filter((v): v is VCard => !!v)
    return all.filter((v) => p.uids.includes(v.uid))
  }
  const nm = (v: VCard) => byId?.get(v.id)?.name ?? v.id
  if (paying) {
    const p = paying.o.pick!
    const dons = p.uids.filter((u) => u.startsWith(DON_PICK))
    const toggle = (u: string) => setPaying((x) => (!x ? x : x.picked.includes(u) ? { ...x, picked: x.picked.filter((y) => y !== u) } : { ...x, picked: p.n === 1 ? [u] : [...x.picked, u].slice(0, p.n) }))
    return (
      <CardChoice id="ficar" cardId={targetId} card={targetId ? byId?.get(targetId) : undefined} title={<><Icon name="shield" size={16} /> {targetName}: pagar o custo</>} sub={`Escolha ${p.n} para ${p.text}.`}>
        <div className="eq-cands">
          {dons.map((u, i) => (
            <button key={u} className={`eq-cand ${paying.picked.includes(u) ? 'on' : ''}`} onClick={() => toggle(u)}>
              <span className="small">DON!! ativo {dons.length > 1 ? i + 1 : ''}</span>
            </button>
          ))}
          {pool(paying.o).map((v) => (
            <button key={v.uid} data-card-id={v.id} className={`eq-cand ${paying.picked.includes(v.uid) ? 'on' : ''}`} onClick={() => toggle(v.uid)}>
              <CardImg id={v.id} alt={nm(v)} card={byId?.get(v.id)} />
              <span className="small">{nm(v)}</span>
            </button>
          ))}
        </div>
        <button className="primary" disabled={paying.picked.length !== p.n} onClick={() => onPick(paying.o, paying.picked)}>
          Pagar e ficar em campo
        </button>
        <button onClick={() => setPaying(null)}>Voltar</button>
      </CardChoice>
    )
  }
  return (
    <CardChoice id="ficar" cardId={targetId} card={targetId ? byId?.get(targetId) : undefined} title={<><Icon name="shield" size={16} /> {targetName} vai sair do campo</>} sub={must ? `${how}. O efeito da carta acontece no lugar:` : `${how}. Você tem um efeito que pode impedir:`}>
      {opts.map((o, i) => (
        <button key={i} className="primary" onClick={() => (o.pick && o.pick.uids.length > o.pick.n ? setPaying({ o, picked: [] }) : onPick(o, o.pick?.uids))}>
          {o.must ? o.label : `Ficar em campo: ${o.label}`}
        </button>
      ))}
      {!must && <button onClick={() => onPick(null)}>Deixar sair</button>}
    </CardChoice>
  )
}
