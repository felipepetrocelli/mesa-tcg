import { Icon } from './Icon'
import { useState } from 'react'

/** Botão "Copiar" que avisa se deu certo. */
export function CopyButton({ text, label = 'Copiar', className = 'small-btn' }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setState('ok')
    } catch {
      setState('fail')
    }
  }
  return (
    <button type="button" className={className} onClick={() => void copy()}>
      <Icon name={state === 'ok' ? 'check' : 'copy'} size={15} /> {state === 'ok' ? 'Copiado' : state === 'fail' ? 'Não deu: copie à mão' : label}
    </button>
  )
}
