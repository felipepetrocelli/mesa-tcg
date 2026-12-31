import { Icon } from '../../shared/Icon'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { hasEmptyMat, setEmptyMat, useRecognition, type Tracked } from './useRecognition'
import { englishImg, type Card } from '../decks/cards'
import { LIGHT_TEXT } from './light'
import { voiceOnlyStreams } from './media'
import { skipLight, useLight } from './useLight'
import { HAS_PHOTOS } from '../../games'
import { SAMPLE, hasSample } from '../../shared/officialArt'
import { ONE_PIECE } from '../../games/current'
import { clickToken, isAmount, placeToken } from './tokens'
import { FACELESS, PILES, ZONES, zoneAt } from './zones'
import type { Token } from '../../shared/types'
import type { SnapRef } from '../summary/useMoments'
import { CardLangFlags } from '../../shared/cardLang'

/** Ensina ao app qual é a carta clicada (null = não ler: DON!!, verso); devolve false se não havia carta detectada ali. */
export type Teach = (card: Card | null) => boolean

type Props = {
  stream: MediaStream | null
  muted?: boolean
  mirror?: boolean
  label: string
  placeholder?: string
  controls?: boolean
  /** Aproximar automaticamente na região das cartas (ligado por padrão). */
  autoFrame?: boolean
  /** Guarda a preferência de giro (180°) com esta chave; começa girado. */
  rotateKey?: string
  onFullscreen?: () => void
  className?: string
  /** Liga o reconhecimento automático das cartas neste vídeo. */
  recognize?: boolean
  /** De quem é a mesa deste vídeo (padrão: do oponente). Define a lista de deck e a foto de playmat vazio usadas na leitura. */
  side?: 'opp' | 'mine'
  /** Leitura opcional: começa desligada e a escolha do jogador fica guardada com esta chave. */
  recognizeKey?: string
  /** Avisa se a mesa está escura, com sombra ou com reflexo (antes da partida). */
  lightCheck?: boolean
  /** Fora da partida (coleção): só este vídeo é lido, sem pausa longa, e a mesa inteira vale, sem as zonas do playmat. */
  solo?: boolean
  /** Espera (ms) antes de ligar o reconhecimento. */
  recognizeWait?: number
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
  /** Marcadores (fichas, poder, contadores) desenhados sobre o vídeo. */
  tokens?: Token[]
  /** Se presente, o jogador pode colocar, mover e apagar marcadores. */
  onTokens?: (t: Token[]) => void
  /** Marcador escolhido na caixa lateral; clique no vídeo coloca. */
  tool?: Omit<Token, 'id' | 'x' | 'y'> | null
  onToolUsed?: () => void
  /** Soltar um atacante arrastado no vídeo: ponto (0..1) do quadro onde ele soltou. */
  onAtkDrop?: (n: { x: number; y: number }) => void
  /** Escolhendo o alvo do ataque: um clique no vídeo marca o ponto (chama onAtkDrop). */
  atkPick?: boolean
  /** Aviso no canto do vídeo (ex.: vídeo lento). */
  notice?: ReactNode
  /** Recebe a função que fotografa este vídeo, do jeito que está girado na tela (resumo da partida). */
  snapRef?: SnapRef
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

const HINT =
  'Passe o mouse sobre uma carta destacada para ver a carta oficial. Clique para fixar ou corrigir; numa carta sem destaque, para buscar. O app aprende com as correções.'

export function VideoView(p: Props) {
  const { stream, muted, mirror, label, placeholder, controls, className, onPick, onCardClick } = p
  const ref = useRef<HTMLVideoElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [rotate, setRotateState] = useState(() => (p.rotateKey ? localStorage.getItem(p.rotateKey) !== '0' : false))
  const setRotate = (f: (r: boolean) => boolean) =>
    setRotateState((r) => {
      const n = f(r)
      if (p.rotateKey) localStorage.setItem(p.rotateKey, n ? '1' : '0')
      return n
    })
  const [manualZoom, setZoom] = useState(1)
  const [manualOrigin, setOrigin] = useState({ x: 0.5, y: 0.5 })
  const [barHidden, setBarHiddenState] = useState(!!p.autoFrame)
  const setBarHidden = (v: boolean) => {
    localStorage.setItem('mesa.videoBarHidden', v ? '1' : '0')
    setBarHiddenState(v)
  }
  // Enquadrar começa desligado; a escolha do jogador fica lembrada no navegador.
  const [frameOn, setFrameOnState] = useState(() => !!p.autoFrame && localStorage.getItem('mesa.autoFrame') === '1')
  const setFrameOn = (f: boolean | ((a: boolean) => boolean)) =>
    setFrameOnState((a) => {
      const n = typeof f === 'function' ? f(a) : f
      localStorage.setItem('mesa.autoFrame', n ? '1' : '0')
      return n
    })
  const seen = useRef<{ x: number; y: number; at: number; key: number }[]>([])
  const [fit, setFit] = useState<{ s: number; x: number; y: number } | null>(null)
  const side = p.side ?? 'opp'
  const optKey = p.recognizeKey
  const [auto, setAutoState] = useState(() => !optKey || localStorage.getItem(optKey) === '1')
  const toggleAuto = () => {
    if (optKey) localStorage.setItem(optKey, auto ? '0' : '1')
    setHover(null)
    setAutoState(!auto)
  }
  const [emptyMat, setEmptyMat_] = useState(() => hasEmptyMat(side))
  const [hover, setHover] = useState<{ t: Tracked; x: number; y: number } | null>(null)
  const [showZones, setShowZones] = useState(!!p.zones)
  const recognizing = !!p.recognize && auto && !!stream
  const { tracks, busyMs, teachAt } = useRecognition(ref, recognizing, p.recognizeWait, side, p.solo)

  const [lightSkip, setLightSkip] = useState<string[]>([])
  const measured = useLight(ref, !!p.lightCheck && !!stream && !voiceOnlyStreams.has(stream))
  const light = measured && !lightSkip.includes(measured.kind) ? measured : null

  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.srcObject = stream
    if (!stream) return
    // O iPhone pode segurar o vídeo com som até um toque na tela, e pausa os vídeos quando o app sai da frente.
    const play = () => {
      if (v.paused && document.visibilityState === 'visible') void v.play().catch(() => {})
    }
    play()
    document.addEventListener('click', play, true)
    document.addEventListener('visibilitychange', play)
    return () => {
      document.removeEventListener('click', play, true)
      document.removeEventListener('visibilitychange', play)
    }
  }, [stream])

  const { onTracks, snapRef } = p
  useEffect(() => {
    if (!snapRef) return
    const snap = () => snapshot(ref.current, rotate)
    snapRef.current = snap
    return () => {
      if (snapRef.current === snap) snapRef.current = null
    }
  }, [snapRef, rotate])
  useEffect(() => {
    const v = ref.current
    onTracks?.(tracks, { w: v?.videoWidth || 1280, h: v?.videoHeight || 720 })
  }, [tracks, onTracks])

  // Enquadrar: aproxima a imagem na região onde estão as cartas, para a mesa aparecer grande.
  useEffect(() => {
    const v = ref.current
    const f = frameRef.current
    if (!frameOn || !v?.videoWidth || !f) return
    const now = Date.now()
    // guarda onde houve cartas nos últimos 15 s, para não cortar cartas que o reconhecimento perdeu por um instante
    for (const t of tracks)
      for (const q of t.quad) seen.current.push({ x: q.x, y: q.y, at: now, key: t.key })
    seen.current = seen.current.filter((pt) => now - pt.at < 15000).slice(-2000)
    // com poucas cartas vistas, não aproxima (evita cortar cartas que o reconhecimento ainda não achou)
    if (new Set(seen.current.map((pt) => pt.key)).size < 3) {
      setFit(null)
      return
    }
    const vw = v.videoWidth
    const vh = v.videoHeight
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const q of seen.current) {
      x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y)
    }
    // margem para caber cartas novas ao redor e tamanho mínimo (não aproximar demais numa carta só)
    const pad = 0.1 * Math.max(vw, vh)
    let bw = Math.max(x1 - x0 + 2 * pad, vw * 0.62)
    let bh = Math.max(y1 - y0 + 2 * pad, vh * 0.62)
    const cx = (x0 + x1) / 2
    const cy = (y0 + y1) / 2
    bw = Math.min(bw, vw)
    bh = Math.min(bh, vh)
    const W = f.clientWidth
    const H = f.clientHeight
    if (!W || !H) return
    const s0 = Math.min(W / vw, H / vh)
    const offX = (W - vw * s0) / 2
    const offY = (H - vh * s0) / 2
    const s = Math.max(1, Math.min(1.8, W / (bw * s0), H / (bh * s0)))
    const ex = rotate ? W - (offX + cx * s0) : offX + cx * s0
    const ey = rotate ? H - (offY + cy * s0) : offY + cy * s0
    let next = { s: 1, x: 0.5, y: 0.5 }
    if (s > 1.05) {
      // centro desejado, limitado para a imagem (sem as faixas pretas) cobrir o quadro sempre que der
      const lim = (want: number, off: number, len: number, full: number) => {
        const lo = (s * off) / (s - 1)
        const hi = (s * (off + len) - full) / (s - 1)
        if (lo > hi) return (lo + hi) / 2
        return Math.max(lo, Math.min(hi, want))
      }
      const ox = lim((W / 2 - s * ex) / (1 - s), offX, vw * s0, W)
      const oy = lim((H / 2 - s * ey) / (1 - s), offY, vh * s0, H)
      next = { s, x: ox / W, y: oy / H }
    }
    setFit((prev) => {
      if (prev && Math.abs(prev.s - next.s) < 0.12 && Math.abs(prev.x - next.x) < 0.05 && Math.abs(prev.y - next.y) < 0.05) return prev
      return next
    })
  }, [tracks, frameOn, rotate])

  const zoom = frameOn ? (fit?.s ?? 1) : manualZoom
  const origin = frameOn ? (fit ? { x: fit.x, y: fit.y } : { x: 0.5, y: 0.5 }) : manualOrigin

  /** Converte o clique (tela) em ponto do elemento <video> sem zoom/giro. */
  const toVideoEl = (e: { clientX: number; clientY: number }) => {
    const r = frameRef.current!.getBoundingClientRect()
    const px = e.clientX - r.left
    const py = e.clientY - r.top
    const ox = origin.x * r.width
    const oy = origin.y * r.height
    // zoom é aplicado por fora; o giro de 180° (em volta do centro) por dentro
    const dx = ox + (px - ox) / zoom
    const dy = oy + (py - oy) / zoom
    return { r, px, py, qx: rotate ? r.width - dx : dx, qy: rotate ? r.height - dy : dy }
  }

  // ---- Marcadores ----
  const tool = p.tool ?? null
  const tokens = p.tokens ?? []
  const editTokens = p.onTokens
  /** Ponto da tela → posição relativa (0..1) no quadro do vídeo. */
  const toNorm = (e: { clientX: number; clientY: number }) => {
    const v = ref.current
    if (!v?.videoWidth) return null
    const { r, qx, qy } = toVideoEl(e as React.MouseEvent)
    const pt = toVideoPx(v, r.width, r.height, qx, qy)
    return { x: Math.max(0, Math.min(1, pt.x / v.videoWidth)), y: Math.max(0, Math.min(1, pt.y / v.videoHeight)) }
  }
  /** Marcador apagado ao segurar: soltar o dedo depois não pode trazê-lo de volta. */
  const goneTok = useRef<string | null>(null)
  const dragTok = (e: React.PointerEvent, t: Token) => {
    if (!editTokens) return
    e.stopPropagation()
    e.preventDefault()
    goneTok.current = null
    const sx = e.clientX, sy = e.clientY
    let moved = false
    let cur = tokens
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 4) moved = true
      if (!moved) return
      const n = toNorm(ev)
      if (!n) return
      cur = cur.map((x) => (x.id === t.id ? { ...x, ...n } : x))
      editTokens(cur)
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (moved || goneTok.current === t.id) return
      // clique sem arrastar: contador e poder mudam de valor (Shift diminui)
      const next = clickToken(tokens, t, ev.shiftKey, tool)
      if (next) editTokens(next)
      // Dano novo em cima do que já estava: o marcador da caixa foi usado.
      if (next && isAmount(t) && tool && isAmount(tool) && !ev.shiftKey) p.onToolUsed?.()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const removeTok = (e: React.MouseEvent, t: Token) => {
    if (!editTokens) return
    e.preventDefault()
    e.stopPropagation()
    goneTok.current = t.id
    editTokens(tokens.filter((x) => x.id !== t.id))
  }

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const v = ref.current
    if (p.atkPick && p.onAtkDrop) {
      const n = toNorm(e)
      if (n) p.onAtkDrop(n)
      return
    }
    if (tool && editTokens) {
      const n = toNorm(e)
      const next = n && placeToken(tokens, tool, n, Math.random().toString(36).slice(2, 9))
      // Cura fora de um dano: continua escolhida, para clicar no lugar certo.
      if (n && !next) return
      if (next) editTokens(next)
      if (!e.shiftKey) p.onToolUsed?.()
      return
    }
    if (!controls || !v) return
    const { r, px, py, qx, qy } = toVideoEl(e)
    if (!frameOn && (zoom > 1 || !onPick)) setOrigin({ x: px / r.width, y: py / r.height })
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

  const transform = `scale(${zoom})`
  const inner = [rotate ? 'rotate(180deg)' : '', mirror ? 'scaleX(-1)' : ''].filter(Boolean).join(' ') || undefined
  const vw = ref.current?.videoWidth || 1280
  const vh = ref.current?.videoHeight || 720
  // Nas zonas sem leitura (área de DON!!, prêmios, deck, descarte) não mostramos identificação.
  const recognized = tracks.filter((t) => {
    if (!t.card) return false
    if (p.solo) return true
    const v = ref.current
    if (!v?.videoWidth) return true
    const z = zoneAt((t.quad[0].x + t.quad[2].x) / 2 / v.videoWidth, (t.quad[0].y + t.quad[2].y) / 2 / v.videoHeight)
    // Na minha mesa, a carta de cima da pilha aparece quando a leitura é segura.
    if (side === 'mine' && z && PILES.has(z)) return t.confident
    return !z || !FACELESS.has(z)
  })

  return (
    <div className={`video ${className ?? ''}`}>
      <div
        ref={frameRef}
        className={`video-frame ${onPick ? 'pickable' : ''} ${tool ? 'placing' : ''} ${p.onAtkDrop ? 'atk-drop-ok' : ''} ${p.atkPick ? 'atk-pick' : ''}`}
        onClick={onClick}
        onMouseLeave={() => setHover(null)}
        onDragOver={p.onAtkDrop ? (e) => { if (e.dataTransfer.types.includes('text/x-atk')) e.preventDefault() } : undefined}
        onDrop={p.onAtkDrop ? (e) => {
          if (!e.dataTransfer.types.includes('text/x-atk')) return
          e.preventDefault()
          const n = toNorm(e)
          if (n) p.onAtkDrop!(n)
        } : undefined}
      >
        {stream ? (
          <div className={`video-stage ${frameOn ? 'framing' : ''}`} style={{ transform, transformOrigin: `${origin.x * 100}% ${origin.y * 100}%` }}>
            <div className="video-rot" style={{ transform: inner }}>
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
            {light?.area && (
              <svg className="overlay-svg light-svg" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet">
                <polygon points={light.area.map((q) => `${q.x * vw},${q.y * vh}`).join(' ')} />
              </svg>
            )}
            {recognizing && (
              <svg className="overlay-svg" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet">
                {HAS_PHOTOS && p.overlayCards &&
                  recognized.map((t) => {
                    const pl = cardPlacement(t.quad)
                    const box = { x: -pl.w / 2, y: -pl.h / 2, width: pl.w, height: pl.h, preserveAspectRatio: 'none' }
                    return (
                      <g key={'img' + t.key} transform={`translate(${pl.cx} ${pl.cy}) rotate(${pl.angle})`} style={{ pointerEvents: 'none' }}>
                        <image href={englishImg(t.card!.id)} {...box} />
                        {hasSample(t.card!.id) && <image href={SAMPLE} {...box} />}
                      </g>
                    )
                  })}
                {recognized.map((t) => (
                  <polygon
                    key={t.key}
                    className={`card-box ${t.confident ? 'sure' : 'maybe'} ${hover?.t.key === t.key ? 'hot' : ''}`}
                    points={t.quad.map((q) => `${q.x},${q.y}`).join(' ')}
                    data-card-id={t.card?.id}
                    onMouseMove={(e) => moveHover(e, t)}
                    onMouseLeave={() => setHover(null)}
                    onClick={(e) => clickCard(e, t)}
                  />
                ))}
              </svg>
            )}
            {tokens.length > 0 && (
              <svg className="overlay-svg tokens-svg" viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="xMidYMid meet">
                {tokens.map((t) => {
                  // One Piece no tamanho de sempre; nos outros, sem a carta digital, o número precisa dar para ler e tocar no celular.
                  const R = ONE_PIECE ? vh * 0.035 : Math.max(vh * 0.035, (13 * vh) / (frameRef.current?.clientHeight || vh))
                  const amount = isAmount(t)
                  const x = t.x * vw
                  const y = t.y * vh
                  // texto sempre de pé para quem olha, mesmo com o vídeo girado
                  const flip = rotate ? `rotate(180 ${x} ${y})` : undefined
                  const label =
                    t.kind === 'power' ? `${(t.value ?? 0) >= 0 ? '+' : '−'}${Math.abs(t.value ?? 0)}` : t.kind === 'count' ? (t.text?.includes('/') ? t.text.replaceAll('1', String(t.value ?? 0)) : String(t.value ?? 0)) : t.kind === 'label' ? (t.text ?? '') : ''
                  const fill = t.kind === 'power' ? ((t.value ?? 0) >= 0 ? '#1e8e4e' : '#b83232') : t.kind === 'label' ? (t.color ?? '#c9961a') : (t.color ?? '#3498db')
                  const pillW = amount ? Math.max(R * 2.1, label.length * R * 0.72 + R) : Math.max(R * 2.4, label.length * R * 0.62 + R)
                  return (
                    <g
                      key={t.id}
                      data-tok={t.id}
                      className={`tok ${editTokens ? 'editable' : ''} ${t.id.startsWith('atk') ? 'tok-atk' : ''}`}
                      transform={flip}
                      onPointerDown={(e) => dragTok(e, t)}
                      onClick={(e) => e.stopPropagation()}
                      onContextMenu={(e) => removeTok(e, t)}
                      onDoubleClick={amount ? undefined : (e) => removeTok(e, t)}
                    >
                      <title>{!editTokens ? '' : amount ? `Clique: +${t.step} (Shift: −${t.step}). Em 0, some. Arraste para mover; botão direito tira` : !ONE_PIECE && t.kind !== 'count' && t.kind !== 'power' ? 'Arraste para mover; clique duplo ou botão direito tira' : 'Arraste para mover · clique: +1 / +1000 (Shift: −) · duplo clique ou botão direito: apagar'}</title>
                      {t.id.startsWith('atk') && <circle className="tok-atk-ring" cx={x} cy={y} r={R * 2.2} fill="none" stroke="#ff3b30" strokeWidth={R * 0.25} />}
                      {amount ? (
                        <rect x={x - pillW / 2} y={y - R} width={pillW} height={R * 2} rx={R} fill={fill} stroke="#fff" strokeWidth={R * 0.14} />
                      ) : t.kind === 'chip' || t.kind === 'count' ? (
                        <circle cx={x} cy={y} r={R} fill={fill} stroke="#fff" strokeWidth={R * 0.12} />
                      ) : (
                        <rect x={x - pillW / 2} y={y - R * 0.75} width={pillW} height={R * 1.5} rx={R * 0.6} fill={fill} stroke="#fff" strokeWidth={R * 0.1} />
                      )}
                      {label && (
                        <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={R * (t.kind === 'count' ? 1.1 : 0.85)} fontWeight={800} fill="#fff">
                          {label}
                        </text>
                      )}
                    </g>
                  )
                })}
              </svg>
            )}
            </div>
          </div>
        ) : (
          <div className="video-empty">{placeholder ?? 'Sem vídeo'}</div>
        )}
        {stream && p.notice}
        {hover?.t.card && (
          // A carta grande com efeito e detalhes vem da janela global (data-card-id); aqui só o estado e a dica.
          <div className="hover-chip" style={{ left: hover.x + 12, top: hover.y + 16 }}>
            {!hover.t.confident && <span className="maybe-tag">provável</span>}
            {hover.t.taught && <span className="maybe-tag">corrigida</span>}
            Clique para fixar ou corrigir
          </div>
        )}
      </div>
      {light && (
        <div className="light-note" role="status">
          <Icon name="report" size={18} />
          <span>{LIGHT_TEXT[light.kind]}</span>
          <button
            className="small-btn"
            title="Não avisar disso de novo"
            onClick={() => {
              skipLight(light.kind)
              setLightSkip((l) => [...l, light.kind])
            }}
          >
            Ignorar
          </button>
        </div>
      )}
      {p.autoFrame && barHidden ? (
        <button className="video-bar-show" onClick={() => setBarHidden(false)} title="Mostrar os controles do vídeo">
          <Icon name="menu" size={18} />
        </button>
      ) : (
      <div className="video-bar">
        <span className="video-label" title={controls && onPick ? HINT : undefined}>
          {label}
        </span>
        {p.autoFrame && (
          <button className="video-bar-hide" onClick={() => setBarHidden(true)} title="Esconder os controles" aria-label="Esconder os controles">
            <Icon name="close" size={18} />
          </button>
        )}
        {stream && (
          <span className="video-tools">
            {!p.solo && (
              <button className={showZones ? 'on' : ''} onClick={() => setShowZones((z) => !z)} title="Mostrar onde colocar cada carta">
                <Icon name="panelShow" size={16} /> Zonas
              </button>
            )}
            {p.recognize && !p.solo && (
              optKey ? (
                <button className={auto ? 'on' : ''} aria-pressed={auto} onClick={toggleAuto} title="Passe o mouse numa carta sua (no celular, segure) para ver a carta e o texto dela">
                  <Icon name="search" size={16} /> Ler minhas cartas{auto ? ` (${recognized.length})` : ''}
                </button>
              ) : (
                <button className={auto ? 'on' : ''} onClick={toggleAuto} title="Reconhecer cartas automaticamente">
                  <Icon name="search" size={16} /> Auto {auto ? `(${recognized.length})` : 'desligado'}
                </button>
              )
            )}
            {optKey && auto && <CardLangFlags />}
            {p.recognize && (auto || !optKey) && (
              <button
                className={emptyMat ? 'on' : ''}
                onClick={() => {
                  if (emptyMat) {
                    void setEmptyMat(null, side)
                    setEmptyMat_(false)
                  } else {
                    void setEmptyMat(ref.current, side)
                    setEmptyMat_(true)
                  }
                }}
                title={emptyMat ? 'Esquecer a foto do playmat vazio' : 'Playmat ilustrado: com o playmat VAZIO na câmera, clique para fotografar. Depois o app acha as cartas pelo que mudou em relação à foto. Não mexa a câmera depois.'}
              >
                <Icon name="image" size={16} /> {emptyMat ? 'Playmat vazio guardado' : 'Fotografar playmat vazio'}
              </button>
            )}
            {p.onFullscreen && document.fullscreenEnabled && (
              <button onClick={p.onFullscreen} title="Tela cheia (Esc para sair)">
                <Icon name="full" size={16} /> Tela cheia
              </button>
            )}
            {controls && !p.solo && (
              <button onClick={() => setRotate((r) => !r)} title="Girar 180°">
                ⟳ Girar
              </button>
            )}
            {p.autoFrame && (
              <button className={frameOn ? 'on' : ''} onClick={() => setFrameOn((a) => !a)} title="Aproximar automaticamente na área das cartas">
                <Icon name="target" size={16} /> Enquadrar
              </button>
            )}
            {controls && !p.solo && [1, 1.5, 2, 3].map((z) => (
              <button
                key={z}
                className={`zoom ${!frameOn && zoom === z ? 'on' : ''}`}
                onClick={() => {
                  setFrameOn(false)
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
      )}
      {controls && onPick && stream && !p.solo && (
        <div className="hint">
          {HINT}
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

/** Foto do quadro atual do vídeo, menor, para o resumo da partida. */
async function snapshot(v: HTMLVideoElement | null, rotate: boolean): Promise<Blob | null> {
  if (!v?.videoWidth || v.readyState < 2) return null
  const s = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight))
  const c = document.createElement('canvas')
  c.width = Math.round(v.videoWidth * s)
  c.height = Math.round(v.videoHeight * s)
  const g = c.getContext('2d')
  if (!g) return null
  if (rotate) {
    g.translate(c.width, c.height)
    g.rotate(Math.PI)
  }
  g.drawImage(v, 0, 0, c.width, c.height)
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.8))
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
