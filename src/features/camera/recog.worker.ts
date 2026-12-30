/// <reference lib="webworker" />
import featsData from '../../data/cardFeats.json'
import pathsData from '../../data/cardPaths.json'
import { detectCards, warpCard, feature, contrast, quantize, flipQuad, rotQuad, normFeat, FEAT_W, FEAT_H, type Img, type Quad, type Detection } from './vision'
import { findCardRects, cardQuad, sameSpot, type CardRect } from './cardFinder'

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

/** Só o canal verde do índice (um terço dos números), para escolher rápido quem merece a comparação completa. */
const GREEN = FEAT_LEN / 3
const green = new Float32Array(COUNT * GREEN)
for (let i = 0; i < green.length; i++) green[i] = feats[i * 3 + 1]
const rough = new Float32Array(COUNT)
const SHORT = 200
/** As cartas do índice mais parecidas pelo verde, mais todas as do deck esperado. */
function shortList(f: Float32Array): number[] {
  const g = new Float32Array(GREEN)
  for (let j = 0; j < GREEN; j++) g[j] = f[j * 3 + 1]
  let lo = Infinity, hi = -Infinity
  for (let i = 0, o = 0; i < COUNT; i++, o += GREEN) {
    let a = 0, b = 0, c = 0, d = 0
    for (let j = 0; j < GREEN; j += 4) {
      a += g[j] * green[o + j]
      b += g[j + 1] * green[o + j + 1]
      c += g[j + 2] * green[o + j + 2]
      d += g[j + 3] * green[o + j + 3]
    }
    const s = (rough[i] = a + b + c + d)
    if (s < lo) lo = s
    if (s > hi) hi = s
  }
  // Nota de corte por contagem em faixas, sem ordenar o índice inteiro.
  const bins = new Uint32Array(256), k = 255 / (hi - lo || 1)
  for (let i = 0; i < COUNT; i++) bins[((rough[i] - lo) * k) | 0]++
  let cut = 255
  for (let n = bins[255]; n < SHORT && cut > 0; ) n += bins[--cut]
  const out: number[] = []
  for (let i = 0; i < COUNT; i++) if ((((rough[i] - lo) * k) | 0) >= cut) out.push(i)
  if (prefer.size) for (const id of preferIds()) for (const i of idPos.get(id) ?? []) if ((((rough[i] - lo) * k) | 0) < cut) out.push(i)
  return out
}
let preferCache: { of: Set<string>; ids: string[] } | null = null
/** As cartas do deck esperado, com todas as artes. */
function preferIds(): string[] {
  if (preferCache?.of !== prefer) preferCache = { of: prefer, ids: [...idPos.keys()].filter((id) => prefer.has(baseOf(id))) }
  return preferCache.ids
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
  for (const i of shortList(f)) consider(ids[i], dot(f, feats, i * FEAT_LEN) + bonus(ids[i]))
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

/** Impressão digital rápida de um retângulo de carta (menos amostras que feature(warpCard(...)), para testar muitos). */
const GRID = 4
function quickFeature(img: Img, r: CardRect, inset = 0.05): Float32Array {
  const f = new Float32Array(FEAT_LEN)
  const c = Math.cos(r.ang), s = Math.sin(r.ang)
  const { data, width, height } = img
  const iw = r.w * (1 - 2 * inset), ih = r.h * (1 - 2 * inset)
  for (let gy = 0, o = 0; gy < FEAT_H; gy++)
    for (let gx = 0; gx < FEAT_W; gx++, o += 3) {
      let a = 0, b = 0, d = 0
      for (let sy = 0; sy < GRID; sy++)
        for (let sx = 0; sx < GRID; sx++) {
          const u = ((gx + (sx + 0.5) / GRID) / FEAT_W - 0.5) * iw, v = ((gy + (sy + 0.5) / GRID) / FEAT_H - 0.5) * ih
          const x = Math.min(width - 1, Math.max(0, Math.round(r.cx + u * c - v * s)))
          const y = Math.min(height - 1, Math.max(0, Math.round(r.cy + u * s + v * c)))
          const k = (y * width + x) * 4
          a += data[k]; b += data[k + 1]; d += data[k + 2]
        }
      f[o] = a; f[o + 1] = b; f[o + 2] = d
    }
  return normFeat(f)
}
/** A mesma carta de cabeça para baixo: só inverte a ordem dos quadradinhos. */
function flipFeature(f: Float32Array): Float32Array {
  const o = new Float32Array(FEAT_LEN)
  for (let i = 0; i < FEAT_LEN; i += 3) {
    const j = FEAT_LEN - 3 - i
    o[i] = f[j]; o[i + 1] = f[j + 1]; o[i + 2] = f[j + 2]
  }
  return o
}
const lying = (r: CardRect) => Math.abs(Math.sin(r.ang)) > 0.7
const flipRect = (r: CardRect): CardRect => ({ ...r, ang: r.ang + Math.PI })

/** Diferença para a 2ª carta mais parecida, sem contar outra arte da mesma carta. */
const lead = (top: Match[]) => top[0].score - (top.find((m) => baseOf(m.id) !== baseOf(top[0].id))?.score ?? 0)

/** `hollow`: o miolo é bem mais liso que a beirada (verso de sleeve, pedaço de playmat com uma risca no canto). */
type Found = { r: CardRect; top: Match[]; f: Float32Array; hollow: boolean }

// Com a lista do deck, as cartas dela já ganham um bônus: a régua sobe junto.
const raw = (m: Match) => m.score - bonus(m.id)
const isSure = (x: Found) => x.top[0].id !== NOT_CARD && raw(x.top[0]) >= 0.85 && lead(x.top) >= 0.15 + bonus(x.top[0].id)

/** Lê o retângulo no quadro grande. Com `pool`, compara só com essas cartas. */
function readRect(full: Img, r: CardRect, sc: number, pool?: Set<string>): Found {
  const q = cardQuad({ ...r, cx: r.cx * sc, cy: r.cy * sc, w: r.w * sc, h: r.h * sc })
  const whole = warpCard(full, q, 0.05), f = feature(whole)
  const hollow = contrast(warpCard(full, q, 0.2)) < contrast(whole) * 0.72
  return { r, top: pool ? matchPool(f, pool, 8) : match(f, 8), f, hollow }
}

/** O que vale para a mesa toda: altura das cartas certas e se a maioria está deitada. */
type Table = { size: number; lying: boolean; n: number }
function tableOf(found: Found[]): Table {
  const sure = found.filter(isSure)
  const hs = sure.map((x) => x.r.h).sort((a, b) => a - b)
  // Nenhuma carta certa: provavelmente é só o playmat.
  return { size: hs.length ? hs[hs.length >> 1] : 0, lying: sure.filter((x) => lying(x.r)).length > sure.length / 2, n: sure.length }
}
const fits = (x: Found, t: Table) => t.size > 0 && x.r.h > t.size * 0.85 && x.r.h < t.size * 1.15
function isGood(x: Found, t: Table) {
  const m = x.top[0]
  if (!fits(x, t)) return false
  if (m.id === NOT_CARD) return m.score >= 0.8
  // Atravessada em relação às outras (carta virada) precisa de mais folga: é como o desenho do playmat costuma enganar.
  return isSure(x) || (!x.hollow && raw(m) >= 0.77 && raw(m) + lead(x.top) - bonus(m.id) >= (lying(x.r) !== t.lying ? 0.97 : 0.935))
}

/**
 * Modo para playmat com desenho: procura retângulos em qualquer ângulo, ajusta cada um até a carta encaixar
 * e só mostra o que ganha com folga da 2ª carta mais parecida e tem o tamanho das cartas certas da mesa.
 * O desenho do playmat, o DON!! e o verso empatam com várias cartas, por isso ficam de fora.
 * `known`: cartas do quadro anterior que continuam no lugar. `size`: altura das cartas, quando já se sabe.
 */
function finderMode(small: Img, full: Img, sc: number, known: Found[], size: number): { cards: Found[]; doubt: Found[]; table: Table } {
  type C = { r: CardRect; top: Match[] }
  const first: C[] = []
  const rects = findCardRects(small, 120, size)
  // Um contorno melhor no mesmo lugar, na outra direção, diz como a carta está: o atravessado é só um pedaço dela.
  const crossed = (r: CardRect) => rects.some((o) => o.s > r.s + 0.03 && lying(o) !== lying(r) && sameSpot(o, r) < 0.5)
  for (const r of rects) {
    if (crossed(r)) continue
    if (known.some((k) => sameSpot(k.r, r) < 0.6)) continue
    const f = quickFeature(small, r)
    const a = match(f, 8), b = match(flipFeature(f), 8)
    first.push(a[0].score >= b[0].score ? { r, top: a } : { r: flipRect(r), top: b })
  }
  first.sort((a, b) => b.top[0].score - a.top[0].score)
  const found: Found[] = [...known]
  const tried: CardRect[] = []
  const free = (r: CardRect) => !found.some((k) => isSure(k) && sameSpot(k.r, r) < 0.6)
  for (const c of first) {
    if (c.top[0].score < 0.5) break
    if (!free(c.r) || tried.filter((t) => sameSpot(t, c.r) < 0.3).length >= 3) continue
    tried.push(c.r)
    found.push(readRect(full, fitRect(small, c.r, new Set(c.top.map((m) => m.id))), sc))
  }
  let table = tableOf(found)
  // Segunda chance: carta clara ou na sombra, em que o contorno pegou só a moldura de dentro ou a de fora.
  // Agora que o tamanho é conhecido, começa dele e aceita candidatas que antes não estavam entre as primeiras.
  if (table.size) {
    const again: CardRect[] = []
    for (const c of [...first].sort((a, b) => b.r.s - a.r.s)) {
      if (again.length >= 12) break
      if (c.r.h < table.size * 0.8 || c.r.h > table.size * 1.2 || again.some((t) => sameSpot(t, c.r) < 0.3)) continue
      if (found.some((k) => isGood(k, table) && sameSpot(k.r, c.r) < 0.6)) continue
      again.push(c.r)
      const r = { ...c.r, h: table.size, w: table.size / 1.42 }
      const f = quickFeature(small, r), flip = flipFeature(f)
      const a = match(f, 24), b = match(flip, 24)
      for (const [rr, top] of a[0].score >= b[0].score ? [[r, a], [flipRect(r), b]] as const : [[flipRect(r), b], [r, a]] as const) {
        const x = readRect(full, fitRect(small, rr, new Set(top.map((m) => m.id))), sc)
        found.push(x)
        if (isGood(x, table)) break
      }
    }
    table = tableOf(found)
  }
  const cards: Found[] = [], doubt: Found[] = []
  for (const x of found.sort((a, b) => b.top[0].score + lead(b.top) - a.top[0].score - lead(a.top))) if (isGood(x, table) && !cards.some((k) => sameSpot(k.r, x.r) < 0.6)) cards.push(x)
  // Tem o tamanho de uma carta, mas não dá para dizer qual: não aparece, só fica disponível para o jogador ensinar com um clique.
  for (const x of found) if (fits(x, table) && ![...cards, ...doubt].some((k) => sameSpot(k.r, x.r) < 0.6)) doubt.push(x)
  return { cards, doubt, table }
}

/** O que já se sabe de uma mesa com playmat desenhado. A câmera fica parada: quase todo quadro é igual ao anterior. */
type Memory = { look: Float32Array; cards: Found[]; doubt: Found[]; table: Table; age: number }
const memory: Record<Side, Memory | null> = { opp: null, mine: null }
const forget = () => { memory.opp = memory.mine = null }
/** Quadros iguais seguidos que aproveitam a leitura anterior antes de procurar de novo. */
const REST = 5
const CELL = 16

/** Miniatura do quadro (brilho médio de cada quadradinho), para saber se algo mudou na mesa. */
function thumb(img: Img): Float32Array {
  const W = Math.floor(img.width / CELL), H = Math.floor(img.height / CELL)
  const out = new Float32Array(W * H)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0
      for (let yy = 1; yy < CELL; yy += 3)
        for (let xx = 1; xx < CELL; xx += 3) {
          const k = ((y * CELL + yy) * img.width + x * CELL + xx) * 4
          s += img.data[k] + 2 * img.data[k + 1] + img.data[k + 2]
        }
      out[y * W + x] = s / 100
    }
  return out
}
/** Mudou alguma coisa do tamanho de um pedaço de carta? Desconta a câmera que clareia ou escurece sozinha. */
function changed(a: Float32Array, b: Float32Array) {
  if (a.length !== b.length) return true
  let sa = 0, sb = 0
  for (let i = 0; i < a.length; i++) { sa += a[i]; sb += b[i] }
  const k = sb ? sa / sb : 1
  let n = 0
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i] * k) > 9) n++
  return n >= 4
}

