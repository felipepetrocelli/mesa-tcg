import { useState, type ReactNode } from 'react'
import { Dialog } from '../../shared/Dialog'
import { Icon } from '../../shared/Icon'
import { useCompact } from '../../shared/usePhone'

/**
 * Botões de uma zona da mesa. No PC ficam todos à mostra; no celular fica só o principal, em tamanho de dedo,
 * e os outros abrem numa janela com botões grandes.
 */
export function ZoneBtns({ title, main, children }: { title: string; main?: ReactNode; children: ReactNode }) {
  const compact = useCompact()
  const [open, setOpen] = useState(false)
  if (!compact)
    return (
      <div className="a-btns">
        {main}
        {children}
      </div>
    )
  return (
    <div className="a-btns">
      {main}
      <button className="mini" onClick={() => setOpen(true)} title={`Mais ações: ${title}`} aria-label={`Mais ações: ${title}`}>
        <Icon name="more" size={18} />
      </button>
      {open && (
        <Dialog className="zone-menu" title={title} onClose={() => setOpen(false)}>
          <div className="zone-acts" onClick={() => setOpen(false)}>
            {children}
          </div>
        </Dialog>
      )}
    </div>
  )
}
