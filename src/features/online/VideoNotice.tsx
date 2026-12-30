/** Aviso no canto do vídeo quando ele está lento: diz de quem é o problema e o que fazer. */
import { useState, type ReactNode } from 'react'
import { Icon } from '../../shared/Icon'
import type { OppVideo } from './roomMessages'
import type { SlowCause } from './videoHealth'
import './videoNotice.css'

/** Fechado, só volta se o motivo mudar (ou se o problema passar e voltar). */
function Notice({ why, children }: { why: string; children: ReactNode }) {
  const [closed, setClosed] = useState('')
  if (closed === why) return null
  return (
    <div className="video-notice" role="status">
      <Icon name="report" size={18} />
      <span>{children}</span>
      <button
        onClick={(e) => {
          e.stopPropagation()
          setClosed(why)
        }}
        title="Fechar o aviso"
        aria-label="Fechar o aviso"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  )
}

const MINE: Record<SlowCause, [string, string]> = {
  net: ['Sua internet está fraca', 'A imagem foi simplificada para não travar. Chegue perto do Wi-Fi ou use o cabo.'],
  pc: ['Seu aparelho está sobrecarregado', 'O seu vídeo está lento para o oponente. Feche outros programas e abas.'],
  cam: ['Sua câmera está lenta', 'Quase sempre é pouca luz. Acenda uma luz acima da mesa.'],
}

export function MyVideoNotice({ cause }: { cause: SlowCause }) {
  const [title, tip] = MINE[cause]
  return (
    <Notice why={cause}>
      <b>{title}</b>
      <small>{tip}</small>
    </Notice>
  )
}

const OPP: Record<SlowCause, string> = {
  net: 'internet fraca do outro lado',
  pc: 'aparelho sobrecarregado do outro lado',
  cam: 'câmera lenta, talvez por pouca luz na mesa',
}

export function OppVideoNotice({ name, video, stalled }: { name: string; video: OppVideo; stalled: boolean }) {
  // Sem câmera de verdade vem uma imagem parada, e app antigo não conta como está: nos dois casos não há o que avisar.
  if (!video.cam || (!stalled && !video.slow)) return null
  return (
    <Notice why={video.slow ?? 'stall'}>
      <b>
        Vídeo de <span translate="no">{name}</span>
      </b>
      <small>{video.slow ? OPP[video.slow] : 'imagem quase parada'}</small>
    </Notice>
  )
}
