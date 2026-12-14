import { useEffect, useRef, useState } from 'react'
import { useRecognition, type Tracked } from '../lib/useRecognition'
import { englishImg, type Card } from '../lib/cards'
import { CardImg } from './CardImg'
import { FACELESS, ZONES, zoneAt } from '../lib/zones'

/** Ensina ao app qual é a carta clicada; devolve false se não havia carta detectada ali. */
export type Teach = (card: Card) => boolean

type Props = {
  stream: MediaStream | null
  muted?: boolean
  mirror?: boolean
  label: string
  placeholder?: string
  controls?: boolean
  className?: string
  /** Liga o reconhecimento automático das cartas neste vídeo. */
  recognize?: boolean
  /** Clique numa área sem carta reconhecida: recorte (dataURL) da região clicada e função para ensinar o app. */
  onPick?: (crop: string, teach: Teach) => void
  /** Mostra as zonas do playmat por cima do vídeo (valor inicial). */
  zones?: boolean
  /** Recebe as cartas reconhecidas e o tamanho do vídeo a cada análise. */
  onTracks?: (tracks: Tracked[], size: { w: number; h: number }) => void
  /** Clique numa carta reconhecida. */
  onCardClick?: (card: Card, crop: string, teach: Teach) => void
  /** Desenha a imagem digital de cada carta reconhecida por cima do vídeo. */
  overlayCards?: boolean
}

/** Posição de uma carta digital sobre o quadrilátero reconhecido (centro, tamanho e ângulo). */
function cardPlacement(q: { x: number; y: number }[]) {
  const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4
  const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4
  const e1 = { x: q[1].x - q[0].x, y: q[1].y - q[0].y }
  const e2 = { x: q[3].x - q[0].x, y: q[3].y - q[0].y }
  const l1 = Math.hypot(e1.x, e1.y)
  const l2 = Math.hypot(e2.x, e2.y)
  const a1 = (Math.atan2(e1.y, e1.x) * 180) / Math.PI
  return l1 <= l2 ? { cx, cy, w: l1, h: l2, angle: a1 } : { cx, cy, w: l2, h: l1, angle: a1 - 90 }
}

