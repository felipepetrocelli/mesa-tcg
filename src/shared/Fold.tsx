import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

/** Seção do painel lateral que abre e fecha. */
export function Fold({ title, open, onToggle, grow, children }: { title: ReactNode; open: boolean; onToggle: () => void; grow?: boolean; children: ReactNode }) {
  return (
    <section className={`fold ${open ? 'open' : ''} ${grow && open ? 'grow' : ''}`}>
      <button className="fold-head" onClick={onToggle}>
        <Icon name={open ? 'down' : 'next'} size={14} /> {title}
      </button>
      {open && <div className="fold-body">{children}</div>}
    </section>
  )
}

/** Toca a voz do oponente mesmo com o vídeo dele escondido. */
export function RemoteAudio({ stream }: { stream: MediaStream | null }) {
  const ref = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])
  return <audio ref={ref} autoPlay />
}
