import { useEffect, useState } from 'react'
import { loadCatalog, loadDetail, type Card, type CardDetail } from '../features/decks/cards'
import { CardImg } from './CardImg'
import { KeywordHelp } from '../features/game/RulesView'

/**
 * Mostra a carta grande ao passar o mouse sobre qualquer elemento com data-card-id
 * (tabuleiro virtual, mão, deck, montador de deck).
 */
export function HoverPreview() {
  const [byId, setById] = useState<Map<string, Card> | null>(null)
  const [hover, setHover] = useState<{ id: string; x: number; y: number; touch?: boolean } | null>(null)
  const [detail, setDetail] = useState<CardDetail | null>(null)
  const hid = hover?.id
  // Texto do efeito da carta (carregado uma vez por carta).
  useEffect(() => {
    setDetail(null)
    const c = hid ? byId?.get(hid) : undefined
    if (!c) return
    let live = true
    void loadDetail(c).then((d) => live && setDetail(d))
    return () => {
      live = false
    }
  }, [hid, byId])

  useEffect(() => {
    loadCatalog()
      .then((all) => setById(new Map(all.map((c) => [c.id, c]))))
      .catch(() => {})
    let dragging = false
    const over = (e: MouseEvent) => {
      // Segurando o botão (arrastando uma carta): sem zoom.
      if (dragging || e.buttons & 1) return setHover(null)
      const el = (e.target as HTMLElement | null)?.closest?.('[data-card-id]') as HTMLElement | null
      if (!el) return setHover(null)
      setHover({ id: el.dataset.cardId!, x: e.clientX, y: e.clientY })
    }
    const leave = () => setHover(null)
    // Celular: segurar a carta mostra a carta grande (em vez do menu do navegador de copiar/baixar imagem).
    const menu = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      const el = t?.closest?.('[data-card-id]') as HTMLElement | null
      if (!el && t?.tagName !== 'IMG') return
      e.preventDefault()
      if (el && !dragging && (e as PointerEvent).pointerType !== 'mouse' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window))
        setHover({ id: el.dataset.cardId!, x: e.clientX, y: e.clientY, touch: true })
    }
    const touchClose = (e: Event) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.hover-preview')) setHover((h) => (h?.touch ? null : h))
    }
    document.addEventListener('contextmenu', menu)
    document.addEventListener('touchstart', touchClose, { passive: true })
    const dragOn = () => {
      dragging = true
      setHover(null)
    }
    const dragOff = () => {
      dragging = false
    }
    document.addEventListener('mousedown', leave)
    document.addEventListener('dragstart', dragOn, true)
    document.addEventListener('dragend', dragOff, true)
    document.addEventListener('drop', dragOff, true)
    document.addEventListener('mousemove', over)
    document.addEventListener('mouseleave', leave)
    window.addEventListener('scroll', leave, true)
    return () => {
      document.removeEventListener('mousedown', leave)
      document.removeEventListener('contextmenu', menu)
      document.removeEventListener('touchstart', touchClose)
      document.removeEventListener('dragstart', dragOn, true)
      document.removeEventListener('dragend', dragOff, true)
      document.removeEventListener('drop', dragOff, true)
      document.removeEventListener('mousemove', over)
      document.removeEventListener('mouseleave', leave)
      window.removeEventListener('scroll', leave, true)
    }
  }, [])

  if (!hover) return null
  const vw = window.innerWidth
  const vh = window.innerHeight
  // No toque (ou tela estreita) a janela fica no centro e cabe na tela.
  const small = hover.touch || vw < 640
  const IW = small ? Math.min(300, Math.round(vw * 0.42)) : 300
  const TW = small ? Math.min(260, vw - IW - 24) : 260
  const W = IW + TW
  const H = Math.round((IW * 838) / 600)
  // Abre do lado com mais espaço, sem cobrir o cursor.
  const left = small ? Math.max(4, (vw - W) / 2) : hover.x + 24 + W < vw ? hover.x + 24 : Math.max(8, hover.x - 24 - W)
  const top = small ? Math.max(8, Math.min(vh * 0.12, vh - H - 8)) : Math.min(Math.max(8, hover.y - H / 2), vh - H - 8)
  const card = byId?.get(hover.id)
  const d = detail?.id === hover.id ? detail : null
  return (
    <div className={`hover-preview with-text ${hover.touch ? 'touch' : ''}`} style={{ left, top, width: W }}>
      <div className="hp-img" style={{ width: IW }}>
        <CardImg key={hover.id} id={hover.id} alt={card?.name ?? hover.id} card={card} />
      </div>
      {card && (
        <div className="hp-text" style={{ width: TW, maxHeight: small ? Math.max(H, vh * 0.6) : H }}>
          <strong>{card.name}</strong>
          <span className="muted small">
            {card.id} · {card.category} · {card.colors.join('/')}
          </span>
          <span className="small">
            {card.cost != null && <>{card.category === 'Leader' ? 'Vida' : 'Custo'} {card.cost} · </>}
            {card.power != null && <>Poder {card.power}</>}
            {card.counter ? <> · Counter +{card.counter}</> : null}
          </span>
          {card.types.length > 0 && <span className="muted small">{card.types.join(' / ')}</span>}
          <p>{d ? (d.effect || 'Sem efeito.') : 'Carregando o texto…'}</p>
          {d?.trigger && (
            <p>
              <b>[Trigger]</b> {d.trigger}
            </p>
          )}
          {d && <KeywordHelp text={`${d.effect ?? ''} ${d.trigger ? '[Trigger]' : ''}`} />}
        </div>
      )}
    </div>
  )
}
