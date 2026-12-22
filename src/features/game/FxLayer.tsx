import { Icon } from '../../shared/Icon'
import { useEffect, useState } from 'react'
import type { Card } from '../decks/cards'
import { flashCards, onFlash, type Flash } from '../../shared/fx'
import { setSfxOn, sfx, sfxOn } from '../../shared/sfx'
import type { BattleResult } from './rules'
import { CardImg } from '../../shared/CardImg'

/** Destaques na tela: cartas que o oponente usou (counter, evento, carta jogada, gatilho). */
export function FxLayer({ byId }: { byId: Map<string, Card> }) {
  const [list, setList] = useState<Flash[]>([])
  useEffect(
    () =>
      onFlash((f) => {
        setList((l) => [...l.slice(-2), f])
        setTimeout(() => setList((l) => l.filter((x) => x.id !== f.id)), f.ms ?? 3200)
      }),
    [],
  )
  if (!list.length) return null
  return (
    <div className="fx-layer">
      {list.map((f) => (
        <div key={f.id} className={`fx-flash ${f.tone ?? ''}`} onClick={() => setList((l) => l.filter((x) => x.id !== f.id))}>
          <div className="fx-title">{f.title}</div>
          <div className="fx-cards">
            {f.cards.map((c, i) => (
              <span key={i} className="fx-card" data-card-id={c.id} style={{ animationDelay: `${i * 90}ms` }}>
                <CardImg id={c.id} alt={byId.get(c.id)?.name ?? c.id} card={byId.get(c.id)} />
                {c.tag && <b className="fx-tag">{c.tag}</b>}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Liga/desliga os sons do jogo. */
export function SfxToggle() {
  const [on, setOn] = useState(sfxOn)
  return (
    <button
      className="sfx-toggle"
      title={on ? 'Sons ligados (clique para desligar)' : 'Sons desligados (clique para ligar)'}
      onClick={() => {
        setSfxOn(!on)
        setOn(!on)
        if (!on) sfx('play')
      }}
    >
      <Icon name={on ? 'sound' : 'soundOff'} />
    </button>
  )
}

/** Mostra ao atacante o que o defensor usou: bloqueador, counters e eventos (com o poder somado). */
export function showDefense(r: BattleResult, who: string) {
  const cards = [
    ...(r.blockerId ? [{ id: r.blockerId, tag: '🛡 Bloqueou' }] : []),
    ...(r.used ?? []).map((u) => ({ id: u.id, tag: u.v ? `+${u.v}` : u.kind === 'event' ? 'evento' : '' })),
  ]
  if (r.blockerId) sfx('block')
  if (r.used?.length) sfx('counter')
  if (!cards.length) return
  const total = (r.used ?? []).reduce((t, u) => t + u.v, 0)
  const parts = [r.blockerId ? 'bloqueou' : '', r.used?.length ? `usou counter${total ? ` (+${total})` : ''}` : ''].filter(Boolean).join(' e ')
  const res = r.defPower != null && r.atkPower != null ? ` · ${r.defPower} × ${r.atkPower}: ${r.hit ? 'ataque passou' : 'resistiu'}` : ''
  flashCards({ title: `${who} ${parts}${res}`, cards, tone: r.used?.length ? 'counter' : 'block', ms: 3800 })
}
