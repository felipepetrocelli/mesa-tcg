/// <reference lib="webworker" />
import featsData from '../../data/cardFeats.json'
import pathsData from '../../data/cardPaths.json'
import { detectCards, warpCard, feature, contrast, quantize, flipQuad, rotQuad, makeSat, rectFeature, type Img, type Quad, type Detection } from './vision'
import { edgeRectsMulti, rectQuad, iou, type EdgeRect } from './edgeDetect'

const FEAT_LEN: number = featsData.featLen
const ids: string[] = pathsData.ids.split(',')
const bin = atob(featsData.feats)
const feats = new Int8Array(bin.length)
for (let i = 0; i < bin.length; i++) feats[i] = (bin.charCodeAt(i) << 24) >> 24
const COUNT = feats.length / FEAT_LEN

/** Cartas ensinadas pelo jogador (correções), vistas pela própria câmera. */
/** Correções: as deste navegador (bônus maior) e as compartilhadas por outros jogadores (s, bônus menor). */
let learned: { id: string; feat: Int8Array; bonus: number }[] = []
/** Cartas que não estavam no índice embutido, indexadas aqui a partir das imagens em inglês. */
const extra: { id: string; feat: Int8Array }[] = []
const LEARNED_BONUS = 0.03
const SHARED_BONUS = 0.01
/** De quem é a mesa do quadro: a do oponente ou a minha. Cada uma tem a sua lista de deck e a sua foto de playmat vazio. */
export type Side = 'opp' | 'mine'
/** Cartas do deck de quem está na mesa do quadro atual: ganham prioridade. */
let prefer = new Set<string>()
const prefers: Record<Side, Set<string>> = { opp: prefer, mine: new Set() }
const PREFER_BONUS = 0.05
const baseOf = (id: string) => id.split('_')[0]
const bonus = (id: string) => (prefer.size && prefer.has(baseOf(id)) ? PREFER_BONUS : 0)

/** "Carta" ensinada pelo jogador para o que não deve ser lido (DON!!, verso, objeto na mesa). */
export const NOT_CARD = '-'
/** Abaixo disso o recorte é liso (playmat vazio, sombra). A impressão digital iguala o contraste, então até um liso "parece" uma carta. */
const MIN_CONTRAST = 9
/** Nota a partir da qual uma carta vale sozinha, mesmo sem outra evidência. */
const SURE = 0.76
const isFlat = (full: Img, q: Quad) => contrast(warpCard(full, q, 0.05)) < MIN_CONTRAST

export type Match = { id: string; score: number }
export type RecogResult = {
  quad: Quad
  landscape: boolean
  top: Match[]
  /** Impressão digital (int8) da melhor orientação, para ensinar o app. */
  feat: number[]
  /** Com a lista do deck do oponente: parecido demais com nada (DON!! e versos ficam nessa faixa). Não mostrar. */
  weak?: boolean
}

