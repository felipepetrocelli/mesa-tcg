/**
 * Visão computacional simples, sem bibliotecas: acha cartas no quadro do vídeo
 * e calcula uma "impressão digital" da carta para comparar com o índice.
 * O mesmo código roda no navegador e no script que gera o índice (Node).
 */

export type Img = { data: Uint8ClampedArray | Uint8Array; width: number; height: number } // RGBA
export type Pt = { x: number; y: number }
export type Quad = [Pt, Pt, Pt, Pt] // canto sup. esq., sup. dir., inf. dir., inf. esq. (carta em pé)

export const FEAT_W = 8
export const FEAT_H = 11
export const FEAT_LEN = FEAT_W * FEAT_H * 3
const NORM_W = 48
const NORM_H = 66

/** Resolve a homografia que leva o retângulo unitário ao quadrilátero. */
function homography(q: Quad) {
  const [p0, p1, p2, p3] = q
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y
  let g = 0, h = 0
  const det = dx1 * dy2 - dx2 * dy1
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    g = (dx3 * dy2 - dx2 * dy3) / det
    h = (dx1 * dy3 - dx3 * dy1) / det
  }
  const a = p1.x - p0.x + g * p1.x, b = p3.x - p0.x + h * p3.x, c = p0.x
  const d = p1.y - p0.y + g * p1.y, e = p3.y - p0.y + h * p3.y, f = p0.y
  return (u: number, v: number): Pt => {
    const w = g * u + h * v + 1
    return { x: (a * u + b * v + c) / w, y: (d * u + e * v + f) / w }
  }
}

/** Amostra o quadrilátero numa grade NORM_W x NORM_H (RGB float), com supersampling. */
export function warpCard(img: Img, q: Quad, inset = 0.035): Float32Array {
  const H = homography(q)
  const out = new Float32Array(NORM_W * NORM_H * 3)
  const S = 3
  const { data, width, height } = img
  for (let y = 0; y < NORM_H; y++) {
    for (let x = 0; x < NORM_W; x++) {
      let r = 0, gg = 0, b = 0, n = 0
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const u = inset + (1 - 2 * inset) * ((x + (sx + 0.5) / S) / NORM_W)
          const v = inset + (1 - 2 * inset) * ((y + (sy + 0.5) / S) / NORM_H)
          const p = H(u, v)
          const ix = Math.min(width - 1, Math.max(0, Math.round(p.x)))
          const iy = Math.min(height - 1, Math.max(0, Math.round(p.y)))
          const k = (iy * width + ix) * 4
          r += data[k]; gg += data[k + 1]; b += data[k + 2]; n++
        }
      }
      const o = (y * NORM_W + x) * 3
      out[o] = r / n; out[o + 1] = gg / n; out[o + 2] = b / n
    }
  }
  return out
}

/** Reduz uma imagem grande pela média de blocos (para as imagens de referência). */
export function boxDown(img: Img, maxW: number): Img {
  const f = Math.max(1, Math.floor(img.width / maxW))
  if (f === 1) return img
  const w = Math.floor(img.width / f), h = Math.floor(img.height / f)
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0
      for (let yy = 0; yy < f; yy++)
        for (let xx = 0; xx < f; xx++) {
          const k = ((y * f + yy) * img.width + (x * f + xx)) * 4
          r += img.data[k]; g += img.data[k + 1]; b += img.data[k + 2]
        }
      const o = (y * w + x) * 4
      const n = f * f
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255
    }
  return { data: out, width: w, height: h }
}

/** Impressão digital: cores médias numa grade 8x11, normalizada (média 0, norma 1) por canal. */
export function feature(norm: Float32Array): Float32Array {
  const fx = NORM_W / FEAT_W, fy = NORM_H / FEAT_H
  const f = new Float32Array(FEAT_LEN)
  for (let y = 0; y < FEAT_H; y++)
    for (let x = 0; x < FEAT_W; x++)
      for (let c = 0; c < 3; c++) {
        let s = 0
        for (let yy = 0; yy < fy; yy++)
          for (let xx = 0; xx < fx; xx++) s += norm[((y * fy + yy) * NORM_W + (x * fx + xx)) * 3 + c]
        f[(y * FEAT_W + x) * 3 + c] = s / (fx * fy)
      }
  return normFeat(f)
}

