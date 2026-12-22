import { SMOOTH } from '../../shared/motion'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { defensePlan, nextTip, type DefensePlan, type GuidedCtx, type Way } from './guided'

/** Primeiro caminho da dica que vale para o que está na tela agora. */
const wayNow = (ways: Way[] | undefined) => ways?.find((w) => !w.when || document.querySelector(w.when))

/** Treinador da primeira partida guiada: a caixa com o próximo passo e o destaque de onde clicar. */
export function GuidedCoach({ ctx }: { ctx: Omit<GuidedCtx, 'plan'> }) {
  const [seen, setSeen] = useState<Set<string>>(() => new Set())
  const learn = (k: string) => setSeen((s) => (s.has(k) ? s : new Set(s).add(k)))

  // O jeito de defender é escolhido uma vez por ataque e não muda no meio da janela.
  const planRef = useRef<{ n: number; plan: DefensePlan } | null>(null)
  if (ctx.battle?.mine && planRef.current?.n !== ctx.battle.n) planRef.current = { n: ctx.battle.n, plan: defensePlan({ ...ctx, plan: null }, seen) }
  const tip = nextTip({ ...ctx, plan: ctx.battle?.mine ? (planRef.current?.plan ?? null) : null }, seen)

  // Passo feito: na próxima vez o texto do mesmo assunto é mais curto.
  const last = useRef<{ id: string; topic: string; info?: boolean } | null>(null)
  useEffect(() => {
    const l = last.current
    if (l && l.id !== tip?.id && !l.info) learn(l.topic)
    last.current = tip ? { id: tip.id, topic: tip.topic, info: tip.info } : null
  }, [tip])

  // Destaque: a tela muda sem avisar (menu da carta, janelas), então confere de tempo em tempo.
  const [now, setNow] = useState({ id: '', text: '' })
  const [low, setLow] = useState(false)
  const tipRef = useRef(tip)
  useEffect(() => {
    tipRef.current = tip
  })
  useEffect(() => {
    let cur: HTMLElement | null = null
    const look = () => {
      const t = tipRef.current
      const w = wayNow(t?.ways)
      const el = w ? document.querySelector<HTMLElement>(w.hi) : null
      const text = w?.text ?? t?.text ?? ''
      setNow((v) => (v.id === t?.id && v.text === text ? v : { id: t?.id ?? '', text }))
      if (el !== cur) {
        cur?.removeAttribute('data-guided')
        el?.setAttribute('data-guided', '')
        cur = el
        if (el) {
          el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: SMOOTH })
        }
      }
      // No celular a caixa fica do lado oposto ao destaque.
      if (el) {
        const r = el.getBoundingClientRect()
        setLow(r.top + r.height / 2 < innerHeight * 0.45)
      }
    }
    look()
    const iv = setInterval(look, 200)
    return () => {
      clearInterval(iv)
      cur?.removeAttribute('data-guided')
    }
  }, [])

  if (!tip) return null
  return createPortal(
    <div className={`gd-coach ${low ? 'low' : ''}`} role="status" aria-live="polite">
      <strong className="gd-title">{tip.title}</strong>
      <p>{now.id === tip.id ? now.text : tip.text}</p>
      {(tip.info || tip.skip) && (
        <div className="row">
          {tip.info && (
            <button className="primary gd-ok" onClick={() => learn(tip.id)}>
              Entendi
            </button>
          )}
          {tip.skip && (
            <button className="link-btn gd-skip" onClick={() => learn(`skip:${/^atk/.test(tip.id) ? tip.id : tip.id.split(':')[0]}`)}>
              Pular esta dica
            </button>
          )}
        </div>
      )}
    </div>,
    document.body,
  )
}
