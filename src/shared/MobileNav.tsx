import { useEffect, useState } from 'react'
import { Icon } from './Icon'
import { useWindow } from './windows'

const CLOSE = 'mesa:close-side'
/** Fecha a gaveta: o próximo toque é na mesa (marcador escolhido). */
export const closeSide = () => window.dispatchEvent(new Event(CLOSE))

/** Celular: botão que abre e fecha o painel lateral (registro, turno, opções), que vira uma gaveta. */
export function MobileNav() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    document.body.classList.toggle('mob-side-open', open)
    return () => document.body.classList.remove('mob-side-open')
  }, [open])
  useEffect(() => {
    const close = () => setOpen(false)
    window.addEventListener(CLOSE, close)
    return () => window.removeEventListener(CLOSE, close)
  }, [])
  useWindow(() => setOpen(false), { on: open, esc: false })
  return (
    <>
      <button className={`mob-nav ${open ? 'on' : ''}`} onClick={() => setOpen((o) => !o)} title={open ? 'Fechar o painel' : 'Abrir o painel (registro, opções, sair)'}>
        <Icon name={open ? 'close' : 'menu'} size={22} />
      </button>
      {open && <div className="mob-shade" onClick={() => setOpen(false)} />}
    </>
  )
}