/** Normaliza brilho/contraste por canal, depois a norma total. */
function normFeat(f: Float32Array): Float32Array {
  for (let c = 0; c < 3; c++) {
    let m = 0
    for (let i = c; i < FEAT_LEN; i += 3) m += f[i]
    m /= FEAT_LEN / 3
    let v = 0
    for (let i = c; i < FEAT_LEN; i += 3) { f[i] -= m; v += f[i] * f[i] }
    const sd = Math.sqrt(v / (FEAT_LEN / 3)) || 1
    for (let i = c; i < FEAT_LEN; i += 3) f[i] /= sd
  }
  let n = 0
  for (let i = 0; i < FEAT_LEN; i++) n += f[i] * f[i]
  n = Math.sqrt(n) || 1
  for (let i = 0; i < FEAT_LEN; i++) f[i] /= n
  return f
}

/** Somas acumuladas (por canal) para tirar a cor média de qualquer retângulo em tempo constante. */
export type Sat = { w: number; h: number; r: Float64Array; g: Float64Array; b: Float64Array }
export function makeSat(img: Img): Sat {
  const w = img.width, h = img.height, W = w + 1
  const r = new Float64Array(W * (h + 1)), g = new Float64Array(W * (h + 1)), b = new Float64Array(W * (h + 1))
  const d = img.data
  for (let y = 0; y < h; y++) {
    let sr = 0, sg = 0, sb = 0
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4
      sr += d[k]; sg += d[k + 1]; sb += d[k + 2]
      const o = (y + 1) * W + x + 1
      r[o] = r[o - W] + sr; g[o] = g[o - W] + sg; b[o] = b[o - W] + sb
    }
  }
  return { w, h, r, g, b }
}

/**
 * Impressão digital rápida de um retângulo alinhado (sem perspectiva), igual à de feature(warpCard(...)):
 * para a busca por janela deslizante. flip = carta de cabeça para baixo; landscape = carta deitada.
 */
export function rectFeature(S: Sat, x0: number, y0: number, w: number, h: number, landscape: boolean, flip: boolean, inset = 0.045): Float32Array {
  const f = new Float32Array(FEAT_LEN)
  const W = S.w + 1
  const sum = (A: Float64Array, ax: number, ay: number, bx: number, by: number) => A[by * W + bx] - A[ay * W + bx] - A[by * W + ax] + A[ay * W + ax]
  const ix = x0 + w * inset, iy = y0 + h * inset, iw = w * (1 - 2 * inset), ih = h * (1 - 2 * inset)
  for (let cy = 0; cy < FEAT_H; cy++)
    for (let cx = 0; cx < FEAT_W; cx++) {
      let gx = flip ? FEAT_W - 1 - cx : cx
      let gy = flip ? FEAT_H - 1 - cy : cy
      let ax: number, ay: number, bx: number, by: number
      if (!landscape) {
        ax = ix + (iw * gx) / FEAT_W; bx = ix + (iw * (gx + 1)) / FEAT_W
        ay = iy + (ih * gy) / FEAT_H; by = iy + (ih * (gy + 1)) / FEAT_H
      } else {
        // Deitada: o eixo x da carta desce pela imagem e o eixo y vai da direita para a esquerda.
        ;[gx, gy] = [gx, gy]
        ay = iy + (ih * gx) / FEAT_W; by = iy + (ih * (gx + 1)) / FEAT_W
        bx = ix + iw - (iw * gy) / FEAT_H; ax = ix + iw - (iw * (gy + 1)) / FEAT_H
      }
      const X0 = Math.max(0, Math.min(S.w, Math.round(ax))), X1 = Math.max(X0 + 1, Math.min(S.w, Math.round(bx)))
      const Y0 = Math.max(0, Math.min(S.h, Math.round(ay))), Y1 = Math.max(Y0 + 1, Math.min(S.h, Math.round(by)))
      const n = (X1 - X0) * (Y1 - Y0)
      const o = (cy * FEAT_W + cx) * 3
      f[o] = sum(S.r, X0, Y0, X1, Y1) / n
      f[o + 1] = sum(S.g, X0, Y0, X1, Y1) / n
      f[o + 2] = sum(S.b, X0, Y0, X1, Y1) / n
    }
  return normFeat(f)
}

/** Quanto o brilho varia dentro do recorte (desvio padrão, 0 a 127). Playmat vazio fica perto de 0 a 5; carta, mesmo com reflexo, passa de 15. */
export function contrast(norm: Float32Array): number {
  const n = norm.length / 3
  let s = 0, s2 = 0
  for (let i = 0; i < norm.length; i += 3) {
    const l = 0.299 * norm[i] + 0.587 * norm[i + 1] + 0.114 * norm[i + 2]
    s += l
    s2 += l * l
  }
  return Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2))
}

