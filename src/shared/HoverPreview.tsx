import { Icon } from './Icon'
import { useEffect, useRef, useState } from 'react'
import { cardFacts, cardTag, hasText, keywordText, loadCatalog, loadDetail, type Card, type CardDetail } from '../features/decks/cards'
import { categoryPt, colorPt } from '../features/decks/cardText'
import { CardFacts } from './CardFacts'
import { CardImg, OfficialLink } from './CardImg'
import { CardLangFlags, useCardLang, useCardText } from './cardLang'
import { KeywordHelp } from '../features/game/RulesView'

type Hover = { id: string; x: number; y: number; touch?: boolean }
type Pin = { id: string; left: number; top: number; touch?: boolean }

/** Tamanho da janela. No toque (ou tela estreita) ela cabe na tela inteira. */
function sizes(touch?: boolean) {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const small = !!touch || vw < 640
  const IW = small ? Math.min(300, Math.round(vw * 0.42), Math.round(((vh - 16) * 600) / 838)) : 300
  const TW = small ? Math.min(260, vw - IW - 24) : 260
  const H = Math.round((IW * 838) / 600)
  return { vw, vh, small, IW, TW, W: IW + TW, H }
}

/** Onde a janela abre: do lado com mais espaço, sem cobrir o cursor; no toque, no centro. */
function place(h: Hover) {
  const { vw, vh, small, W, H } = sizes(h.touch)
  return {
    left: small ? Math.max(4, (vw - W) / 2) : h.x + 24 + W < vw ? h.x + 24 : Math.max(8, h.x - 24 - W),
    top: small ? Math.max(8, Math.min(vh * 0.12, vh - H - 8)) : Math.min(Math.max(8, h.y - H / 2), vh - H - 8),
  }
}

const inWindow = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('.hover-preview')
const typing = (t: EventTarget | null) => !!(t as HTMLElement | null)?.closest?.('input:not([type=checkbox]), textarea, select, [contenteditable="true"]')

/**
 * Mostra a carta grande ao passar o mouse sobre qualquer elemento com data-card-id
 * (tabuleiro virtual, mão, deck, montador de deck). No celular, ao segurar a carta.
 * Travar (botão direito na carta, tecla T ou o alfinete no celular) deixa a janela aberta até o jogador fechar.
 */
export function HoverPreview() {
  const [byId, setById] = useState<Map<string, Card> | null>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const [pin, setPin] = useState<Pin | null>(null)
  const now = useRef({ hover, pin })
  useEffect(() => {
    now.current = { hover, pin }
  })

  useEffect(() => {
    loadCatalog()
      .then((all) => setById(new Map(all.map((c) => [c.id, c]))))
      .catch(() => {})
    let dragging = false
    const lock = (h: Hover) => {
      setPin({ id: h.id, touch: h.touch, ...place(h) })
      setHover(null)
    }
    const over = (e: MouseEvent) => {
      // Dentro da janela aberta por toque (o celular também manda "mousemove" no toque): continua aberta.
      if (inWindow(e.target)) return setHover((h) => (h?.touch ? h : null))
      // Segurando o botão (arrastando uma carta): sem zoom.
      if (dragging || e.buttons & 1) return setHover(null)
      const el = (e.target as HTMLElement | null)?.closest?.('[data-card-id]') as HTMLElement | null
      if (!el) return setHover(null)
      setHover({ id: el.dataset.cardId!, x: e.clientX, y: e.clientY })
    }
    const leave = (e: Event) => {
      if (!inWindow(e.target)) setHover(null)
    }
    // Celular: segurar a carta mostra a carta grande (em vez do menu do navegador de copiar/baixar imagem).
    // Computador: botão direito trava a janela da carta.
    const menu = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null
      const el = t?.closest?.('[data-card-id]') as HTMLElement | null
      if (!el && t?.tagName !== 'IMG') return
      e.preventDefault()
      if (!el || dragging) return
      const h = { id: el.dataset.cardId!, x: e.clientX, y: e.clientY }
      if ((e as PointerEvent).pointerType !== 'mouse' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window)) setHover({ ...h, touch: true })
      // No montador de deck o botão direito já tira uma cópia: lá, só a tecla T.
      else if (!el.closest('.db-card')) lock(h)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setPin(null)
      if (e.key.toLowerCase() !== 't' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return
      const c = now.current
      if (c.hover) lock(c.hover)
      else if (c.pin) setPin(null)
    }
    const touchClose = (e: Event) => {
      if (!inWindow(e.target)) setHover((h) => (h?.touch ? null : h))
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
    window.addEventListener('keydown', key)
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
      window.removeEventListener('keydown', key)
    }
  }, [])

  return (
    <>
      {pin && <CardWindow key={`pin-${pin.id}`} id={pin.id} card={byId?.get(pin.id)} touch={pin.touch} at={pin} pinned onMove={(left, top) => setPin((p) => p && { ...p, left, top })} onClose={() => setPin(null)} />}
      {/* A carta travada já está na tela: não abre outra igual por cima. */}
      {hover && hover.id !== pin?.id && (
        <CardWindow
          id={hover.id}
          card={byId?.get(hover.id)}
          touch={hover.touch}
          at={place(hover)}
          onPin={() => {
            setPin({ id: hover.id, touch: hover.touch, ...place(hover) })
            setHover(null)
          }}
          onClose={() => setHover(null)}
        />
      )}
    </>
  )
}

