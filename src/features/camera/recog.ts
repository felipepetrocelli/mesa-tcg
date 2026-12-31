/// <reference lib="webworker" />
// Reconhecimento, sem as cartas: recog.worker.ts traz o índice de One Piece embutido; recogGame.worker.ts baixa o do jogo escolhido.
import { artFeature, ART_W, ART_H, detectCards, warpCard, feature, contrast, quantize, flipQuad, rotQuad, normFeat, FEAT_LEN, FEAT_W, FEAT_H, type Img, type Quad, type Detection, type ArtWindow, type Win } from './vision'
import { readBigIndex, rowFeat, topK as topRows, type BigIndex } from './bigIndex'
import { findCardRects, CARD_RATIO, cardQuad, sameSpot, type CardRect } from './cardFinder'

/** Índice em uso (setIndex). Um id pode ter várias fotos. */
let ids: string[] = []
let feats = new Int8Array(0)
let COUNT = 0
let ready = false
/** Índice compacto (Magic, 51 mil fotos): no lugar de `feats`. */
let big: BigIndex | null = null
/** Número do desenho de cada linha do índice compacto, para o mesmo desenho contar uma vez só. */
let drawing: Int32Array | undefined
/** Linhas do índice compacto já abertas (cartas do deck e candidatas do ajuste fino). */
const opened = new Map<number, Int8Array>()
/** Parte da carta que o índice olha. Em Magic é só a ilustração: a moldura é quase igual em todas. */
let win: Win | undefined
/** Impressões com o mesmo desenho: id → id que representa todas. Vazio em One Piece (lá a arte alternativa tem o mesmo código). */
let faces = new Map<string, string>()
const faceOf = (id: string) => faces.get(id) ?? id
/** Outros jogos: id → id que representa a carta, com qualquer desenho (é o baseOf de One Piece). */
const sameCard = new Map<string, string>()
const cardOf = (id: string) => sameCard.get(id) ?? baseOf(id)

/** O índice em uso compara só esta janela da carta (a ilustração); null = a carta inteira. */
let art: ArtWindow | null = null
/** Altura dividida pela largura da carta do jogo. */
let ratio = CARD_RATIO
const featOf = (img: Img, q: Quad) => (art ? artFeature(img, q, art) : feature(warpCard(img, q, 0.05, win)))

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
/** Dessas, as que estão mesmo na lista (o bônus vale para todas as impressões da carta). */
const exact: Record<Side, Set<string>> = { opp: new Set(), mine: new Set() }
let inDeck = exact.opp
const baseOf = (id: string) => id.split('_')[0]
const bonus = (id: string) => (prefer.size && prefer.has(baseOf(id)) ? PREFER_BONUS : 0)

/** "Carta" ensinada pelo jogador para o que não deve ser lido (DON!!, verso, objeto na mesa). */
export const NOT_CARD = '-'
/** Abaixo disso o recorte é liso (playmat vazio, sombra). A impressão digital iguala o contraste, então até um liso "parece" uma carta. */
const MIN_CONTRAST = 9
/** Nota a partir da qual uma carta vale sozinha, mesmo sem outra evidência. */
const SURE = 0.76
const isFlat = (full: Img, q: Quad) => contrast(warpCard(full, q, 0.05)) < MIN_CONTRAST