export function VideoView(p: Props) {
  const { stream, muted, mirror, label, placeholder, controls, className, onPick, onCardClick } = p
  const ref = useRef<HTMLVideoElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [rotate, setRotate] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [origin, setOrigin] = useState({ x: 0.5, y: 0.5 })
  const [auto, setAuto] = useState(true)
  const [hover, setHover] = useState<{ t: Tracked; x: number; y: number } | null>(null)
  const [showZones, setShowZones] = useState(!!p.zones)
  const recognizing = !!p.recognize && auto && !!stream
  const { tracks, busyMs, teachAt } = useRecognition(ref, recognizing)

  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])

  const { onTracks } = p
  useEffect(() => {
    const v = ref.current
    onTracks?.(tracks, { w: v?.videoWidth || 1280, h: v?.videoHeight || 720 })
  }, [tracks, onTracks])

  /** Converte o clique (tela) em ponto do elemento <video> sem zoom/giro. */
  const toVideoEl = (e: React.MouseEvent) => {
    const r = frameRef.current!.getBoundingClientRect()
    const px = e.clientX - r.left
    const py = e.clientY - r.top
    const ox = origin.x * r.width
    const oy = origin.y * r.height
    const sign = rotate ? -1 : 1
    return { r, px, py, qx: ox + (sign * (px - ox)) / zoom, qy: oy + (sign * (py - oy)) / zoom }
  }

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = ref.current
    if (!controls || !v) return
    const { r, px, py, qx, qy } = toVideoEl(e)
    if (zoom > 1 || !onPick) setOrigin({ x: px / r.width, y: py / r.height })
    if (onPick && v.videoWidth) {
      const pt = toVideoPx(v, r.width, r.height, qx, qy)
      onPick(cropAt(v, r.width, r.height, qx, qy, rotate), (c) => teachAt(pt, c))
    }
  }

  const clickCard = (e: React.MouseEvent, t: Tracked) => {
    e.stopPropagation()
    const v = ref.current
    if (!v || !t.card || !onCardClick) return
    const { r, qx, qy } = toVideoEl(e)
    const pt = toVideoPx(v, r.width, r.height, qx, qy)
    onCardClick(t.card, cropAt(v, r.width, r.height, qx, qy, rotate), (c) => teachAt(pt, c))
  }

  const moveHover = (e: React.MouseEvent, t: Tracked) => {
    const r = frameRef.current!.getBoundingClientRect()
    setHover({ t, x: e.clientX - r.left, y: e.clientY - r.top })
  }

  const transform = [rotate ? 'rotate(180deg)' : '', mirror ? 'scaleX(-1)' : '', `scale(${zoom})`].filter(Boolean).join(' ')
  const vw = ref.current?.videoWidth || 1280
  const vh = ref.current?.videoHeight || 720
  // Na área de DON!!, deck e lixo não mostramos identificação (lá ficam DON!! e cartas viradas).
  const recognized = tracks.filter((t) => {
    if (!t.card) return false
    const v = ref.current
    if (!v?.videoWidth) return true
    const z = zoneAt((t.quad[0].x + t.quad[2].x) / 2 / v.videoWidth, (t.quad[0].y + t.quad[2].y) / 2 / v.videoHeight)
    return !z || !FACELESS.has(z)
  })

  return (
    <div className={`video ${className ?? ''}`}>
      <div ref={frameRef} className={`video-frame ${onPick ? 'pickable' : ''}`} onClick={onClick} onMouseLeave={() => setHover(null)}>
        {stream ? (
          <div className="video-stage" style={{ transform, transformOrigin: `${origin.x * 100}% ${origin.y * 100}%` }}>
            <video ref={ref} autoPlay playsInline muted={muted} />
            {showZones && (
              <svg className="overlay-svg zones-svg" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet">
                {ZONES.map((z) => (
                  <g key={z.id}>
                    <rect className="zone" x={z.x * vw} y={z.y * vh} width={z.w * vw} height={z.h * vh} rx={vh * 0.015} />
                    <text className="zone-label" x={(z.x + 0.008) * vw} y={(z.y + 0.035) * vh} fontSize={vh * 0.028}>
                      {z.label}
                    </text>
                  </g>
                ))}
              </svg>
            )}
            {recognizing && (
              <svg className="overlay-svg" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet">
                {p.overlayCards &&
                  recognized.map((t) => {
                    const pl = cardPlacement(t.quad)
                    return (
                      <image
                        key={'img' + t.key}
                        href={englishImg(t.card!.id)}
                        x={-pl.w / 2}
                        y={-pl.h / 2}
                        width={pl.w}
                        height={pl.h}
                        preserveAspectRatio="none"
                        transform={`translate(${pl.cx} ${pl.cy}) rotate(${pl.angle})`}
                        style={{ pointerEvents: 'none' }}
                      />
                    )
                  })}
                {recognized.map((t) => (
                  <polygon
                    key={t.key}
                    className={`card-box ${t.confident ? 'sure' : 'maybe'} ${hover?.t.key === t.key ? 'hot' : ''}`}
                    points={t.quad.map((q) => `${q.x},${q.y}`).join(' ')}
                    onMouseMove={(e) => moveHover(e, t)}
                    onMouseLeave={() => setHover(null)}
                    onClick={(e) => clickCard(e, t)}
                  />
                ))}
              </svg>
            )}
          </div>
        ) : (
          <div className="video-empty">{placeholder ?? 'Sem vídeo'}</div>
        )}
        {hover?.t.card && (
          <div
            className="hover-card"
            style={{
              left: hover.x > (frameRef.current?.clientWidth ?? 0) / 2 ? hover.x - 276 : hover.x + 16,
              top: Math.max(8, Math.min(hover.y - 180, (frameRef.current?.clientHeight ?? 400) - 400)),
            }}
          >
            <CardImg key={hover.t.card.id} id={hover.t.card.id} alt={hover.t.card.name} card={hover.t.card} />
            <div className="hover-name">
              {hover.t.card.name} <span className="muted">{hover.t.card.id}</span>
              {!hover.t.confident && <span className="maybe-tag">provável</span>}
              {hover.t.taught && <span className="maybe-tag">corrigida</span>}
            </div>
            <div className="hover-hint">Clique para fixar ou corrigir</div>
          </div>
        )}
      </div>
      <div className="video-bar">
        <span className="video-label">{label}</span>
        {stream && (
          <span className="video-tools">
            <button className={showZones ? 'on' : ''} onClick={() => setShowZones((z) => !z)} title="Mostrar onde colocar cada carta">
              ▦ Zonas
            </button>
            {p.recognize && (
              <button className={auto ? 'on' : ''} onClick={() => setAuto((a) => !a)} title="Reconhecer cartas automaticamente">
                🔎 Auto {auto ? `(${recognized.length})` : 'desligado'}
              </button>
            )}
            {controls && (
              <button onClick={() => setRotate((r) => !r)} title="Girar 180°">
                ⟳ Girar
              </button>
            )}
            {controls && [1, 1.5, 2, 3].map((z) => (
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
        <div className="hint">
          Passe o mouse sobre uma carta destacada para ver a carta oficial. Clique para fixar ou corrigir; numa carta sem destaque, para buscar. O app aprende com as correções.
          {recognizing && busyMs > 0 ? ` (análise: ${busyMs} ms)` : ''}
        </div>
      )}
    </div>
  )
}

/** Ponto do elemento → pixel do vídeo (object-fit: contain). */
function toVideoPx(v: HTMLVideoElement, W: number, H: number, x: number, y: number) {
  const s = Math.min(W / v.videoWidth, H / v.videoHeight)
  return { x: (x - (W - v.videoWidth * s) / 2) / s, y: (y - (H - v.videoHeight * s) / 2) / s }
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
