import { useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import { useWindow } from './windows'
import './dialog.css'

type Props = {
  title: ReactNode
  icon?: IconName
  /** Classe da janela (largura e conteúdo de cada tela). */
  className?: string
  overlayClass?: string
  /** Abas ou botões ao lado do título; no celular descem para uma linha própria. */
  actions?: ReactNode
  onClose: () => void
  /** Clicar fora não fecha (passo a passo, replay). */
  stay?: boolean
  children: ReactNode
}

/** Janela padrão do app: cabe na tela, rola por dentro, X sempre no canto e fecha com Esc ou Voltar. */
export function Dialog({ title, icon, className = '', overlayClass = '', actions, onClose, stay, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  useWindow(onClose, { box })
  return createPortal(
    <div
      className={`overlay ${overlayClass}`}
      onClick={(e) => {
        // O clique não pode chegar em quem abriu a janela (o React repassa mesmo fora da árvore da página).
        e.stopPropagation()
        if (!stay && e.target === e.currentTarget) onClose()
      }}
    >
      <div ref={box} className={`dialog ${className}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} tabIndex={-1}>
        <div className="dialog-head">
          <strong className="dialog-title">
            {icon && <Icon name={icon} size={19} />}
            <span>{title}</span>
          </strong>
          {actions && <div className="dialog-actions">{actions}</div>}
          <button className="dialog-x" onClick={onClose} title="Fechar" aria-label="Fechar">
            <Icon name="close" />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