/** `face`: outras impressões têm o mesmo desenho; este é o código que vale por todas. */
export type Match = { id: string; score: number; face?: string }
export type RecogResult = {
  quad: Quad
  landscape: boolean
  top: Match[]
  /** Impressão digital (int8) da melhor orientação, para ensinar o app. */
  feat: number[]
  /** Com a lista do deck do oponente: parecido demais com nada (DON!! e versos ficam nessa faixa). Outros jogos: empatou com outra carta. Não mostrar. */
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
    const face = faces.size ? faceOf(id) : id
    const k = best.findIndex((b) => (faces.size ? faceOf(b.id) : b.id) === face)
    if (k >= 0) {
      if (best[k].score >= score) return
      best.splice(k, 1)
    }
    best.push({ id, score })
    best.sort((a, b) => b.score - a.score)
    if (best.length > topK) best.pop()
  }
  if (big) for (const h of topRows(big, f, topK, { bonus: deckRows(), group: drawing })) consider(ids[h.row], h.score)
  else for (let i = 0; i < COUNT; i++) consider(ids[i], dot(f, feats, i * FEAT_LEN) + bonus(ids[i]))
  for (const x of extra) consider(x.id, dot(f, x.feat, 0) + bonus(x.id))
  for (const l of learned) consider(l.id, dot(f, l.feat, 0) + l.bonus + bonus(l.id))
  while (best.length < 3) best.push({ id: '', score: 0 })
  return faces.size ? best.map((m) => pickPrint(f, m)) : best
}

let rowsFor: Set<string> | null = null
let rows = new Map<number, number>()
/** Linhas do índice compacto com bônus: as cartas do deck. */
function deckRows(): Map<number, number> {
  if (rowsFor !== prefer) {
    rows = new Map([...prefer].flatMap((id) => (idPos.get(id) ?? []).map((i): [number, number] => [i, PREFER_BONUS])))
    rowsFor = prefer
  }
  return rows
}
/** Nota contra uma linha do índice. */
function rowScore(f: Float32Array, i: number): number {
  if (!big) return dot(f, feats, i * FEAT_LEN)
  let r = opened.get(i)
  if (!r) {
    if (opened.size > 3000) opened.clear()
    opened.set(i, (r = rowFeat(big, i)))
  }
  return dot(f, r, 0)
}

/** Notas mais próximas que isto não dizem qual das impressões com o mesmo desenho é a da mesa. */
const TIE = 0.012
/** Entre impressões que empatam, fica a que está no deck; depois, a mais nova (o índice vem da mais antiga para a mais nova). */
function pickPrint(f: Float32Array, m: Match): Match {
  const face = faceOf(m.id)
  const list = prints.get(face)
  if (!list) return m
  let id = m.id
  for (const x of list) {
    if (inDeck.has(id) && !inDeck.has(x)) continue
    if (matchPool(f, new Set([x]), 1)[0].score >= m.score - TIE) id = x
  }
  return { id, score: m.score, face }
}

/** Índice rápido id → posições no índice embutido (para comparar só com algumas cartas). */
const idPos = new Map<string, number[]>()
/** Quem representa o desenho → todas as impressões com ele, da mais antiga para a mais nova. */
const prints = new Map<string, string[]>()

/** Troca as cartas conhecidas. `groups[i]`: quantas posições atrás está a primeira foto com o mesmo desenho ; `names[i]`, com a mesma carta (scripts/lib/cardIndex.ts). */
export function setIndex(list: string[], data: Int8Array<ArrayBuffer> | BigIndex, groups?: number[], names?: number[], window?: Win) {
  ids = list
  big = data instanceof Int8Array ? null : data
  feats = data instanceof Int8Array ? data : new Int8Array(0)
  COUNT = feats.length / FEAT_LEN
  win = window
  opened.clear()
  rowsFor = null
  idPos.clear()
  ids.forEach((id, i) => {
    const l = idPos.get(id)
    if (l) l.push(i)
    else idPos.set(id, [i])
  })
  sameCard.clear()
  names?.forEach((back, i) => sameCard.set(ids[i], ids[i - back]))
  faces = new Map()
  prints.clear()
  groups?.forEach((back, i) => {
    const a = root(ids[i]), b = root(ids[i - back])
    if (a !== b) faces.set(a, b)
  })
  for (const id of faces.keys()) faces.set(id, root(id))
  if (faces.size)
    for (const id of idPos.keys()) {
      const l = prints.get(faceOf(id))
      if (l) l.push(id)
      else prints.set(faceOf(id), [id])
    }
  for (const [face, l] of prints) if (l.length < 2) prints.delete(face)
  drawing = undefined
  if (big) {
    const no = new Map<string, number>()
    drawing = Int32Array.from(ids, (id) => no.get(faceOf(id)) ?? (no.set(faceOf(id), no.size), no.size - 1))
  }
  ready = true
}
function root(id: string): string {
  for (let up = faces.get(id); up; up = faces.get(id)) id = up
  return id
}

