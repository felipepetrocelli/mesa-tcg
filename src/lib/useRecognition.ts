import { useEffect, useRef, useState } from 'react'
import RecogWorker from './recog.worker?worker&inline'
import type { RecogResult } from './recog.worker'
import type { Quad } from './vision'
import { indexIds } from './cardIndex'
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
}

const MIN_SCORE = 0.7
const CONFIDENT = 0.76
const INTERVAL = 1200

let shared: Worker | null = null
const getWorker = () => (shared ??= new RecogWorker())

/** Procura e reconhece cartas no vídeo periodicamente, num worker para não travar a tela. */
export function useRecognition(video: React.RefObject<HTMLVideoElement | null>, enabled: boolean) {
  const [tracks, setTracks] = useState<Tracked[]>([])
  const [busyMs, setBusyMs] = useState(0)
  const state = useRef<{ tracks: Tracked[]; key: number; byId: Map<string, Card> }>({ tracks: [], key: 0, byId: new Map() })

  useEffect(() => {
    loadCatalog().then((all) => (state.current.byId = new Map(all.map((c) => [c.id, c])))).catch(() => {})
  }, [])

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
          worker.postMessage({ bmp, id }, [bmp])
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
      const prev = st.tracks
      const used = new Set<Tracked>()
      const next: Tracked[] = []
      for (const r of res) {
        const best = r.top[0]
        if (best.score < MIN_SCORE) continue
        const c = center(r.quad)
        const size = side(r.quad)
        let t = prev.find((p) => !used.has(p) && dist(center(p.quad), c) < size * 0.5)
        const id = indexIds[best.i]
        if (!t) t = { key: ++st.key, quad: r.quad, landscape: r.landscape, card: null, id, score: 0, confident: false, misses: 0, votes: new Map() }
        used.add(t)
        // Votação ao longo dos quadros evita que o nome fique "piscando".
        for (const [k, v] of t.votes) t.votes.set(k, v * 0.7)
        t.votes.set(id, (t.votes.get(id) ?? 0) + best.score)
        let winner = id, wv = -1
        for (const [k, v] of t.votes) if (v > wv) { wv = v; winner = k }
        const margin = best.score - r.top[1].score
        t.quad = r.quad
        t.landscape = r.landscape
        t.id = winner
        t.score = winner === id ? best.score : t.score
        t.confident = winner === id ? best.score >= CONFIDENT || margin > 0.06 : t.confident
        t.card = st.byId.get(winner) ?? null
        t.misses = 0
        next.push(t)
      }
      for (const p of prev) if (!used.has(p) && ++p.misses <= 2) next.push(p)
      st.tracks = next
      setTracks(next.map((t) => ({ ...t })))
    }

    tick()
    return () => {
      stop = true
      window.clearTimeout(timer)
    }
  }, [enabled, video])

  return { tracks, busyMs }
}

const center = (q: Quad) => ({ x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 })
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
const side = (q: Quad) => Math.min(dist(q[0], q[1]), dist(q[1], q[2]))
