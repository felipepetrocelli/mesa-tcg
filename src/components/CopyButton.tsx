import { useState } from 'react'

/** Botão "Copiar" que avisa se deu certo. */
export function CopyButton({ text }: { text: string }) {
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
    <button type="button" className="small-btn" onClick={() => void copy()}>
      {state === 'ok' ? '✓ Copiado' : state === 'fail' ? 'Não deu: copie à mão' : '📋 Copiar'}
    </button>
  )
}