/** Quantiza para int8 (índice compacto). */
export function quantize(f: Float32Array): Int8Array {
  const q = new Int8Array(f.length)
  for (let i = 0; i < f.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round(f[i] * 400)))
  return q
}

// ---------- Detecção de cartas no quadro ----------

export type Detection = { quad: Quad; landscape: boolean; area: number }

/**
 * Acha retângulos do tamanho de cartas sobre o playmat.
 * Ideia: estima a cor do fundo, marca o que é diferente, preenche buracos,
 * separa em componentes e encaixa um retângulo mínimo em cada um.
 */
export function detectCards(frame: Img, dbg?: { mask?: Uint8Array; rects?: unknown[] }, ref?: Img | null): Detection[] {
  const W = frame.width, H = frame.height, N = W * H
  const d = frame.data
  // Foto do playmat vazio (playmat ilustrado): carta = o que mudou em relação a ela.
  const useRef = !!ref && ref.width === W && ref.height === H
  // Cor do fundo: mediana por canal numa amostra.
  const sample = (c: number) => {
    const vals: number[] = []
    for (let i = 0; i < N; i += 7) vals.push(d[i * 4 + c])
    vals.sort((a, b) => a - b)
    return vals[vals.length >> 1]
  }
  const bg = [sample(0), sample(1), sample(2)]
  const dist = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const r = d[i * 4] - bg[0], g = d[i * 4 + 1] - bg[1], b = d[i * 4 + 2] - bg[2]
    dist[i] = Math.sqrt(r * r + g * g + b * b)
  }
  const T = otsu(dist)
  // Bordas (Sobel na luminância) ajudam com cartas escuras, cuja arte se confunde com o playmat.
  const lum = new Float32Array(N)
  for (let i = 0; i < N; i++) lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]
  const grad = new Float32Array(N)
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      const gx = lum[i - W + 1] + 2 * lum[i + 1] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - 1] - lum[i + W - 1]
      const gy = lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1]
      grad[i] = Math.sqrt(gx * gx + gy * gy) / 4
    }
  let mask = new Uint8Array(N)
  if (useRef) {
    const rd = ref!.data
    // Compensa a câmera que clareia ou escurece sozinha: compara depois de igualar o brilho médio.
    let a = 0, b = 0
    for (let i = 0; i < N; i += 5) {
      a += d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]
      b += rd[i * 4] + rd[i * 4 + 1] + rd[i * 4 + 2]
    }
    const k = b ? a / b : 1
    const diff = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      const r = d[i * 4] - rd[i * 4] * k, g = d[i * 4 + 1] - rd[i * 4 + 1] * k, bl = d[i * 4 + 2] - rd[i * 4 + 2] * k
      diff[i] = Math.sqrt(r * r + g * g + bl * bl)
    }
    const T2 = Math.max(40, otsu(diff))
    for (let i = 0; i < N; i++) mask[i] = diff[i] > T2 ? 1 : 0
  } else for (let i = 0; i < N; i++) mask[i] = dist[i] > Math.max(35, T) || grad[i] > 28 ? 1 : 0
  const r = Math.max(2, Math.round(W / 320))
  mask = erode(mask, W, H, 1) // tira ruído fino do playmat
  mask = dilate(mask, W, H, r + 1)
  fillHoles(mask, W, H)
  mask = erode(mask, W, H, r + 2) // volta ao tamanho e separa cartas que quase se tocam
  if (dbg) dbg.mask = mask

  const labels = new Int32Array(N).fill(-1)
  const comps: { pts: number[] }[] = []
  const stack: number[] = []
  for (let i = 0; i < N; i++) {
    if (!mask[i] || labels[i] >= 0) continue
    const id = comps.length
    const pts: number[] = []
    labels[i] = id
    stack.push(i)
    while (stack.length) {
      const p = stack.pop()!
      pts.push(p)
      const x = p % W, y = (p / W) | 0
      if (x > 0 && mask[p - 1] && labels[p - 1] < 0) { labels[p - 1] = id; stack.push(p - 1) }
      if (x < W - 1 && mask[p + 1] && labels[p + 1] < 0) { labels[p + 1] = id; stack.push(p + 1) }
      if (y > 0 && mask[p - W] && labels[p - W] < 0) { labels[p - W] = id; stack.push(p - W) }
      if (y < H - 1 && mask[p + W] && labels[p + W] < 0) { labels[p + W] = id; stack.push(p + W) }
    }
    comps.push({ pts })
  }

  const minArea = N / 600
  const rects: { r: Rect; area: number; fill: number; pts: number[] }[] = []
  for (const c of comps) {
    if (c.pts.length < minArea) continue
    const r = minAreaRect(c.pts, W)
    const fill = c.pts.length / (r.w * r.h)
    dbg?.rects?.push({ cx: r.cx | 0, cy: r.cy | 0, w: r.w | 0, h: r.h | 0, fill: +fill.toFixed(2), n: c.pts.length })
    if (fill < 0.62) continue
    rects.push({ r, area: r.w * r.h, fill, pts: c.pts })
  }
  // Tamanho típico de uma carta: mediana das que têm proporção de carta.
  const singles = rects.filter((x) => { const a = aspect(x.r); return a > 1.25 && a < 1.6 })
  const med = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1]
  const s0 = singles.length ? med(singles.map((x) => Math.min(x.r.w, x.r.h))) : 0
  const l0 = singles.length ? med(singles.map((x) => Math.max(x.r.w, x.r.h))) : 0

  const out: Detection[] = []
  for (const { r, pts } of rects) {
    const a = Math.max(r.w, r.h), b = Math.min(r.w, r.h)
    let k = 1
    if (s0) {
      if (b < 0.6 * s0 || a < 0.6 * l0) continue // pequeno demais
      if (Math.abs(b - l0) < Math.abs(b - s0)) k = Math.round(a / s0) // lado a lado
      else k = Math.round(a / l0) // uma acima da outra
      if (k < 1 || k > 5) continue
      if (k === 1 && (aspect(r) < 1.2 || aspect(r) > 1.65)) continue
    } else if (aspect(r) < 1.25 || aspect(r) > 1.6) continue
    for (const sub of k > 1 ? splitPoints(pts, r, k, W) : [r]) {
      // Uma faixa comprida (sombra, reflexo) também se divide em pedaços: só vale o que ficou com formato de carta.
      if (k > 1 && (aspect(sub) < 1.1 || aspect(sub) > 1.75)) continue
      const q = rectToQuad(sub)
      out.push({ ...q, area: sub.w * sub.h })
    }
  }
  return out
}