/** Playmat com desenho: aproveita o que não mudou e só procura o resto. */
function readDrawn(small: Img, full: Img, sc: number, side: Side): Memory {
  const look = thumb(small)
  const old = memory[side]
  let known: Found[] = []
  if (old && !changed(look, old.look)) {
    // Confere cada carta no lugar dela, só contra as que já eram parecidas.
    known = old.cards.map((c) => readRect(full, c.r, sc, new Set(c.top.map((m) => m.id))))
    if (old.age < REST && known.every((x, i) => x.top[0].id === old.cards[i].top[0].id && isGood(x, old.table))) return (memory[side] = { ...old, cards: known, age: old.age + 1 })
  }
  // Algo mudou (ou está na hora de olhar tudo de novo): o que continua certo no lugar não precisa ser procurado.
  if (old) known = old.cards.map((c) => readRect(full, c.r, sc)).filter((x, i) => x.top[0].id === old.cards[i].top[0].id && isSure(x))
  const size = old && old.table.n >= 2 ? old.table.size : 0
  let e = finderMode(small, full, sc, known, size)
  // Nada do tamanho de antes: a câmera pode ter mudado de altura, procura em todos os tamanhos.
  if (size && !e.cards.length) e = finderMode(small, full, sc, [], 0)
  return (memory[side] = { look, ...e, age: 0 })
}