type WindowProps = {
  id: string
  card?: Card
  touch?: boolean
  at: { left: number; top: number }
  pinned?: boolean
  onMove?: (left: number, top: number) => void
  onPin?: () => void
  onClose: () => void
}

function CardWindow({ id, card, touch, at, pinned, onMove, onPin, onClose }: WindowProps) {
  const [detail, setDetail] = useState<CardDetail | null>(null)
  const pt = useCardLang() === 'pt'
  const tr = useCardText()
  // Texto do efeito da carta (carregado uma vez por carta).
  useEffect(() => {
    if (!card || !hasText(card)) return
    let live = true
    void loadDetail(card).then((d) => live && setDetail(d))
    return () => {
      live = false
    }
  }, [card])

  const { vw, vh, small, IW, TW, W, H } = sizes(touch)
  // Travada: não sai da tela (nem quando a tela muda de tamanho).
  const left = pinned ? Math.max(4, Math.min(at.left, vw - W - 4)) : at.left
  const top = pinned ? Math.max(4, Math.min(at.top, vh - 60)) : at.top
  const drag = (e: React.PointerEvent) => {
    if (!pinned || !onMove || e.button || (e.target as HTMLElement).closest('button, .hp-body')) return
    e.preventDefault()
    const dx = e.clientX - left
    const dy = e.clientY - top
    const move = (ev: PointerEvent) => onMove(Math.max(4, Math.min(ev.clientX - dx, window.innerWidth - W - 4)), Math.max(4, Math.min(ev.clientY - dy, window.innerHeight - 60)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const d = detail?.id === id ? detail : null
  const trigger = d?.trigger?.replace(/^\s*\[Trigger\]\s*/, '')
  const canUse = pinned || touch
  /** Carta de outro jogo: os dados vêm do registro. */
  const other = !!card && cardFacts(card) !== null
  return (
    <div className={`hover-preview with-text ${touch ? 'touch' : ''} ${pinned ? 'pinned' : ''}`} style={{ left, top, width: W }} onPointerDown={drag}>
      <div className="hp-img" style={{ width: IW }}>
        <CardImg key={id} id={id} alt={card?.name ?? id} card={card} />
      </div>
      {card && (
        <div className="hp-text" style={{ width: TW, maxHeight: small ? Math.min(Math.max(H, vh * 0.6), vh - 16) : H }}>
          {canUse ? (
            <div className="hp-bar">
              {hasText(card) ? <CardLangFlags /> : !other && <OfficialLink id={card.id} />}
              <span className="hp-grow" />
              {!pinned && (
                <button type="button" onClick={onPin} title="Deixar esta janela aberta">
                  Travar
                </button>
              )}
              <button type="button" className="hp-close" onClick={onClose} aria-label="Fechar a janela da carta" title="Fechar (Esc)">
                <Icon name="close" size={18} />
              </button>
            </div>
          ) : null}
          <div className="hp-body">
            <strong>{pt ? card.name : (card.enName ?? card.name)}</strong>
            {other ? (
              <>
                <span className="muted small">{cardTag(card.id, card)}</span>
                <CardFacts card={card} className="hp-facts" />
              </>
            ) : (
              <>
                <span className="muted small">
                  {card.id} · {pt ? categoryPt(card.category) : card.category} · {card.colors.map((c) => (pt ? colorPt(c) : c)).join('/')}
                </span>
                <span className="small">
                  {card.cost != null && <>{card.category === 'Leader' ? 'Vida' : 'Custo'} {card.cost}</>}
                  {card.power != null && <> · Poder {card.power}</>}
                  {card.counter ? <> · Counter +{card.counter}</> : null}
                </span>
                {card.types.length > 0 && <span className="muted small">{card.types.join(' / ')}</span>}
              </>
            )}
            {!hasText(card) ? null : d?.effect && d.effect !== '-' ? <p translate="no">{tr(d.effect)}</p> : <p>{d ? 'Sem efeito.' : 'Carregando o texto…'}</p>}
            {!other && !hasText(card) && <KeywordHelp text={keywordText(card)} />}
            {trigger && (
              <p translate="no">
                <b>[Trigger]</b> {tr(trigger)}
              </p>
            )}
            {d && !other && <KeywordHelp text={`${d.effect ?? ''} ${d.trigger ? '[Trigger]' : ''}`} />}
          </div>
          {!canUse && (
            <div className="hp-hint">
              <kbd>T</kbd> {hasText(card) ? 'trava a janela e mostra os idiomas' : 'trava a janela, para abrir o link da carta oficial'}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