type Rect = { cx: number; cy: number; w: number; h: number; ang: number } // w ao longo de ang

const aspect = (r: Rect) => Math.max(r.w, r.h) / Math.min(r.w, r.h)

function otsu(v: Float32Array): number {
  const hist = new Float64Array(256)
  for (let i = 0; i < v.length; i++) hist[Math.min(255, v[i] | 0)]++
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sB = 0, wB = 0, best = 0, th = 0
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = v.length - wB
    if (!wF) break
    sB += t * hist[t]
    const mB = sB / wB, mF = (sum - sB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) { best = between; th = t }
  }
  return th
}

function dilate(m: Uint8Array, W: number, H: number, r: number) {
  const o = new Uint8Array(m.length)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 0
      for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r) && !v; yy++)
        for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) if (m[yy * W + xx]) { v = 1; break }
      o[y * W + x] = v
    }
  return o
}

function erode(m: Uint8Array, W: number, H: number, r: number) {
  const o = new Uint8Array(m.length)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let v = 1
      for (let yy = y - r; yy <= y + r && v; yy++)
        for (let xx = x - r; xx <= x + r; xx++) {
          if (yy < 0 || yy >= H || xx < 0 || xx >= W || !m[yy * W + xx]) { v = 0; break }
        }
      o[y * W + x] = v
    }
  return o
}

/** Tudo que o fundo (a partir da borda) não alcança vira parte da carta. */
function fillHoles(m: Uint8Array, W: number, H: number) {
  const seen = new Uint8Array(m.length)
  const st: number[] = []
  const push = (p: number) => { if (!m[p] && !seen[p]) { seen[p] = 1; st.push(p) } }
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x) }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1) }
  while (st.length) {
    const p = st.pop()!
    const x = p % W, y = (p / W) | 0
    if (x > 0) push(p - 1)
    if (x < W - 1) push(p + 1)
    if (y > 0) push(p - W)
    if (y < H - 1) push(p + W)
  }
  for (let i = 0; i < m.length; i++) if (!m[i] && !seen[i]) m[i] = 1
}