/** Ajuste fino: mexe na posição, no tamanho e no ângulo enquanto a carta ficar mais parecida com uma das candidatas. */
function fitRect(img: Img, start: CardRect, pool: Set<string>): CardRect {
  let best = start, score = -1
  const test = (r: CardRect) => {
    const ratio = r.h / r.w
    if (ratio < 1.2 || ratio > 1.52) return
    const v = matchPool(quickFeature(img, r), pool, 1)[0].score
    if (v > score + 1e-4) { score = v; best = r }
  }
  test(start)
  for (let step = 0.06; step > 0.012; step /= 2)
    for (let it = 0; it < 4; it++) {
      const b = best, before = score
      const dx = b.w * step * Math.cos(b.ang), dy = b.w * step * Math.sin(b.ang)
      for (const k of [-1, 1]) {
        test({ ...b, cx: b.cx + k * dx, cy: b.cy + k * dy })
        test({ ...b, cx: b.cx - k * dy, cy: b.cy + k * dx })
        test({ ...b, w: b.w * (1 + k * step) })
        test({ ...b, h: b.h * (1 + k * step) })
        test({ ...b, w: b.w * (1 + k * step), h: b.h * (1 + k * step) })
        test({ ...b, ang: b.ang + k * step })
      }
      if (score === before) break
    }
  return best
}

