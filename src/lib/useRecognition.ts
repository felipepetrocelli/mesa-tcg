import { useCallback, useEffect, useRef, useState } from 'react'
import RecogWorker from './recog.worker?worker&inline'
import type { RecogResult } from './recog.worker'
import type { Quad, Pt } from './vision'
import { loadCatalog, type Card } from './cards'

export type Tracked = {
  key: number
  quad: Quad
  landscape: boolean
  card: Card | null
  id: string
  score: number
  confident: boolean
  misses: number
  votes: Map<string, number>
  feat: number[]
  taught: boolean
}

const MIN_SCORE = 0.7
const CONFIDENT = 0.76
const INTERVAL = 1200
const LEARNED_KEY = 'mesa.learned.v1'
const MAX_LEARNED = 400

type Learned = { id: string; feat: number[] }
const readLearned = (): Learned[] => {
  try {
    return JSON.parse(localStorage.getItem(LEARNED_KEY) ?? '[]')
  } catch {
    return []
  }
}

let shared: Worker | null = null
const getWorker = () => {
  if (!shared) {
    shared = new RecogWorker()
    shared.postMessage({ type: 'learned', entries: readLearned() })
  }
  return shared
}

export function learnedCount() {
  return readLearned().length
}

/** Procura e reconhece cartas no vídeo periodicamente, num worker para não travar a tela. */
export function useRecognition(video: React.RefObject<HTMLVideoElement | null>, enabled: boolean) {
  const [tracks, setTracks] = useState<Tracked[]>([])
  const [busyMs, setBusyMs] = useState(0)
  const state = useRef<{ tracks: Tracked[]; key: number; byId: Map<string, Card>; last: RecogResult[] }>({
    tracks: [],
    key: 0,
    byId: new Map(),
    last: [],
  })

  useEffect(() => {
    loadCatalog().then((all) => (state.current.byId = new Map(all.map((c) => [c.id, c])))).catch(() => {})
  }, [])

  const publish = () => setTracks(state.current.tracks.map((t) => ({ ...t })))

  useEffect(() => {
    if (!enabled) {
      setTracks([])
      state.current.tracks = []
      return
    }
    const worker = getWorker()
    let stop = false
    let reqId = 0
    let timer: number | undefined

    const tick = async () => {
      if (stop) return
      const v = video.current
      if (!v || !v.videoWidth || v.readyState < 2) {
        timer = window.setTimeout(tick, 500)
        return
      }
      const t0 = performance.now()
      const id = ++reqId
      try {
        const bmp = await createImageBitmap(v)
        const res = await new Promise<RecogResult[]>((resolve) => {
          const on = (e: MessageEvent) => {
            if (e.data.id !== id) return
            worker.removeEventListener('message', on)
            resolve(e.data.results)
          }
          worker.addEventListener('message', on)
          worker.postMessage({ type: 'frame', bmp, id }, [bmp])
        })
        if (stop) return
        update(res)
        setBusyMs(Math.round(performance.now() - t0))
      } catch {
        /* quadro indisponível; tenta de novo */
      }
      timer = window.setTimeout(tick, INTERVAL)
    }

    const update = (res: RecogResult[]) => {
      const st = state.current
      st.last = res
      const prev = st.tracks
      const used = new Set<Tracked>()
      const next: Tracked[] = []
      for (const r of res) {
        const best = r.top[0]
        const c = center(r.quad)
        const size = side(r.quad)
        let t = prev.find((p) => !used.has(p) && dist(center(p.quad), c) < size * 0.5)
        if (best.score < MIN_SCORE && !t?.taught) continue
        if (!t) t = { key: ++st.key, quad: r.quad, landscape: r.landscape, card: null, id: best.id, score: 0, confident: false, misses: 0, votes: new Map(), feat: r.feat, taught: false }
        used.add(t)
        t.quad = r.quad
        t.landscape = r.landscape
        t.feat = r.feat
        t.misses = 0
        if (!t.taught) {
          // Votação ao longo dos quadros evita que o nome fique "piscando".
          for (const [k, v] of t.votes) t.votes.set(k, v * 0.7)
          t.votes.set(best.id, (t.votes.get(best.id) ?? 0) + best.score)
          let winner = best.id, wv = -1
          for (const [k, v] of t.votes) if (v > wv) { wv = v; winner = k }
          const margin = best.score - r.top[1].score
          t.id = winner
          if (winner === best.id) {
            t.score = best.score
            t.confident = best.score >= CONFIDENT || margin > 0.06
          }
          t.card = st.byId.get(winner) ?? null
        }
        next.push(t)
      }
      for (const p of prev) if (!used.has(p) && ++p.misses <= 2) next.push(p)
      st.tracks = next
      publish()
    }

    tick()
    return () => {
      stop = true
      window.clearTimeout(timer)
    }
  }, [enabled, video])

  /** Ensina ao app que a carta nesta posição (coordenadas do vídeo) é `card`. */
  const teachAt = useCallback((pt: Pt, card: Card): boolean => {
    const st = state.current
    const det = st.last.find((r) => inside(pt, r.quad))
    const tr = st.tracks.find((t) => inside(pt, t.quad))
    const feat = tr?.feat ?? det?.feat
    if (!feat) return false
    const entries = [{ id: card.id, feat }, ...readLearned()].slice(0, MAX_LEARNED)
    localStorage.setItem(LEARNED_KEY, JSON.stringify(entries))
    getWorker().postMessage({ type: 'learned', entries })
    if (tr) {
      Object.assign(tr, { id: card.id, card, confident: true, taught: true, score: 1 })
    } else if (det) {
      st.tracks.push({ key: ++st.key, quad: det.quad, landscape: det.landscape, card, id: card.id, score: 1, confident: true, misses: 0, votes: new Map(), feat: det.feat, taught: true })
    }
    publish()
    return true
  }, [])

  return { tracks, busyMs, teachAt }
}

const center = (q: Quad) => ({ x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 })
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const side = (q: Quad) => Math.min(dist(q[0], q[1]), dist(q[1], q[2]))
function inside(p: Pt, q: Quad) {
  let sign = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4]
    const c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
    if (c !== 0) {
      if (sign === 0) sign = Math.sign(c)
      else if (Math.sign(c) !== sign) return false
    }
  }
  return true
}
