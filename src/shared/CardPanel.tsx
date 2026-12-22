import { KeywordHelp } from '../features/game/RulesView'
import { useEffect, useState } from 'react'
import { loadDetail, type Card, type CardDetail } from '../features/decks/cards'
import { categoryPt, colorPt } from '../features/decks/cardText'
import { CardImg } from './CardImg'
import { CardLangFlags, useCardLang, useCardText } from './cardLang'

type Props = {
  focus: Card | null
  recent: Card[]
  onFocus: (c: Card) => void
  onCorrect?: () => void
}

export function CardPanel({ focus, recent, onFocus, onCorrect }: Props) {
  const [detail, setDetail] = useState<CardDetail | null>(null)
  const pt = useCardLang() === 'pt'
  const tr = useCardText()

  useEffect(() => {
    setDetail(null)
    if (focus) loadDetail(focus).then((d) => d.id === focus.id && setDetail(d))
  }, [focus])

  return (
    <div className="card-panel panel">
      {focus ? (
        <>
          <CardImg key={focus.id} id={focus.id} alt={focus.name} className="card-big" card={focus} />
          <div className="card-info">
            <strong>{focus.name}</strong>
            <span className="muted small">
              {focus.id} · {pt ? categoryPt(focus.category) : focus.category} · {focus.colors.map((c) => (pt ? colorPt(c) : c)).join('/')}
              {focus.cost != null ? ` · custo ${focus.cost}` : ''}
              {focus.power != null ? ` · ${focus.power}` : ''}
              {focus.counter != null ? ` · counter +${focus.counter}` : ''}
            </span>
            <CardLangFlags />
            {detail?.effect && detail.effect !== '-' && <p className="effect" translate="no">{tr(detail.effect)}</p>}
            {onCorrect && (
              <button className="small-btn" onClick={onCorrect}>
                Não é essa carta? Corrigir
              </button>
            )}
            {detail?.trigger && (
              <p className="effect" translate="no">
                <strong>Trigger:</strong> {tr(detail.trigger.replace(/^\s*\[Trigger\]\s*/, ''))}
              </p>
            )}
            {detail && <KeywordHelp text={`${detail.effect ?? ''} ${detail.trigger ? '[Trigger]' : ''}`} />}
          </div>
        </>
      ) : (
        <p className="muted small">As cartas reconhecidas no vídeo do oponente ficam destacadas. Passe o mouse para ver, ou clique para fixar aqui.</p>
      )}
      {recent.length > 0 && (
        <div className="recent">
          {recent.map((c) => (
            <button key={c.id} data-card-id={c.id} className={focus?.id === c.id ? "on" : ""} onClick={() => onFocus(c)} title={c.name}>
              <CardImg id={c.id} alt={c.name} card={c} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