const mid = (q: Quad) => ({ x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[2].y) / 2 })

/** Playmat liso: as manchas do quadro são cartas soltas. Mancha maior que isto (parte do quadro) = o playmat tem desenho. */
const DRAWN = 0.2

/** Reconhece as cartas de um quadro (small = reduzido para detectar, full = original para comparar). Exportado para testes. */
export function recognizeFrame(small: Img, full: Img, side: Side = 'opp'): RecogResult[] {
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
      const mm = match(f, 8)
      if (!best || mm[0].score > best[0].score) { best = mm; bestF = f }
    }
    return { quad: q, landscape: d.landscape, top: best!, feat: Array.from(quantize(bestF!)), weak: isWeak(best![0]) }
  }
  const taken = (list: RecogResult[], q: Quad) => {
    const c = mid(q), size = Math.min(side2(q[0], q[1]), side2(q[1], q[2]))
    return list.some((r) => Math.hypot(mid(r.quad).x - c.x, mid(r.quad).y - c.y) < size * 0.5)
  }
  const show = (m: Memory) => [...m.cards.map((x) => ({ x, weak: false })), ...m.doubt.map((x) => ({ x, weak: true }))].map(({ x, weak }): RecogResult => ({
    quad: cardQuad(x.r).map((p) => ({ x: p.x * sc, y: p.y * sc })) as Quad,
    landscape: lying(x.r),
    top: x.top,
    feat: Array.from(quantize(x.f)),
    weak,
  }))
  // A mesa já se mostrou desenhada: vai direto. Se as cartas sumirem todas, confere de novo que tipo de mesa é.
  let m: Memory | null = null
  if (memory[side] && !bgRef) {
    m = readDrawn(small, full, sc, side)
    if (m.cards.length || m.age) return show(m)
  }
  const look: { biggest?: number } = {}
  const byColor = detectCards(small, look)
  for (const d of bgRef ? detectCards(small, undefined, bgRef) : byColor) {
    const r = read(d)
    if (r) out.push(r)
  }
  // A foto do "playmat vazio" pode ter saído com carta na mesa, e essa carta não aparece como mudança.
  // Procura também pela cor do fundo e aproveita o que foi reconhecido com segurança.
  if (bgRef)
    for (const d of byColor) {
      const r = read(d)
      if (r && r.top[0].score >= SURE && !taken(out, r.quad)) out.push(r)
    }
  // Playmat com desenho (ou nada reconhecido pela cor do fundo): procura pelo formato das cartas.
  const drawn = (look.biggest ?? 0) > DRAWN
  if (!drawn && out.some((r) => r.top[0].score >= 0.7)) {
    memory[side] = null
    return out
  }
  m ??= readDrawn(small, full, sc, side)
  const cards = show(m)
  if (!drawn) {
    memory[side] = null
    if (!m.cards.length) return out
  }
  // Do outro método só entra o que ganhou com folga: ali o desenho do playmat também parece carta.
  for (const r of out) if (r.top[0].score >= SURE && lead(r.top) >= 0.15 && !taken(cards.filter((x) => !x.weak), r.quad)) cards.unshift(r)
  return cards
}
const side2 = (a: Quad[0], b: Quad[0]) => Math.hypot(a.x - b.x, a.y - b.y)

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
    forget()
    return
  }
  if (m.type === 'extra') {
    for (const x of m.entries) extra.push({ id: x.id, feat: Int8Array.from(x.feat) })
    return
  }
  if (m.type === 'prefer') {
    prefers[m.side] = new Set(m.ids.map(baseOf))
    memory[m.side] = null
    return
  }
  if (m.type === 'bgref') {
    memory[m.side] = null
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
  const out = recognizeFrame(small, full, m.side)
  ;(self as unknown as Worker).postMessage({ id, results: out })
}

/** Testes: foto do playmat vazio e correções do jogador. */
export function setBgRefForTest(img: Img | null) {
  bgRef = img
}
export function setLearnedForTest(entries: { id: string; feat: number[] }[]) {
  learned = entries.map((x) => ({ id: x.id, feat: Int8Array.from(x.feat), bonus: LEARNED_BONUS }))
  forget()
}
/** Testes: dá prioridade a uma lista de cartas (como o deck do oponente). */
export function setPreferForTest(list: string[]) {
  prefer = new Set(list)
  forget()
}
/** Testes: esquece as mesas já vistas (como abrir a câmera de novo). */
export const forgetForTest = forget