/** Retângulo de área mínima (casco convexo + rotação). */
function minAreaRect(pts: number[], W: number): Rect {
  // Casco convexo (monotone chain) só com pontos extremos de cada linha.
  const rows = new Map<number, [number, number]>()
  for (const p of pts) {
    const x = p % W, y = (p / W) | 0
    const r = rows.get(y)
    if (!r) rows.set(y, [x, x])
    else { if (x < r[0]) r[0] = x; if (x > r[1]) r[1] = x }
  }
  const P: Pt[] = []
  for (const [y, [a, b]] of rows) { P.push({ x: a, y }); P.push({ x: b + 1, y }); P.push({ x: a, y: y + 1 }); P.push({ x: b + 1, y: y + 1 }) }
  P.sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Pt[] = [], upper: Pt[] = []
  for (const p of P) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p) }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p) }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1))
  let best: Rect = { cx: 0, cy: 0, w: 0, h: 0, ang: 0 }
  let bestA = Infinity
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length]
    const ang = Math.atan2(b.y - a.y, b.x - a.x)
    const c = Math.cos(ang), s = Math.sin(ang)
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
    for (const p of hull) {
      const u = p.x * c + p.y * s, v = -p.x * s + p.y * c
      if (u < minU) minU = u; if (u > maxU) maxU = u
      if (v < minV) minV = v; if (v > maxV) maxV = v
    }
    const area = (maxU - minU) * (maxV - minV)
    if (area < bestA) {
      bestA = area
      const mu = (minU + maxU) / 2, mv = (minV + maxV) / 2
      best = { cx: mu * c - mv * s, cy: mu * s + mv * c, w: maxU - minU, h: maxV - minV, ang }
    }
  }
  return best
}

/** Divide os pixels do componente em k faixas ao longo do lado maior e refaz o retângulo de cada uma. */
function splitPoints(pts: number[], r: Rect, k: number, W: number): Rect[] {
  const alongW = r.w >= r.h
  const ux = alongW ? Math.cos(r.ang) : -Math.sin(r.ang)
  const uy = alongW ? Math.sin(r.ang) : Math.cos(r.ang)
  const len = alongW ? r.w : r.h
  const bins: number[][] = Array.from({ length: k }, () => [])
  for (const p of pts) {
    const x = p % W, y = (p / W) | 0
    const t = (x - r.cx) * ux + (y - r.cy) * uy + len / 2
    bins[Math.min(k - 1, Math.max(0, Math.floor((t / len) * k)))].push(p)
  }
  return bins.filter((b) => b.length > 10).map((b) => minAreaRect(b, W))
}

export function splitRect(r: Rect, k: number): Rect[] {
  if (k <= 1) return [r]
  const alongW = r.w >= r.h
  const len = (alongW ? r.w : r.h) / k
  const ux = alongW ? Math.cos(r.ang) : -Math.sin(r.ang)
  const uy = alongW ? Math.sin(r.ang) : Math.cos(r.ang)
  const out: Rect[] = []
  for (let i = 0; i < k; i++) {
    const t = (i + 0.5) * len - (alongW ? r.w : r.h) / 2
    out.push({ ...r, cx: r.cx + ux * t, cy: r.cy + uy * t, w: alongW ? len : r.w, h: alongW ? r.h : len })
  }
  return out
}

/** Converte o retângulo em quadrilátero com o lado maior na vertical (carta em pé). */
function rectToQuad(r: Rect): { quad: Quad; landscape: boolean } {
  const c = Math.cos(r.ang), s = Math.sin(r.ang)
  // eixos: u (ao longo de ang, tamanho w) e v (perpendicular, tamanho h)
  let ax = { x: c, y: s }, ay = { x: -s, y: c }, hw = r.w / 2, hh = r.h / 2
  if (r.w > r.h) {
    // gira 90° para o lado maior virar "altura"
    ;[ax, ay] = [{ x: -ay.x, y: -ay.y }, ax]
    ;[hw, hh] = [hh, hw]
  }
  // Deitada = o lado maior da carta está mais na horizontal da tela.
  const landscape = Math.abs(ay.x) > Math.abs(ay.y)
  // Em pé: "para baixo" da carta ~ +y da tela. Deitada: ~ +x.
  if ((landscape ? ay.x : ay.y) < 0) { ax = { x: -ax.x, y: -ax.y }; ay = { x: -ay.x, y: -ay.y } }
  const P = (a: number, b: number): Pt => ({ x: r.cx + ax.x * a * hw + ay.x * b * hh, y: r.cy + ax.y * a * hw + ay.y * b * hh })
  return { quad: [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], landscape }
}

/** Gira o quadrilátero 180° (carta de cabeça para baixo). */
export const flipQuad = (q: Quad): Quad => [q[2], q[3], q[0], q[1]]
/** Gira 90° (carta descansada vista do outro lado). */
export const rotQuad = (q: Quad): Quad => [q[3], q[0], q[1], q[2]]