/** Cartas certas do deck passam de 0,8 com o bônus; DON!!, verso e carta de fora ficam abaixo. */
const isWeak = (m: Match) => prefer.size > 0 && m.id !== NOT_CARD && m.score < (prefer.has(baseOf(m.id)) ? 0.78 : 0.8)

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
  for (const l of learned) consider(l.id, dot(f, l.feat, 0) + l.bonus + bonus(l.id))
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
  for (const l of learned) if (pool.has(l.id)) put(l.id, dot(f, l.feat, 0) + l.bonus + bonus(l.id))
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
  const preferIds: string[] = [...prefer].flatMap((b) => ids.filter((id) => baseOf(id) === b)).slice(0, 400)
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
      // Com a lista do deck: o verso/DON!! e cartas fora do deck chegam a ~0,75; as cartas certas passam de 0,8.
      if (prefer.size && x.top[0].score < 0.78) return false
      // Sem a lista: nota baixa só vale se ganhar com folga da 2ª carta (o desenho do playmat empata entre várias).
      if (!prefer.size && x.top[0].score < 0.8 && x.top[0].score - x.top[1].score < 0.09) return false
      if (ref) return L > ref * 0.8 && L < ref * 1.25 && x.top[0].score >= MIN_EDGE + 0.02
      return x.top[0].score >= SURE_EDGE - 0.02
    })
    .sort((a, b) => b.top[0].score - a.top[0].score)
  const kept: R[] = []
  for (const x of ok) if (!kept.some((k) => iou(k.r, x.r) > 0.25)) kept.push(x)
  // Cartas que o contorno não achou (brilho do sleeve, desenho do playmat por trás): procura por janela deslizante
  // do tamanho das cartas já reconhecidas, comparando só com as cartas esperadas (deck do oponente e cartas já vistas).
  // Só entra na lista de "já vistas" quem ganhou com folga (o DON!! e o verso empatam com várias cartas).
  for (const x of kept) if (x.top[0].score >= 0.85 && x.top[0].score - x.top[1].score >= 0.1) seen.set(x.top[0].id, (seen.get(x.top[0].id) ?? 0) + 1)
  const portrait = kept.filter((x) => x.top[0].score >= SURE_EDGE && !x.r.landscape)
  if (portrait.length) {
    const ws = portrait.map((x) => x.r.w).sort((a, b) => a - b)
    const hs = portrait.map((x) => x.r.h).sort((a, b) => a - b)
    const cw = ws[ws.length >> 1]
    const ch = hs[hs.length >> 1]
    const pool = new Set<string>([...preferIds, ...learned.map((l) => l.id), ...seen.keys()].map(baseOf))
    const poolIds = new Set<string>()
    for (const b of pool) for (const id of ids) if (baseOf(id) === b) poolIds.add(id)
    const t0 = performance.now()
    if (poolIds.size && poolIds.size <= 600) for (const x of slideSearch(full, cw, ch, kept.map((k) => k.r), poolIds, prefer.size ? 0.8 : 0.84)) kept.push(x)
    slideMs = performance.now() - t0
  }
  return kept.filter((x) => !isFlat(full, x.q)).map((x) => ({ quad: rectQuad(x.r), landscape: x.r.landscape, top: x.top, feat: Array.from(quantize(x.f)) }))
}

export let slideMs = 0
/** Cartas vistas com segurança nos últimos quadros (entram na busca por janela). */
const seen = new Map<string, number>()

type Box = { x: number; y: number; w: number; h: number; landscape: boolean; s: number }
function slideSearch(full: Img, cw: number, ch: number, taken: Box[], pool: Set<string>, thr: number) {
  type R = { r: Box; top: Match[]; f: Float32Array; q: Quad }
  const cands: R[] = []
  const step = Math.max(5, Math.round(cw / 6))
  const S = makeSat(full)
  for (const land of [false, true]) {
    const w = land ? ch : cw
    const h = land ? cw : ch
    for (let y = 0; y + h <= full.height; y += step)
      for (let x = 0; x + w <= full.width; x += step) {
        const r: Box = { x, y, w, h, landscape: land, s: 0 }
        if (taken.some((t) => iou(t, r) > 0.2)) continue
        for (const flip of [false, true]) {
          const f = rectFeature(S, x, y, w, h, land, flip)
          const top = matchPool(f, pool)
          if (top[0].score >= thr - 0.08) cands.push({ r, top, f, q: flip ? flipQuad(rectQuad(r)) : rectQuad(r) })
        }
      }
  }
  cands.sort((a, b) => b.top[0].score - a.top[0].score)
  const out: R[] = []
  let tries = 0
  for (const c of cands) {
    if (out.length >= 12 || tries++ > 30) break
    if (out.some((o) => iou(o.r, c.r) > 0.2) || taken.some((t) => iou(t, c.r) > 0.2)) continue
    // Ajuste fino em volta do melhor ponto.
    let best = c
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const r = { ...c.r, x: c.r.x + (dx * step) / 3, y: c.r.y + (dy * step) / 3 }
        for (const q of [rectQuad(r), flipQuad(rectQuad(r))]) {
          const f = feature(warpCard(full, q, 0.045))
          const top = matchPool(f, pool)
          if (top[0].score > best.top[0].score) best = { r, top, f, q }
        }
      }
    // Precisa ganhar com folga da 2ª carta mais parecida (desenho do playmat costuma empatar entre várias).
    if (best.top[0].score >= thr && best.top[0].score - best.top[1].score >= 0.12 && !out.some((o) => iou(o.r, best.r) > 0.2)) out.push(best)
  }
  return out
}


const mid = (q: Quad) => ({ x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 })

