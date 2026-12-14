/// <reference lib="webworker" />
import featsData from '../data/cardFeats.json'
import pathsData from '../data/cardPaths.json'
import { detectCards, warpCard, feature, quantize, flipQuad, rotQuad, type Img, type Quad } from './vision'

const FEAT_LEN: number = featsData.featLen
const ids: string[] = pathsData.ids.split(',')
const bin = atob(featsData.feats)
const feats = new Int8Array(bin.length)
for (let i = 0; i < bin.length; i++) feats[i] = (bin.charCodeAt(i) << 24) >> 24
const COUNT = feats.length / FEAT_LEN

/** Cartas ensinadas pelo jogador (correções), vistas pela própria câmera. */
let learned: { id: string; feat: Int8Array }[] = []
/** Cartas que não estavam no índice embutido, indexadas aqui a partir das imagens em inglês. */
const extra: { id: string; feat: Int8Array }[] = []
const LEARNED_BONUS = 0.03
/** Cartas do deck que o oponente disse que vai usar: ganham prioridade. */
let prefer = new Set<string>()
const PREFER_BONUS = 0.05
const baseOf = (id: string) => id.split('_')[0]
const bonus = (id: string) => (prefer.size && prefer.has(baseOf(id)) ? PREFER_BONUS : 0)

export type Match = { id: string; score: number }
export type RecogResult = {
  quad: Quad
  landscape: boolean
  top: Match[]
  /** Impressão digital (int8) da melhor orientação, para ensinar o app. */
  feat: number[]
}

function dot(f: Float32Array, arr: Int8Array, o: number) {
  let s = 0
  for (let j = 0; j < FEAT_LEN; j++) s += f[j] * arr[o + j]
  return s / 400
}

function match(f: Float32Array): Match[] {
  const best: Match[] = []
  const consider = (id: string, score: number) => {
    if (best.length === 3 && score <= best[2].score) return
    const k = best.findIndex((b) => b.id === id)
    if (k >= 0) {
      if (best[k].score >= score) return
      best.splice(k, 1)
    }
    best.push({ id, score })
    best.sort((a, b) => b.score - a.score)
    if (best.length > 3) best.pop()
  }
  for (let i = 0; i < COUNT; i++) consider(ids[i], dot(f, feats, i * FEAT_LEN) + bonus(ids[i]))
  for (const x of extra) consider(x.id, dot(f, x.feat, 0) + bonus(x.id))
  for (const l of learned) consider(l.id, dot(f, l.feat, 0) + LEARNED_BONUS + bonus(l.id))
  while (best.length < 3) best.push({ id: '', score: 0 })
  return best
}

function pixels(bmp: ImageBitmap, w: number, h: number): Img {
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'
  g.drawImage(bmp, 0, 0, w, h)
  const d = g.getImageData(0, 0, w, h)
  return { data: d.data, width: w, height: h }
}

type In =
  | { type: 'frame'; bmp: ImageBitmap; id: number }
  | { type: 'learned'; entries: { id: string; feat: number[] }[] }
  | { type: 'extra'; entries: { id: string; feat: number[] }[] }
  | { type: 'extend'; items: { id: string; url: string }[] }
  | { type: 'prefer'; ids: string[] }

const queue: { id: string; url: string }[] = []
let running = 0
async function indexOne(item: { id: string; url: string }) {
  try {
    const r = await fetch(item.url, { mode: 'cors' })
    if (!r.ok) throw new Error(String(r.status))
    const bmp = await createImageBitmap(await r.blob())
    const img = pixels(bmp, 240, 335)
    bmp.close()
    const quad: Quad = [{ x: 0, y: 0 }, { x: 240, y: 0 }, { x: 240, y: 335 }, { x: 0, y: 335 }]
    const feat = quantize(feature(warpCard(img, quad)))
    extra.push({ id: item.id, feat })
    ;(self as unknown as Worker).postMessage({ type: 'extended', id: item.id, feat: Array.from(feat) })
  } catch {
    ;(self as unknown as Worker).postMessage({ type: 'extended', id: item.id, feat: null })
  }
}
function pump() {
  while (running < 4 && queue.length) {
    running++
    indexOne(queue.shift()!).finally(() => {
      running--
      pump()
    })
  }
}

self.onmessage = (e: MessageEvent<In>) => {
  const m = e.data
  if (m.type === 'learned') {
    learned = m.entries.map((x) => ({ id: x.id, feat: Int8Array.from(x.feat) }))
    return
  }
  if (m.type === 'extra') {
    for (const x of m.entries) extra.push({ id: x.id, feat: Int8Array.from(x.feat) })
    return
  }
  if (m.type === 'prefer') {
    prefer = new Set(m.ids.map(baseOf))
    return
  }
  if (m.type === 'extend') {
    queue.push(...m.items)
    pump()
    return
  }
  const { bmp, id } = m
  const full = pixels(bmp, bmp.width, bmp.height)
  const sw = Math.min(1280, bmp.width)
  const sh = Math.round((bmp.height * sw) / bmp.width)
  const small = sw === bmp.width ? full : pixels(bmp, sw, sh)
  bmp.close()
  const sc = full.width / small.width
  const out: RecogResult[] = []
  for (const d of detectCards(small)) {
    const q = d.quad.map((p) => ({ x: p.x * sc, y: p.y * sc })) as Quad
    const cands = d.landscape ? [rotQuad(q), flipQuad(rotQuad(q)), q, flipQuad(q)] : [q, flipQuad(q)]
    let best: Match[] | null = null
    let bestF: Float32Array | null = null
    for (const c of cands) {
      const f = feature(warpCard(full, c, 0.05))
      const mm = match(f)
      if (!best || mm[0].score > best[0].score) { best = mm; bestF = f }
    }
    out.push({ quad: q, landscape: d.landscape, top: best!, feat: Array.from(quantize(bestF!)) })
  }
  ;(self as unknown as Worker).postMessage({ id, results: out })
}
