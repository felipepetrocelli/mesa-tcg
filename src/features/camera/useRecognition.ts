import { useCallback, useEffect, useRef, useState } from 'react'
import type { RecogResult, Side } from './recog.worker.ts'
import type { Quad, Pt } from './vision'
import { loadCatalog, englishImg, type Card } from '../decks/cards'
import { BASE } from '../account/account'
import { sendWorkerError } from '../account/errorReport'

/** Carrega o worker de reconhecimento (com o índice de ~1,8 MB) só quando a câmera precisa dele.
 *  No arquivo único ele vem embutido; no site é um arquivo separado baixado sob demanda. */
class LazyWorker {
  private w: Worker | null = null
  private q: [unknown, Transferable[]][] = []
  private ls: ((e: MessageEvent) => void)[] = []
  constructor() {
    const load = import.meta.env.MODE === 'arquivo' ? import('./recog.worker.ts?worker&inline') : import('./recog.worker.ts?worker')
    load.then(({ default: W }) => {
      const w = new W()
      w.addEventListener('error', sendWorkerError)
      this.ls.forEach((l) => w.addEventListener('message', l))
      this.q.forEach(([m, t]) => w.postMessage(m, t))
      this.q = []
      this.w = w
    })
  }
  postMessage(m: unknown, t: Transferable[] = []) {
    if (this.w) this.w.postMessage(m, t)
    else this.q.push([m, t])
  }
  addEventListener(_: 'message', l: (e: MessageEvent) => void) {
    if (this.w) this.w.addEventListener('message', l)
    this.ls.push(l)
  }
  removeEventListener(_: 'message', l: (e: MessageEvent) => void) {
    this.w?.removeEventListener('message', l)
    this.ls = this.ls.filter((x) => x !== l)
  }
}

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

/** O mesmo NOT_CARD do worker (importar de lá traria o índice inteiro para a página). */
const NOT_CARD = '-'
const MIN_SCORE = 0.7
const CONFIDENT = 0.76
/** Pausa entre as leituras (ms). A minha mesa espera mais: as duas dividem o mesmo worker, e a do oponente vem primeiro. */
const INTERVAL: Record<Side, number> = { opp: 1200, mine: 2500 }
/** Leitura que levou menos que isto (ms): a próxima espera só metade da pausa. */
const QUICK = 150
/** Número de cada pedido ao worker. É um só para os dois vídeos, para a resposta de um não cair no outro. */
let reqId = 0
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