/** Reconhece as cartas de um quadro (small = reduzido para detectar, full = original para comparar). Exportado para testes. */
export function recognizeFrame(small: Img, full: Img): RecogResult[] {
  const sc = full.width / small.width
  const out: RecogResult[] = []
  const read = (d: Detection): RecogResult | null => {
    const q = d.quad.map((p) => ({ x: p.x * sc, y: p.y * sc })) as Quad
    if (isFlat(full, q)) return null
    const cands = d.landscape ? [rotQuad(q), flipQuad(rotQuad(q)), q, flipQuad(q)] : [q, flipQuad(q)]
    let best: Match[] | null = null
    let bestF: Float32Array | null = null
    for (const c of cands) {
      const f = feature(warpCard(full, c, 0.05))
      const mm = match(f)
      if (!best || mm[0].score > best[0].score) { best = mm; bestF = f }
    }
    return { quad: q, landscape: d.landscape, top: best!, feat: Array.from(quantize(bestF!)), weak: isWeak(best![0]) }
  }
  for (const d of detectCards(small, undefined, bgRef)) {
    const r = read(d)
    if (r) out.push(r)
  }
  // A foto do "playmat vazio" pode ter saído com carta na mesa, e essa carta não aparece como mudança.
  // Procura também pela cor do fundo e aproveita o que foi reconhecido com segurança.
  if (bgRef)
    for (const d of detectCards(small)) {
      const c = mid(d.quad)
      if (out.some((r) => Math.hypot(mid(r.quad).x - c.x * sc, mid(r.quad).y - c.y * sc) < Math.sqrt(d.area) * sc * 0.4)) continue
      const r = read(d)
      if (r && r.top[0].score >= SURE) out.push(r)
    }
  // Nada reconhecido pelo método da cor de fundo (ex.: playmat ilustrado): tenta pelo contorno das cartas.
  if (!out.some((r) => r.top[0].score >= 0.7)) {
    const e = edgeMode(small, full, sc)
    if (e.length) {
      out.length = 0
      out.push(...e)
    }
  }
  return out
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
  | { type: 'frame'; bmp: ImageBitmap; id: number; side: Side }
  | { type: 'learned'; entries: { id: string; feat: number[]; s?: boolean }[] }
  | { type: 'extra'; entries: { id: string; feat: number[] }[] }
  | { type: 'extend'; items: { id: string; url: string }[] }
  | { type: 'prefer'; ids: string[]; side: Side }
  | { type: 'bgref'; bmp: ImageBitmap | null; side: Side }

/** Foto do playmat vazio (mesmo tamanho do quadro reduzido), para playmats ilustrados. */
let bgRef: Img | null = null
const bgRefs: Record<Side, Img | null> = { opp: null, mine: null }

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
// Uma imagem por vez (~240 KB cada), para não disputar a internet com o vídeo da partida.
function pump() {
  while (running < 1 && queue.length) {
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
    learned = m.entries.map((x) => ({ id: x.id, feat: Int8Array.from(x.feat), bonus: x.s ? SHARED_BONUS : LEARNED_BONUS }))
    return
  }
  if (m.type === 'extra') {
    for (const x of m.entries) extra.push({ id: x.id, feat: Int8Array.from(x.feat) })
    return
  }
  if (m.type === 'prefer') {
    prefers[m.side] = new Set(m.ids.map(baseOf))
    return
  }
  if (m.type === 'bgref') {
    if (!m.bmp) bgRefs[m.side] = null
    else {
      const sw = Math.min(1280, m.bmp.width)
      bgRefs[m.side] = pixels(m.bmp, sw, Math.round((m.bmp.height * sw) / m.bmp.width))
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
  prefer = prefers[m.side]
  bgRef = bgRefs[m.side]
  const full = pixels(bmp, bmp.width, bmp.height)
  const sw = Math.min(1280, bmp.width)
  const sh = Math.round((bmp.height * sw) / bmp.width)
  const small = sw === bmp.width ? full : pixels(bmp, sw, sh)
  bmp.close()
  const out = recognizeFrame(small, full)
  ;(self as unknown as Worker).postMessage({ id, results: out })
}

/** Testes: foto do playmat vazio e correções do jogador. */
export function setBgRefForTest(img: Img | null) {
  bgRef = img
}
export function setLearnedForTest(entries: { id: string; feat: number[] }[]) {
  learned = entries.map((x) => ({ id: x.id, feat: Int8Array.from(x.feat), bonus: LEARNED_BONUS }))
}
/** Testes: dá prioridade a uma lista de cartas (como o deck do oponente). */
export function setPreferForTest(list: string[]) {
  prefer = new Set(list)
}
