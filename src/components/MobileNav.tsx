import { useEffect, useState } from 'react'

/** Celular: botão que abre e fecha o painel lateral (registro, turno, opções), que vira uma gaveta. */
export function MobileNav() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    document.body.classList.toggle('mob-side-open', open)
    return () => document.body.classList.remove('mob-side-open')
  }, [open])
  return (
    <>
      <button className={`mob-nav ${open ? 'on' : ''}`} onClick={() => setOpen((o) => !o)} title={open ? 'Fechar o painel' : 'Abrir o painel (registro, opções, sair)'}>
        {open ? '✕' : '☰'}
      </button>
      {open && <div className="mob-shade" onClick={() => setOpen(false)} />}
    </>
  )
}
