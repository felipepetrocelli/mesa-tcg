import { Icon } from '../../shared/Icon'
import { useEffect, useRef, useState } from 'react'
import { sfx } from '../../shared/sfx'

/** Reações rápidas: o mesmo texto aparece numa bolha para os dois jogadores. */
export const EMOTES = ['👍 Boa jogada!', '🤝 GG', '🤔 Pensando…', '⏳ Um momento', '😂', '😮', '🔥', '😅 Ops!'] as const

export type EmoteShow = { text: string; from: 'me' | 'opp'; key: number }

/** Botão 😀 com a lista de reações. */
export function EmoteButton({ onSend }: { onSend: (text: string) => void }) {
  const [open, setOpen] = useState(false)
  const last = useRef(0)
  return (
    <div className={`emote-box ${open ? 'open' : ''}`}>
      {open && (
        <div className="emote-list">
          {EMOTES.map((e) => (
            <button
              key={e}
              onClick={() => {
                if (Date.now() - last.current < 1500) return
                last.current = Date.now()
                onSend(e)
                setOpen(false)
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <button className="emote-toggle" title="Reações rápidas para o oponente" onClick={() => setOpen((o) => !o)}>
        {open ? '✕' : <Icon name="smile" />}
      </button>
    </div>
  )
}

/** Bolha da reação (some depois de 3 s). Do oponente: em cima; minha: embaixo. */
export function EmoteBubble({ show }: { show: EmoteShow | null }) {
  const [cur, setCur] = useState<EmoteShow | null>(null)
  useEffect(() => {
    if (!show) return
    setCur(show)
    if (show.from === 'opp') sfx('notify')
    const t = setTimeout(() => setCur((c) => (c?.key === show.key ? null : c)), 3000)
    return () => clearTimeout(t)
  }, [show])
  if (!cur) return null
  return <div className={`emote-bubble ${cur.from}`}>{cur.text}</div>
}
