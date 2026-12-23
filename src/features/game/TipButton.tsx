import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EN } from '../../i18n'
import { Icon } from '../../shared/Icon'
import { SMOOTH } from '../../shared/motion'
import type { Tip } from './advise'
import './tip.css'

type Props = {
  /** Calcula a dica; null = não deu (robô difícil indisponível). */
  ask: () => Promise<Tip | null>
  /** A dica vale para esta situação: mudou, some. */
  at: unknown
  /** Fora das janelas: a dica aparece solta, no canto da tela. */
  float?: boolean
  disabled?: boolean
}

/** Botão "Dica" do treino: mostra o que o robô difícil faria agora, e por quê. */
export function TipButton({ ask, at, float, disabled }: Props) {
  const [got, setGot] = useState<{ at: unknown; tip: Tip | null | 'wait' } | null>(null)
  const atRef = useRef(at)
  useEffect(() => {
    atRef.current = at
  })
  const now = got && got.at === at && !disabled ? got.tip : undefined
  const wait = now === 'wait'
  const tip = now && now !== 'wait' ? now : null
  const run = async () => {
    setGot({ at, tip: 'wait' })
    const t = await ask()
    // A mesa mudou enquanto o robô pensava: a resposta não serve mais.
    if (atRef.current === at) setGot({ at, tip: t })
  }

  // Destaca na mesa (e na janela de defesa) as cartas da dica.
  useEffect(() => {
    if (!tip?.uids.length) return
    const sel = tip.uids.map((u) => `[data-uid="${CSS.escape(u)}"], [data-tip-uid="${CSS.escape(u)}"]`).join()
    const on = new Set<Element>()
    const look = () =>
      document.querySelectorAll(sel).forEach((el) => {
        el.setAttribute('data-tip', '')
        on.add(el)
      })
    look()
    const iv = setInterval(look, 300)
    return () => {
      clearInterval(iv)
      on.forEach((el) => el.removeAttribute('data-tip'))
    }
  }, [tip])

  // Janela de defesa ou de efeito cheia: a dica nasce abaixo do que aparece, então rola até ela.
  const boxRef = useRef<HTMLDivElement>(null)
  const shown = now !== undefined && !wait
  useEffect(() => {
    if (shown && !float) boxRef.current?.scrollIntoView({ block: 'nearest', behavior: SMOOTH })
  }, [shown, float])

  const box = now !== undefined && !wait && (
    <div ref={boxRef} className={`tip-box ${float ? 'float' : ''}`} role="status">
      <div className="tip-head">
        <Icon name="bulb" size={18} />
        <strong>{tip ? tip.text : 'Não consegui calcular desta vez.'}</strong>
        <button className="tip-x" onClick={() => setGot(null)} aria-label="Fechar a dica">
          <Icon name="close" size={16} />
        </button>
      </div>
      {tip && tip.why.length > 0 && (
        <ul>
          {tip.why.map((w) => (
            <li key={w}>{EN ? w.replace(/(\d),(\d)/g, '$1.$2') : w}</li>
          ))}
        </ul>
      )}
      {tip && tip.odds.length > 1 && (
        <div className="tip-odds">
          <span className="muted small">Chance de vitória, em partidas simuladas</span>
          {tip.odds.map((o, i) => (
            <div key={o.text} className={i ? '' : 'on'}>
              <span>{o.text}</span>
              <b>{Math.round(o.win * 100)}%</b>
            </div>
          ))}
          {tip.close && <span className="small">Diferença pequena demais para ter certeza: as outras opções também servem.</span>}
        </div>
      )}
    </div>
  )
  return (
    <>
      <button className="tip-btn" onClick={() => void run()} disabled={disabled || wait} title="Mostra o que o robô difícil faria no seu lugar, e por quê">
        <Icon name="bulb" size={16} /> {wait ? 'Pensando…' : 'Dica'}
      </button>
      {box && (float ? createPortal(box, document.body) : box)}
    </>
  )
}
