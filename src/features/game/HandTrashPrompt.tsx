import { Icon } from '../../shared/Icon'
import { useState } from 'react'
import type { Card } from '../decks/cards'
import type { VAct } from './effectRun'
import type { VCard } from './virtual'
import { CardChoice, cardByName } from './CardChoice'
import { CardImg } from '../../shared/CardImg'

/** Efeito do oponente: você escolhe quais cartas suas vão para o lixo (`act`: para o fundo do deck, ou quais Personagens saem do campo). */
export function HandTrashPrompt({ hand, n, src, act, byId, onDone }: { hand: VCard[]; n: number; src?: string; act?: VAct; byId: Map<string, Card>; onDone: (uids: string[]) => void }) {
  const k = Math.min(n, hand.length)
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (u: string) => setPicked((l) => (l.includes(u) ? l.filter((x) => x !== u) : l.length < k ? [...l, u] : l))
  const card = cardByName(byId, src)
  const s = k > 1 ? 's' : ''
  const title = act?.op === 'handBottom' ? `Escolha ${k} carta${s} da sua mão para o fundo do deck` : act?.op === 'ownAway' ? (act.to === 'hand' ? `Escolha ${k} Personagem seu para voltar para a mão` : `Escolha ${k} Personagem seu para o fundo do deck`) : null
  return (
    <CardChoice
      id="descarte"
      cardId={card?.id}
      card={card}
      title={title ?? <><Icon name="trash" size={16} /> Descarte {k} carta{s} da sua mão</>}
      sub={title ? `Efeito do oponente${src ? ` (${src})` : ''}. Toque para escolher.` : `Efeito do oponente${src ? ` (${src})` : ''}. Toque nas cartas que vão para o lixo.`}
      text={
        <div className="eq-cands">
          {hand.map((c) => (
            <button key={c.uid} className={`eq-cand ${picked.includes(c.uid) ? 'on' : ''}`} onClick={() => toggle(c.uid)} data-card-id={c.id}>
              <CardImg id={c.id} alt={byId.get(c.id)?.name ?? c.id} card={byId.get(c.id)} />
              <span className="small">{byId.get(c.id)?.name ?? c.id}</span>
            </button>
          ))}
        </div>
      }
    >
      <button className="primary" disabled={picked.length !== k} onClick={() => onDone(picked)}>
        {title ? 'Confirmar' : 'Descartar'} {picked.length}/{k}
      </button>
    </CardChoice>
  )
}
