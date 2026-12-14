import { useEffect, useRef, useState } from 'react'

type Props = {
  stream: MediaStream | null
  muted?: boolean
  mirror?: boolean
  label: string
  placeholder?: string
  controls?: boolean
  className?: string
}

export function VideoView({ stream, muted, mirror, label, placeholder, controls, className }: Props) {
  const ref = useRef<HTMLVideoElement>(null)
  const [rotate, setRotate] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [origin, setOrigin] = useState('50% 50%')

  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!controls || zoom === 1) return
    const r = e.currentTarget.getBoundingClientRect()
    let x = ((e.clientX - r.left) / r.width) * 100
    let y = ((e.clientY - r.top) / r.height) * 100
    if (rotate) {
      x = 100 - x
      y = 100 - y
    }
    setOrigin(`${x.toFixed(1)}% ${y.toFixed(1)}%`)
  }

  const transform = [rotate ? 'rotate(180deg)' : '', mirror ? 'scaleX(-1)' : '', `scale(${zoom})`]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={`video ${className ?? ''}`}>
      <div className="video-frame" onClick={onClick}>
        {stream ? (
          <video
            ref={ref}
            autoPlay
            playsInline
            muted={muted}
            style={{ transform, transformOrigin: origin }}
          />
        ) : (
          <div className="video-empty">{placeholder ?? 'Sem vídeo'}</div>
        )}
      </div>
      <div className="video-bar">
        <span className="video-label">{label}</span>
        {controls && stream && (
          <span className="video-tools">
            <button onClick={() => setRotate((r) => !r)} title="Girar 180°">
              ⟳ Girar
            </button>
            {[1, 1.5, 2, 3].map((z) => (
              <button
                key={z}
                className={zoom === z ? 'on' : ''}
                onClick={() => {
                  setZoom(z)
                  if (z === 1) setOrigin('50% 50%')
                }}
              >
                {z}x
              </button>
            ))}
          </span>
        )}
      </div>
      {controls && zoom > 1 && <div className="hint">Clique no vídeo para aproximar naquele ponto</div>}
    </div>
  )
}