/** Compara só com as cartas do conjunto (todas as versões de cada id). */
function matchPool(f: Float32Array, pool: Set<string>, k = 3): Match[] {
  const out = new Map<string, number>()
  const put = (id: string, sc: number) => {
    if ((out.get(id) ?? -9) < sc) out.set(id, sc)
  }
  for (const id of pool) {
    for (const i of idPos.get(id) ?? []) put(id, rowScore(f, i) + bonus(id))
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
  const [x0, y0, x1, y1] = art ?? (win ?? [0, 0, 1, 1]).map((v) => inset + (1 - 2 * inset) * v)
  const [cols, rows] = art ? [ART_W, ART_H] : [FEAT_W, FEAT_H]
  const iw = r.w * (x1 - x0), ih = r.h * (y1 - y0), mu = r.w * ((x0 + x1) / 2 - 0.5), mv = r.h * ((y0 + y1) / 2 - 0.5)
  for (let gy = 0, o = 0; gy < rows; gy++)
    for (let gx = 0; gx < cols; gx++, o += 3) {
      let a = 0, b = 0, d = 0
      for (let sy = 0; sy < GRID; sy++)
        for (let sx = 0; sx < GRID; sx++) {
          const u = mu + ((gx + (sx + 0.5) / GRID) / cols - 0.5) * iw, v = mv + ((gy + (sy + 0.5) / GRID) / rows - 0.5) * ih
          const x = Math.min(width - 1, Math.max(0, Math.round(r.cx + u * c - v * s)))
          const y = Math.min(height - 1, Math.max(0, Math.round(r.cy + u * s + v * c)))
          const k = (y * width + x) * 4
          a += data[k]; b += data[k + 1]; d += data[k + 2]
        }
      f[o] = a; f[o + 1] = b; f[o + 2] = d
    }
  return normFeat(f)
}
/** A mesma carta de cabeça para baixo: só inverte a ordem dos quadradinhos. Só vale para a carta inteira, que tem o mesmo centro nos dois sentidos. */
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
const lead = (top: Match[]) => top[0].score - (top.find((m) => cardOf(m.id) !== cardOf(top[0].id))?.score ?? (sameCard.size && !win ? top[top.length - 1].score : 0))

/** Outros jogos: com menos folga que isto, costuma ser uma carta que não está no índice (medido em Pokémon: sai 97% das trocas e perde 4% das certas). */
const MIN_LEAD = 0.05
/** Nota tão alta que basta uma folga pequena: energias básicas são todas parecidas entre si. */
const NEARLY_EQUAL = 0.94
/** Índice só da ilustração, com 51 mil desenhos: sempre há um parecido, e a nota sozinha não diz nada (medido em Magic: sai 9 de 10 trocas e perde 1% das certas). */
const MIN_LEAD_ART = 0.07
const isTie = (top: Match[]) => sameCard.size > 0 && top[0].id !== NOT_CARD && lead(top) < (win ? MIN_LEAD_ART : top[0].score - bonus(top[0].id) >= NEARLY_EQUAL ? 0.02 : MIN_LEAD)

/** Altura (px do quadro) das cartas já reconhecidas em cada mesa: a câmera fica parada, então a próxima busca é bem mais curta. */
const cardSize: Record<Side, number> = { opp: 0, mine: 0 }

/**
 * Modo para playmat com desenho: procura retângulos em qualquer ângulo, ajusta cada um até a carta encaixar
 * e só mostra o que ganha com folga da 2ª carta mais parecida e tem o tamanho das cartas certas da mesa.
 * O desenho do playmat, o DON!! e o verso empatam com várias cartas, por isso ficam de fora.
 */
function finderMode(small: Img, full: Img, sc: number, size = 0, busy?: (r: CardRect) => boolean): { cards: RecogResult[]; size: number } {
  type C = { r: CardRect; top: Match[] }
  const first: C[] = []
  /** Os mesmos retângulos do outro lado: de cabeça para baixo, a caixa de texto também parece alguma ilustração. */
  const other: C[] = []
  for (const r of findCardRects(small, 160, size, ratio)) {
    if (busy?.(r)) continue
    const f = quickFeature(small, r)
    // Já se sabe o tamanho das cartas: vai direto para o `refit`, que compara só os que usar.
    if (win && size) {
      const side = (r: CardRect, f?: Float32Array): C => {
        let top: Match[] | undefined
        return { r, get top() { return (top ??= match(f ?? quickFeature(small, r), 8)) } }
      }
      first.push(side(r, f))
      other.push(side(flipRect(r)))
      continue
    }
    const a = match(f, 8), b = match(win || art ? quickFeature(small, flipRect(r)) : flipFeature(f), 8)
    const flip = a[0].score < b[0].score
    first.push(flip ? { r: flipRect(r), top: b } : { r, top: a })
    if (win) other.push(flip ? { r, top: a } : { r: flipRect(r), top: b })
  }
  // Olhando só a ilustração, contorno errado também tira nota alta: aí vale a ordem do contorno mais nítido.
  if (!win) first.sort((a, b) => b.top[0].score - a.top[0].score)
  // Com a lista do deck, as cartas dela já ganham um bônus: a régua sobe junto.
  const plus = (m: Match) => bonus(m.id)
  const isSure = (x: C) => x.top[0].id !== NOT_CARD && x.top[0].score - plus(x.top[0]) >= 0.85 && lead(x.top) >= 0.15 + plus(x.top[0])
  const found: (C & { f: Float32Array })[] = []
  const readAt = (r: CardRect) => {
    const f = featOf(full, cardQuad({ ...r, cx: r.cx * sc, cy: r.cy * sc, w: r.w * sc, h: r.h * sc }))
    return { r, top: match(f, 8), f }
  }
  const tried: CardRect[] = []
  if (!win || !size) for (const c of first) {
    if (c.top[0].score < 0.5) { if (win) continue; break }
    if (found.some((k) => isSure(k) && sameSpot(k.r, c.r) < 0.6) || tried.filter((t) => sameSpot(t, c.r) < 0.3).length >= 3) continue
    tried.push(c.r)
    const best = fitRect(small, c.r, new Set(c.top.map((m) => m.id)))
    found.push(readAt(best))
  }
  const certain = found.filter(isSure)
  const sure = certain.map((x) => x.r.h).sort((a, b) => a - b)
  const mostly = (l: C[]) => l.filter((x) => lying(x.r)).length > l.length / 2
  let mostLying = mostly(certain)
  // Nenhuma carta certa: provavelmente é só o playmat.
  let ref = win && size ? size : sure.length ? sure[sure.length >> 1] : 0
  if (win && ref) {
    refit(small, ref, first.map((c, i) => [c, other[i]]), found, isSure, readAt)
    const now = found.filter((x) => isSure(x) && Math.abs(x.r.h / ref - 1) < 0.15)
    const h = now.map((x) => x.r.h).sort((a, b) => a - b)
    mostLying = mostly(now)
    sure.splice(0, sure.length, ...h)
    if (h.length) ref = h[h.length >> 1]
  }
  const good = (x: C) => {
    const m = x.top[0], sum = m.score - plus(m) + lead(x.top) - plus(m)
    if (!ref || x.r.h < ref * 0.85 || x.r.h > ref * 1.15) return false
    if (m.id === NOT_CARD) return m.score >= 0.8
    if (win && isTie(x.top)) return false
    // Atravessada em relação às outras (carta virada) precisa de mais folga: é como o desenho do playmat costuma enganar.
    return isSure(x) || (m.score - plus(m) >= 0.77 && sum >= (lying(x.r) !== mostLying ? 0.97 : 0.935))
  }
  const kept: typeof found = []
  for (const x of found.sort((a, b) => b.top[0].score + lead(b.top) - a.top[0].score - lead(a.top))) if (good(x) && !kept.some((k) => sameSpot(k.r, x.r) < (win && !isSure(x) ? 0.9 : 0.6))) kept.push(x)
  const result = (k: (typeof found)[number], weak: boolean): RecogResult => ({
    quad: cardQuad(k.r).map((p) => ({ x: p.x * sc, y: p.y * sc })) as Quad,
    landscape: lying(k.r),
    top: k.top,
    feat: Array.from(quantize(k.f)),
    weak,
  })
  const cards = kept.map((k) => result(k, false))
  // Tem o tamanho de uma carta, mas não dá para dizer qual: não aparece, só fica disponível para o jogador ensinar com um clique.
  const doubt: typeof found = []
  for (const x of found)
    if (ref && x.r.h > ref * 0.85 && x.r.h < ref * 1.15 && ![...kept, ...doubt].some((k) => sameSpot(k.r, x.r) < 0.6)) doubt.push(x)
  cards.push(...doubt.map((k) => result(k, true)))
  return { cards, size: sure.length >= 2 ? ref : 0 }
}

/**
 * Com 51 mil desenhos, um contorno torto (só a ilustração, só a caixa de texto) já "parece" outra carta e o ajuste fino para ali.
 * Sabendo o tamanho das cartas da mesa, tenta de novo cada lugar em dúvida, só com os contornos desse tamanho.
 */
function refit(small: Img, h: number, first: { r: CardRect; top: Match[] }[][], found: { r: CardRect; top: Match[]; f: Float32Array }[], isSure: (x: { r: CardRect; top: Match[] }) => boolean, at: (r: CardRect) => { r: CardRect; top: Match[]; f: Float32Array }) {
  const near = (a: CardRect, b: CardRect) => Math.hypot(a.cx - b.cx, a.cy - b.cy) < h * 0.3
  const fits = (r: CardRect) => Math.abs(r.h / h - 1) < 0.1
  const spots: (typeof first)[] = []
  for (const x of first) {
    if (!fits(x[0].r) || found.some((k) => isSure(k) && near(k.r, x[0].r) && fits(k.r))) continue
    const s = spots.find((l) => near(l[0][0].r, x[0].r))
    if (!s) spots.push([x])
    else if (s.length < 5) s.push(x)
  }
  for (const s of spots) {
    const pools = [0, 1].map(() => new Set<string>())
    const up = (r: CardRect) => +(Math.cos(r.ang - s[0][0].r.ang) < 0)
    for (const x of s.flat()) for (const m of x.top) pools[up(x.r)].add(m.id)
    search: for (const pair of s)
      for (const x of pair) {
        const y = at(fitRect(small, x.r, pools[up(x.r)]))
        found.push(y)
        if (isSure(y)) break search
      }
  }
}

/** Ajuste fino: mexe na posição, no tamanho e no ângulo enquanto a carta ficar mais parecida com uma das candidatas. */
function fitRect(img: Img, start: CardRect, pool: Set<string>): CardRect {
  let best = start, score = -1
  const test = (r: CardRect) => {
    const off = r.h / r.w / ratio
    if (off < 0.86 || off > 1.089) return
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

/** Borda preta em playmat escuro: o contorno achado é o de dentro da borda. Onde fica a janela nesse caso. */
const inner = ([a, b, c, d]: Win): Win => [(a - 0.04) / 0.92, (b - 0.03) / 0.93, (c - 0.04) / 0.92, (d - 0.03) / 0.93]
/** De que lado está a carta, antes do ajuste fino. */
function fitSide(full: Img, cands: Quad[], start: Win): Quad {
  const score = cands.map((c) => Math.max(...[start, inner(start)].map((w) => match(feature(warpCard(full, c, 0.05, w)), 1)[0].score)))
  return cands[score.indexOf(Math.max(...score))]
}
/** Ajuste fino da janela da ilustração: mexe na posição e no tamanho enquanto ela ficar mais parecida com uma das candidatas. */
function fitArt(full: Img, q: Quad, start: Win): Float32Array {
  const at = (w: Win) => feature(warpCard(full, q, 0.05, w))
  const tries = [start, inner(start)].map((w) => ({ w, f: at(w) }))
  const pool = new Set(tries.flatMap((x) => match(x.f, 12).map((m) => m.id)))
  let best = tries[0], score = -1
  const test = (x: (typeof tries)[number]) => {
    const v = matchPool(x.f, pool, 1)[0].score
    if (v > score + 1e-3) { score = v; best = x }
  }
  tries.forEach(test)
  for (const step of [0.03, 0.015])
    for (let it = 0; it < 3; it++) {
      const before = score, [a, b, c, d] = best.w
      for (const k of [-step, step])
        for (const w of [[a + k, b, c + k, d], [a, b + k, c, d + k], [a - k, b, c + k, d], [a, b - k, c, d + k]] as Win[]) test({ w, f: at(w) })
      if (score === before) break
    }
  return best.f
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
    for (const c of win ? [fitSide(full, cands, win)] : cands) {
      const f = win ? fitArt(full, c, win) : featOf(full, c)
      const mm = match(f, 8)
      if (!best || mm[0].score > best[0].score) { best = mm; bestF = f }
    }
    return { quad: q, landscape: d.landscape, top: best!, feat: Array.from(quantize(bestF!)), weak: isWeak(best![0]) || isTie(best!) }
  }
  const taken = (list: RecogResult[], q: Quad) => {
    const c = mid(q), size = Math.min(side2(q[0], q[1]), side2(q[1], q[2]))
    return list.some((r) => Math.hypot(mid(r.quad).x - c.x, mid(r.quad).y - c.y) < size * 0.5)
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
  const seen = out.filter((r) => !r.weak && r.top[0].score >= 0.7)
  if (!drawn && seen.length) {
    if (!win) return out
    // Carta de borda preta em playmat escuro some no fundo ou sai pela metade: procura pelo formato, do tamanho das já lidas e só no que sobrou.
    const size = seen.map((r) => side2(r.quad[1], r.quad[2]) / sc).sort((a, b) => a - b)[seen.length >> 1]
    const more = finderMode(small, full, sc, size, (r) => seen.some((k) => Math.hypot(mid(k.quad).x / sc - r.cx, mid(k.quad).y / sc - r.cy) < r.w * 0.5)).cards
    return [...seen, ...more, ...out.filter((r) => !seen.includes(r) && !taken(more, r.quad))]
  }
  const e = finderMode(small, full, sc, cardSize[side])
  cardSize[side] = e.size
  if (!drawn && !e.cards.length) return out
  // Do outro método só entra o que ganhou com folga: ali o desenho do playmat também parece carta.
  for (const r of out) if (r.top[0].score >= SURE && lead(r.top) >= 0.15 && !taken(e.cards.filter((x) => !x.weak), r.quad)) e.cards.unshift(r)
  return e.cards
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
  | { type: 'index'; url: string | null; art?: ArtWindow; ratio?: number }
  | { type: 'frame'; bmp: ImageBitmap; id: number; side: Side }
  | { type: 'learned'; entries: { id: string; feat: number[]; s?: boolean }[] }
  | { type: 'extra'; entries: { id: string; feat: number[] }[] }
  | { type: 'extend'; items: { id: string; url: string }[] }
  | { type: 'prefer'; ids: string[]; side: Side; prints?: string[][] }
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
    const feat = quantize(art ? artFeature(img, quad, art) : feature(warpCard(img, quad, undefined, win)))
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

/** Baixa o índice de um jogo. Sem internet, tenta de novo até conseguir. */
async function loadIndex(url: string) {
  for (let wait = 2000; ; wait = Math.min(30_000, wait * 2)) {
    try {
      const get = async (path: string) => {
        const r = await fetch(path)
        if (!r.ok) throw new Error(String(r.status))
        return r
      }
      const j = (await (await get(`${url}.json`)).json()) as { ids: string; groups?: string; cards?: string; v?: string; big?: boolean; win?: Win }
      const list = j.ids.split(',')
      // `v` muda com o conteúdo: a cópia guardada no aparelho nunca mistura uma lista nova com fotos antigas.
      const buf = await (await get(`${url}.bin${j.v ? `?v=${j.v}` : ''}`)).arrayBuffer()
      const data = j.big ? readBigIndex(buf) : new Int8Array(buf)
      if ((data instanceof Int8Array ? data.length / FEAT_LEN : data.count) !== list.length) throw new Error('tamanho')
      return setIndex(list, data, j.groups?.split(',').map(Number), j.cards?.split(',').map(Number), j.win)
    } catch {
      await new Promise((ok) => setTimeout(ok, wait))
    }
  }
}
/** O que chegou antes do índice, na ordem. */
let early: MessageEvent<In>[] = []

self.onmessage = (e: MessageEvent<In>) => {
  const m = e.data
  if (m.type === 'index') {
    art = m.art ?? null
    ratio = m.ratio ?? CARD_RATIO
    const start = () => {
      const list = early
      early = []
      for (const x of list) self.onmessage!(x)
    }
    if (m.url) void loadIndex(m.url).then(start)
    else {
      setIndex([], new Int8Array(0))
      start()
    }
    return
  }
  if (!ready) return void early.push(e)
  if (m.type === 'learned') {
    learned = m.entries.map((x) => ({ id: x.id, feat: Int8Array.from(x.feat), bonus: x.s ? SHARED_BONUS : LEARNED_BONUS }))
    return
  }
  if (m.type === 'extra') {
    for (const x of m.entries) extra.push({ id: x.id, feat: Int8Array.from(x.feat) })
    return
  }
  if (m.type === 'prefer') {
    prefers[m.side] = new Set([...m.ids, ...(m.prints ?? []).flat()].map(baseOf))
    // Carta antiga, fora do índice: aqui ela fica sabendo de quais ela é a mesma.
    for (const l of m.prints ?? []) {
      const card = cardOf(l.find((id) => sameCard.has(id)) ?? l[0])
      for (const id of l) if (!sameCard.has(id)) sameCard.set(id, card)
    }
    exact[m.side] = new Set(m.ids)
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
  inDeck = exact[m.side]
  bgRef = bgRefs[m.side]
  const full = pixels(bmp, bmp.width, bmp.height)
  const sw = Math.min(1280, bmp.width)
  const sh = Math.round((bmp.height * sw) / bmp.width)
  const small = sw === bmp.width ? full : pixels(bmp, sw, sh)
  bmp.close()
  const out = recognizeFrame(small, full, m.side)
  ;(self as unknown as Worker).postMessage({ id, results: out })
}

/** Testes: índice feito só com a ilustração e carta de outro formato. */
export function setArtForTest(w: ArtWindow | null, r = CARD_RATIO) {
  art = w
  ratio = r
}
/** Testes: foto do playmat vazio e correções do jogador. */
export function setBgRefForTest(img: Img | null) {
  bgRef = img
}
export function setLearnedForTest(entries: { id: string; feat: number[] }[]) {
  learned = entries.map((x) => ({ id: x.id, feat: Int8Array.from(x.feat), bonus: LEARNED_BONUS }))
}
/** Testes: dá prioridade a uma lista de cartas (como o deck do oponente). */
export function setPreferForTest(list: string[], others: string[] = []) {
  prefer = new Set([...list, ...others])
  inDeck = new Set(list)
}
