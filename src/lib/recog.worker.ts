/// <reference lib="webworker" />
import featsData from '../data/cardFeats.json'
import pathsData from '../data/cardPaths.json'
import { detectCards, warpCard, feature, quantize, flipQuad, rotQuad, type Img, type Quad } from './vision'
import { edgeRectsMulti, rectQuad, iou, type EdgeRect } from './edgeDetect'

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

function match(f: Float32Array, topK = 3): Match[] {
  const best: Match[] = []
  const consider = (id: string, score: number) => {
    if (best.length === topK && score <= best[topK - 1].score) return
    const k = best.findIndex((b) => b.id === id)
    if (k >= 0) {
      if (best[k].score >= score) return
      best.splice(k, 1)
    }
    best.push({ id, score })
    best.sort((a, b) => b.score - a.score)
    if (best.length > topK) best.pop()
  }
  for (let i = 0; i < COUNT; i++) consider(ids[i], dot(f, feats, i * FEAT_LEN) + bonus(ids[i]))
  for (const x of extra) consider(x.id, dot(f, x.feat, 0) + bonus(x.id))
  for (const l of learned) consider(l.id, dot(f, l.feat, 0) + LEARNED_BONUS + bonus(l.id))
  while (best.length < 3) best.push({ id: '', score: 0 })
  return best
}

/** Índice rápido id → posições no índice embutido (para comparar só com algumas cartas). */
const idPos = new Map<string, number[]>()
ids.forEach((id, i) => {
  const l = idPos.get(id)
  if (l) l.push(i)
  else idPos.set(id, [i])
})
/** Compara só com as cartas do conjunto (todas as versões de cada id). */
function matchPool(f: Float32Array, pool: Set<string>, k = 3): Match[] {
  const out = new Map<string, number>()
  const put = (id: string, sc: number) => {
    if ((out.get(id) ?? -9) < sc) out.set(id, sc)
  }
  for (const id of pool) {
    for (const i of idPos.get(id) ?? []) put(id, dot(f, feats, i * FEAT_LEN) + bonus(id))
  }
  for (const x of extra) if (pool.has(x.id)) put(x.id, dot(f, x.feat, 0) + bonus(x.id))
  for (const l of learned) if (pool.has(l.id)) put(l.id, dot(f, l.feat, 0) + LEARNED_BONUS + bonus(l.id))
  const best = [...out].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score).slice(0, k)
  while (best.length < k) best.push({ id: '', score: 0 })
  return best
}

/**
 * Modo para playmat com desenho: acha retângulos pelo contorno, reconhece cada um
 * (com pequenos ajustes de posição e tamanho) e fica com os que parecem cartas de verdade.
 */
function edgeMode(small: Img, full: Img, sc: number): RecogResult[] {
  // Com a lista do deck do oponente só valem cartas dela (a pontuação já inclui o bônus de preferência).
  const MIN_EDGE = prefer.size ? 0.7 : 0.66
  const SURE_EDGE = prefer.size ? 0.8 : 0.76
  const rects = edgeRectsMulti(small, 20)
  type R = { r: EdgeRect; top: Match[]; f: Float32Array; q: Quad }
  const found: R[] = []
  const preferIds = [...prefer].flatMap((b) => ids.filter((id) => baseOf(id) === b)).slice(0, 400)
  for (const r0 of rects) {
    const big = { ...r0, x: r0.x * sc, y: r0.y * sc, w: r0.w * sc, h: r0.h * sc }
    const pool = new Set<string>(preferIds)
    for (const l of learned) pool.add(l.id)
    // Sem a lista do deck do oponente, compara com todas as cartas (só as 12 mais parecidas seguem para o ajuste fino).
    if (!prefer.size) for (const q of [rectQuad(big), flipQuad(rectQuad(big))]) for (const m of match(feature(warpCard(full, q, 0.05)), 12)) if (m.id) pool.add(m.id)
    let best: R | null = null
    for (const s2 of [0.93, 1, 1.07])
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const w = big.w * s2, h = big.h * s2
          const r = { ...big, w, h, x: big.x + (big.w - w) / 2 + dx * big.w * 0.05, y: big.y + (big.h - h) / 2 + dy * big.h * 0.05 }
          for (const q of [rectQuad(r), flipQuad(rectQuad(r))]) {
            const f = feature(warpCard(full, q, 0.045))
            const top = matchPool(f, pool)
            if (!best || top[0].score > best.top[0].score) best = { r, top, f, q }
          }
        }
    if (best && best.top[0].score >= MIN_EDGE) found.push(best)
  }
  // Tamanho de referência: cartas reconhecidas com segurança; descarta caixas de tamanho muito diferente.
  const sure = found.filter((x) => x.top[0].score >= SURE_EDGE).map((x) => Math.max(x.r.w, x.r.h)).sort((a, b) => a - b)
  const ref = sure.length ? sure[sure.length >> 1] : 0
  const ok = found
    .filter((x) => {
      const L = Math.max(x.r.w, x.r.h)
      if (ref) return L > ref * 0.8 && L < ref * 1.25 && x.top[0].score >= MIN_EDGE + 0.02
      return x.top[0].score >= SURE_EDGE - 0.02
    })
    .sort((a, b) => b.top[0].score - a.top[0].score)
  const kept: R[] = []
  for (const x of ok) if (!kept.some((k) => iou(k.r, x.r) > 0.25)) kept.push(x)
  return kept.map((x) => ({ quad: rectQuad(x.r), landscape: x.r.landscape, top: x.top, feat: Array.from(quantize(x.f)) }))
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
  | { type: 'bgref'; bmp: ImageBitmap | null }

/** Foto do playmat vazio (mesmo tamanho do quadro reduzido), para playmats ilustrados. */
let bgRef: Img | null = null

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
  if (m.type === 'bgref') {
    if (!m.bmp) bgRef = null
    else {
      const sw = Math.min(1280, m.bmp.width)
      bgRef = pixels(m.bmp, sw, Math.round((m.bmp.height * sw) / m.bmp.width))
      m.bmp.close()
    }
    return
  }
  if (m.type === 'extend') {
    const known = new Set(ids)
    const todo = m.items.filter((it) => !known.has(it.id))
    ;(self as unknown as Worker).postMessage({ type: 'extending', n: todo.length })
    queue.push(...todo)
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
  for (const d of detectCards(small, undefined, bgRef)) {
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
  // Nada reconhecido pelo método da cor de fundo (ex.: playmat ilustrado): tenta pelo contorno das cartas.
  if (!out.some((r) => r.top[0].score >= 0.7)) {
    const e = edgeMode(small, full, sc)
    if (e.length) {
      out.length = 0
      out.push(...e)
    }
  }
  ;(self as unknown as Worker).postMessage({ id, results: out })
}
