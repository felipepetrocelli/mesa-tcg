/**
 * Detector de cartas por contorno, para playmats com desenho (onde a diferença de cor do fundo não funciona).
 * Procura retângulos com proporção de carta cujo perímetro inteiro tem borda forte,
 * usando somas prefixadas (rápido), em várias escalas, em pé e deitado.
 */
import type { Img, Quad } from './vision'

export type EdgeRect = { x: number; y: number; w: number; h: number; s: number; landscape: boolean }

const RATIO = 1.396

/** Reduz para no máximo maxW de largura (média de blocos) e devolve luminância. */
function lumDown(img: Img, maxW: number) {
  const f = Math.max(1, Math.ceil(img.width / maxW))
  const W = Math.floor(img.width / f), H = Math.floor(img.height / f)
  const L = new Float32Array(W * H)
  const d = img.data
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0
      for (let yy = 0; yy < f; yy++)
        for (let xx = 0; xx < f; xx++) {
          const k = ((y * f + yy) * img.width + x * f + xx) * 4
          s += 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]
        }
      L[y * W + x] = s / (f * f)
    }
  return { L, W, H, f }
}

export function edgeRects(img: Img, opts: { minH?: number; maxH?: number; max?: number; maxW?: number } = {}): EdgeRect[] {
  const { L, W, H, f } = lumDown(img, opts.maxW ?? 480)
  const gx = new Float32Array(W * H), gy = new Float32Array(W * H)
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      gx[i] = Math.abs(L[i - W + 1] + 2 * L[i + 1] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - 1] - L[i + W - 1]) / 4
      gy[i] = Math.abs(L[i + W - 1] + 2 * L[i + W] + L[i + W + 1] - L[i - W - 1] - 2 * L[i - W] - L[i - W + 1]) / 4
    }
  // tolerância de 1px perpendicular à borda
  const rowP = new Float32Array((W + 1) * H), colP = new Float32Array(W * (H + 1))
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const v = Math.max(gy[i], y > 0 ? gy[i - W] : 0, y < H - 1 ? gy[i + W] : 0)
      rowP[y * (W + 1) + x + 1] = rowP[y * (W + 1) + x] + v
    }
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; y++) {
      const i = y * W + x
      const v = Math.max(gx[i], x > 0 ? gx[i - 1] : 0, x < W - 1 ? gx[i + 1] : 0)
      colP[x * (H + 1) + y + 1] = colP[x * (H + 1) + y] + v
    }
  const hseg = (y: number, x0: number, x1: number) => (rowP[y * (W + 1) + x1] - rowP[y * (W + 1) + x0]) / (x1 - x0)
  const vseg = (x: number, y0: number, y1: number) => (colP[x * (H + 1) + y1] - colP[x * (H + 1) + y0]) / (y1 - y0)
  const minH = (opts.minH ?? 0.18) * Math.min(W, H)
  const maxH = (opts.maxH ?? 0.9) * H
  // limiar adaptativo: a borda da carta precisa se destacar da textura média do quadro
  let gm = 0
  for (let i = 0; i < W * H; i++) gm += gx[i] + gy[i]
  gm /= 2 * W * H
  const TH = Math.max(9, gm * 2.2)
  const cands: EdgeRect[] = []
  let score = new Float32Array(W * H)
  for (const landscape of [false, true])
    for (let ch = minH; ch <= maxH; ch *= 1.06) {
      const long = Math.round(ch), short = Math.round(ch / RATIO)
      const w = landscape ? long : short, h = landscape ? short : long
      if (w >= W - 2 || h >= H - 2) continue
      // a carta pode estar um pouco para fora do quadro (até 15%): aí vale com 3 lados
      const ox = Math.floor(w * 0.15), oy = Math.floor(h * 0.15)
      const SW = W + 2 * ox, SH = H + 2 * oy
      if (score.length < SW * SH) score = new Float32Array(SW * SH)
      else score.fill(0, 0, SW * SH)
      for (let y = 1 - oy; y + h < H - 1 + oy; y++)
        for (let x = 1 - ox; x + w < W - 1 + ox; x++) {
          const x0 = Math.max(1, x), x1 = Math.min(W - 1, x + w), y0 = Math.max(1, y), y1 = Math.min(H - 1, y + h)
          if (x1 - x0 < w * 0.7 || y1 - y0 < h * 0.7) continue
          let n = 0, mn = 1e9, sum = 0
          const side = (inside: boolean, v: () => number) => {
            if (!inside) return true
            const val = v()
            if (val < TH) return false
            n++
            sum += val
            if (val < mn) mn = val
            return true
          }
          if (!side(y >= 1, () => hseg(y, x0, x1))) continue
          if (!side(y + h <= H - 2, () => hseg(y + h, x0, x1))) continue
          if (!side(x >= 1, () => vseg(x, y0, y1))) continue
          if (!side(x + w <= W - 2, () => vseg(x + w, y0, y1))) continue
          if (n < 3) continue
          score[(y + oy) * SW + x + ox] = (mn * 0.6 + (sum / n) * 0.4) * (n === 4 ? 1 : 0.9)
        }
      // só máximos locais (vizinhança 7x7) nesta escala
      for (let yy0 = 0; yy0 < SH; yy0++)
        for (let xx0 = 0; xx0 < SW; xx0++) {
          const v = score[yy0 * SW + xx0]
          if (!v) continue
          let isMax = true
          for (let dy = -3; dy <= 3 && isMax; dy++)
            for (let dx = -3; dx <= 3; dx++) {
              const yy = yy0 + dy, xx = xx0 + dx
              if (yy < 0 || xx < 0 || yy >= SH || xx >= SW) continue
              if (score[yy * SW + xx] > v) { isMax = false; break }
            }
          if (isMax) cands.push({ x: xx0 - ox, y: yy0 - oy, w, h, s: v, landscape })
        }
    }
  cands.sort((a, b) => b.s - a.s)
  const kept: EdgeRect[] = []
  const max = opts.max ?? 40
  for (const c of cands) {
    if (kept.length >= max) break
    if (kept.some((k) => iou(k, c) > 0.45)) continue
    kept.push(c)
  }
  return kept.map((k) => ({ ...k, x: k.x * f, y: k.y * f, w: k.w * f, h: k.h * f }))
}

export function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  return (ox * oy) / Math.min(a.w * a.h, b.w * b.h)
}

/** Retângulo → quadrilátero com a carta "em pé" (canto superior esquerdo primeiro). */
export function rectQuad(r: { x: number; y: number; w: number; h: number; landscape: boolean }): Quad {
  const a = { x: r.x, y: r.y }, b = { x: r.x + r.w, y: r.y }, c = { x: r.x + r.w, y: r.y + r.h }, d = { x: r.x, y: r.y + r.h }
  return r.landscape ? [b, c, d, a] : [a, b, c, d]
}

export function iou(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  const i = ox * oy
  return i / (a.w * a.h + b.w * b.h - i)
}

/** Roda em duas resoluções (bordas finas e grossas) e junta, sem repetir. */
export function edgeRectsMulti(img: Img, max = 24): EdgeRect[] {
  const all = [...edgeRects(img, { maxW: 480, max }), ...edgeRects(img, { maxW: 640, max })].sort((a, b) => b.s - a.s)
  const kept: EdgeRect[] = []
  for (const c of all) if (!kept.some((k) => iou(k, c) > 0.6)) kept.push(c)
  return kept.slice(0, max + 8)
}
