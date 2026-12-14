import { useEffect, useState } from 'react'
import { loadDetail, type Card, type CardDetail } from '../lib/cards'
import { CardImg } from './CardImg'

type Props = {
  focus: Card | null
  recent: Card[]
  onFocus: (c: Card) => void
}

export function CardPanel({ focus, recent, onFocus }: Props) {
  const [detail, setDetail] = useState<CardDetail | null>(null)

  useEffect(() => {
    setDetail(null)
    if (focus) loadDetail(focus).then((d) => d.id === focus.id && setDetail(d))
  }, [focus])

  return (
    <div className="card-panel panel">
      {focus ? (
        <>
          <CardImg key={focus.id} id={focus.id} src={focus.img} alt={focus.name} className="card-big" />
          <div className="card-info">
            <strong>{focus.name}</strong>
            <span className="muted small">
              {focus.id} · {focus.category} · {focus.colors.join('/')}
              {focus.cost != null ? ` · custo ${focus.cost}` : ''}
              {focus.power != null ? ` · ${focus.power}` : ''}
              {focus.counter != null ? ` · counter +${focus.counter}` : ''}
            </span>
            {detail?.effect && <p className="effect">{detail.effect}</p>}
            {detail?.trigger && (
              <p className="effect">
                <strong>Trigger:</strong> {detail.trigger}
              </p>
            )}
          </div>
        </>
      ) : (
        <p className="muted small">Clique numa carta no vídeo do oponente para ver a carta oficial aqui.</p>
      )}
      {recent.length > 0 && (
        <div className="recent">
          {recent.map((c) => (
            <button key={c.id} className={focus?.id === c.id ? 'on' : ''} onClick={() => onFocus(c)} title={c.name}>
              <CardImg id={c.id} src={c.img} alt={c.name} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
