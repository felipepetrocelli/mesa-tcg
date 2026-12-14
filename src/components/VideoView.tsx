import { useEffect, useRef, useState } from 'react'

type Props = {
  stream: MediaStream | null
  muted?: boolean
  mirror?: boolean
  label: string
  placeholder?: string
  controls?: boolean
  className?: string
  /** Chamado ao clicar no vídeo, com um recorte (dataURL) da região clicada. */
  onPick?: (crop: string) => void
}

export function VideoView({ stream, muted, mirror, label, placeholder, controls, className, onPick }: Props) {
  const ref = useRef<HTMLVideoElement>(null)
  const [rotate, setRotate] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [origin, setOrigin] = useState({ x: 0.5, y: 0.5 })

  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = ref.current
    if (!controls || !v) return
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    const py = e.clientY - r.top

    // Desfaz zoom e giro para achar o ponto no elemento <video> sem transformação.
    const ox = origin.x * r.width
    const oy = origin.y * r.height
    const sign = rotate ? -1 : 1
    const qx = ox + (sign * (px - ox)) / zoom
    const qy = oy + (sign * (py - oy)) / zoom

    if (zoom > 1 || !onPick) setOrigin({ x: px / r.width, y: py / r.height })
    if (onPick && v.videoWidth) onPick(cropAt(v, r.width, r.height, qx, qy, rotate))
  }

  const transform = [rotate ? 'rotate(180deg)' : '', mirror ? 'scaleX(-1)' : '', `scale(${zoom})`]
    .filter(Boolean)
    .join(' ')

  return (
    <div className={`video ${className ?? ''}`}>
      <div className={`video-frame ${onPick ? 'pickable' : ''}`} onClick={onClick}>
        {stream ? (
          <video
            ref={ref}
            autoPlay
            playsInline
            muted={muted}
            style={{ transform, transformOrigin: `${origin.x * 100}% ${origin.y * 100}%` }}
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
                  if (z === 1) setOrigin({ x: 0.5, y: 0.5 })
                }}
              >
                {z}x
              </button>
            ))}
          </span>
        )}
      </div>
      {controls && onPick && stream && (
        <div className="hint">Clique numa carta para identificar. Com zoom, o clique também centraliza.</div>
      )}
    </div>
  )
}

/** Recorta um quadrado em volta do ponto (coordenadas do elemento) a partir do quadro atual do vídeo. */
function cropAt(v: HTMLVideoElement, W: number, H: number, x: number, y: number, rotate: boolean): string {
  const vw = v.videoWidth
  const vh = v.videoHeight
  const s = Math.min(W / vw, H / vh) // object-fit: contain
  const offX = (W - vw * s) / 2
  const offY = (H - vh * s) / 2
  const vx = (x - offX) / s
  const vy = (y - offY) / s
  const side = Math.round(Math.min(vw, vh) * 0.45)
  const sx = Math.max(0, Math.min(vw - side, vx - side / 2))
  const sy = Math.max(0, Math.min(vh - side, vy - side / 2))
  const out = 360
  const c = document.createElement('canvas')
  c.width = out
  c.height = out
  const g = c.getContext('2d')!
  if (rotate) {
    g.translate(out, out)
    g.rotate(Math.PI)
  }
  g.drawImage(v, sx, sy, side, side, 0, 0, out, out)
  return c.toDataURL('image/jpeg', 0.85)
}