const EXTRA_KEY = 'mesa.extra.v1'
type ExtraCache = Record<string, number[] | 0> // 0 = imagem indisponível (não tentar de novo)
const readExtra = (): ExtraCache => {
  try {
    return JSON.parse(localStorage.getItem(EXTRA_KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** Correções enviadas por outros jogadores (site publicado). */
let sharedLearned: Learned[] = []
const allLearned = () => [...readLearned(), ...sharedLearned.map((x) => ({ ...x, s: true }))]
const fromB64 = (b: string) => Array.from(atob(b), (ch) => ((ch.charCodeAt(0) << 24) >> 24))

/** Cartas do deck de cada mesa. Ficam guardadas aqui: a lista também chega em partida só digital, que não usa a câmera. */
const preferred: Record<Side, string[]> = { opp: [], mine: [] }
let shared: LazyWorker | null = null
const getWorker = () => {
  if (!shared) {
    const w = new LazyWorker()
    shared = w
    w.postMessage({ type: 'learned', entries: allLearned() })
    for (const side of ['opp', 'mine'] as const) w.postMessage({ type: 'prefer', ids: preferred[side], side })
    if (BASE !== null)
      fetch(`${BASE}/api/learned`)
        .then((r) => (r.ok ? r.json() : { entries: [] }))
        .then((d: { entries: { id: string; f: string }[] }) => {
          sharedLearned = d.entries.map((x) => ({ id: x.id, feat: fromB64(x.f) }))
          if (sharedLearned.length) w.postMessage({ type: 'learned', entries: allLearned() })
        })
        .catch(() => {})
    const cache = readExtra()
    w.postMessage({
      type: 'extra',
      entries: Object.entries(cache).flatMap(([id, feat]) => (feat ? [{ id, feat }] : [])),
    })
    // Cartas novas que não estão no índice embutido: indexa em segundo plano a partir das imagens em inglês.
    let pending = 0
    let dirty = false
    const save = () => {
      if (!dirty) return
      try {
        localStorage.setItem(EXTRA_KEY, JSON.stringify(cache))
      } catch {
        /* sem espaço: segue sem guardar */
      }
      dirty = false
    }
    w.addEventListener('message', (e) => {
      if (e.data?.type === 'extending') pending = e.data.n
      if (e.data?.type !== 'extended') return
      cache[e.data.id] = e.data.feat ?? 0
      dirty = true
      if (--pending % 25 === 0 || pending <= 0) save()
    })
    loadCatalog()
      .then((all) => {
        const items = all.filter((c) => !(c.id in cache)).map((c) => ({ id: c.id, url: englishImg(c.id) }))
        if (items.length) w.postMessage({ type: 'extend', items })
      })
      .catch(() => {})
  }
  return shared
}

/** Já existe foto do playmat vazio? (a minha pode ter sido tirada no assistente de câmera) */
const matPhoto: Record<Side, boolean> = { opp: false, mine: false }
export const hasEmptyMat = (side: Side) => matPhoto[side]

/** Guarda uma foto do playmat vazio (vídeo atual) para achar cartas em playmat ilustrado. null = esquece a foto. */
export async function setEmptyMat(video: HTMLVideoElement | null, side: Side) {
  if (video && !video.videoWidth) return
  matPhoto[side] = !!video
  if (!video) return getWorker().postMessage({ type: 'bgref', bmp: null, side })
  const bmp = await createImageBitmap(video)
  getWorker().postMessage({ type: 'bgref', bmp, side }, [bmp])
}

/** Dá prioridade às cartas do deck de uma mesa (a do oponente vem na lista enviada por ele). Lista vazia = sem prioridade.
 *  Não liga o reconhecimento: ele baixa vários MB, e só a câmera precisa dele. */
export function setPreferredCards(ids: string[], side: Side = 'opp') {
  preferred[side] = ids
  shared?.postMessage({ type: 'prefer', ids, side })
}

export function learnedCount() {
  return readLearned().length
}

/** Procura e reconhece cartas no vídeo periodicamente, num worker para não travar a tela.
 *  `wait`: quanto esperar (ms) antes de baixar e ligar o reconhecimento.
 *  `solo`: não há outro vídeo sendo lido, então a minha mesa não precisa da pausa longa. */
export function useRecognition(video: React.RefObject<HTMLVideoElement | null>, enabled: boolean, wait = 0, side: Side = 'opp', solo = false) {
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
    let stop = false
    let timer: number | undefined

    const tick = async () => {
      if (stop) return
      const v = video.current
      if (!v || !v.videoWidth || v.readyState < 2) {
        timer = window.setTimeout(tick, 500)
        return
      }
      const worker = getWorker()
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
          worker.postMessage({ type: 'frame', bmp, id, side }, [bmp])
        })
        if (stop) return
        update(res)
        setBusyMs(Math.round(performance.now() - t0))
      } catch {
        /* quadro indisponível; tenta de novo */
      }
      // Mesa parada se lê quase de graça: olha de novo mais cedo, para a carta nova aparecer logo.
      // Quando a leitura é demorada, a minha mesa descansa o dobro do que gastou, para não atrasar a do oponente.
      const spent = performance.now() - t0
      const rest = side === 'mine' && !solo ? Math.max(INTERVAL.mine, 2 * spent) : INTERVAL.opp
      timer = window.setTimeout(tick, spent < QUICK ? rest / 2 : rest)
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
        const size = shortEdge(r.quad)
        let t = prev.find((p) => !used.has(p) && dist(center(p.quad), c) < size * 0.5)
        // DON!! e outras coisas que o jogador mandou não ler: some na hora, sem esperar.
        if (best.id === NOT_CARD && best.score >= MIN_SCORE) {
          if (t) used.add(t)
          continue
        }
        if ((best.score < MIN_SCORE || r.weak) && !t?.taught) continue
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

    timer = window.setTimeout(tick, wait)
    return () => {
      stop = true
      window.clearTimeout(timer)
    }
  }, [enabled, video, wait, side, solo])

  /** Ensina ao app que a carta nesta posição (coordenadas do vídeo) é `card`; null = não é para ler (DON!!, verso). */
  const teachAt = useCallback((pt: Pt, card: Card | null): boolean => {
    const st = state.current
    const det = st.last.find((r) => inside(pt, r.quad))
    const tr = st.tracks.find((t) => inside(pt, t.quad))
    const feat = tr?.feat ?? det?.feat
    if (!feat) return false
    const entries = [{ id: card?.id ?? NOT_CARD, feat }, ...readLearned()].slice(0, MAX_LEARNED)
    localStorage.setItem(LEARNED_KEY, JSON.stringify(entries))
    getWorker().postMessage({ type: 'learned', entries: allLearned() })
    if (!card) {
      st.tracks = st.tracks.filter((t) => t !== tr)
      publish()
      return true
    }
    // Compartilha a correção com todos (só no site publicado).
    if (BASE !== null)
      fetch(`${BASE}/api/learned`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: card.id, feat: Array.from(feat) }) }).catch(() => {})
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
const shortEdge = (q: Quad) => Math.min(dist(q[0], q[1]), dist(q[1], q[2]))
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
