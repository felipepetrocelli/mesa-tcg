/**
 * Acha cartas em playmat com desenho, mesmo tortas: gira o quadro em vários ângulos e procura retângulos
 * do tamanho de carta cujos quatro lados são uma linha contínua na direção certa.
 * O desenho do playmat tem muita borda, mas quase nunca quatro lados inteiros no formato de uma carta.
 */
import type { Img, Pt, Quad } from './vision'

/** Retângulo de carta: centro, lados (w = lado curto) e ângulo em radianos do lado curto. */
export type CardRect = { cx: number; cy: number; w: number; h: number; ang: number; s: number }

export const CARD_RATIO = 1.396
const WORK_W = 640
const STEP_DEG = 4
const MAX_DEG = 24

export function cardQuad(r: CardRect): Quad {
  const c = Math.cos(r.ang), s = Math.sin(r.ang)
  const p = (u: number, v: number): Pt => ({ x: r.cx + u * c - v * s, y: r.cy + u * s + v * c })
  const a = r.w / 2, b = r.h / 2
  return [p(-a, -b), p(a, -b), p(a, b), p(-a, b)]
}

/** Quanto dois retângulos ocupam o mesmo lugar (0 a 1), pela distância dos centros e tamanho. */
export function sameSpot(a: CardRect, b: CardRect) {
  return Math.hypot(a.cx - b.cx, a.cy - b.cy) / Math.min(a.w, b.w)
}

function luminance(img: Img, W: number, H: number) {
  const f = img.width / W
  const out = new Float32Array(W * H)
  const d = img.data
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor(x * f), x1 = Math.max(x0 + 1, Math.min(img.width, Math.floor((x + 1) * f)))
      const y0 = Math.floor(y * f), y1 = Math.max(y0 + 1, Math.min(img.height, Math.floor((y + 1) * f)))
      let s = 0
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const k = (yy * img.width + xx) * 4
          s += 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]
        }
      out[y * W + x] = s / ((x1 - x0) * (y1 - y0))
    }
  return out
}

/** Procura os retângulos de carta. `size`: altura esperada da carta (px do quadro), quando já se sabe. */
export function findCardRects(img: Img, max = 200, size = 0): CardRect[] {
  const W = Math.min(WORK_W, img.width)
  const f = img.width / W
  const H = Math.floor(img.height / f)
  const L = luminance(img, W, H)
  const cands: CardRect[] = []
  const lo = size ? (size / f) * 0.85 : 0.15 * Math.min(W, H), hi = size ? (size / f) * 1.18 : 0.55 * Math.min(W, H)
  for (let deg = -MAX_DEG; deg <= MAX_DEG; deg += STEP_DEG) searchAngle(L, W, H, (deg * Math.PI) / 180, lo, hi, cands)
  cands.sort((a, b) => b.s - a.s)
  const kept: CardRect[] = []
  for (const c of cands) {
    if (kept.length >= max) break
    if (kept.some((k) => sameSpot(k, c) < 0.12 && Math.abs(k.h / c.h - 1) < 0.1 && Math.abs(k.ang - c.ang) < 0.1)) continue
    kept.push(c)
  }
  return kept.map((k) => ({ ...k, cx: k.cx * f, cy: k.cy * f, w: k.w * f, h: k.h * f }))
}

const EDGE = 7 // degrau mínimo de brilho para contar como borda
const FULL = 16 // a partir daqui a borda conta inteira
const MIN_SCORE = 0.72 // retângulo com menos borda que isto não é carta (as das fotos reais passam de 0,87)
const MIN_SIDE = (MIN_SCORE - 0.375) / 0.625 // com um lado pior que isto, a nota não chega ao mínimo nem com os outros três perfeitos

function searchAngle(L: Float32Array, W: number, H: number, ang: number, lo: number, hi: number, out: CardRect[]) {
  const c = Math.cos(ang), s = Math.sin(ang)
  // Quadro girado de -ang: uma carta torta em `ang` fica reta aqui.
  const RW = Math.ceil(W * Math.abs(c) + H * Math.abs(s)), RH = Math.ceil(W * Math.abs(s) + H * Math.abs(c))
  const R = new Float32Array(RW * RH).fill(-1)
  for (let y = 0; y < RH; y++)
    for (let x = 0; x < RW; x++) {
      const u = x - RW / 2, v = y - RH / 2
      const sx = u * c - v * s + W / 2 - 0.5, sy = u * s + v * c + H / 2 - 0.5
      if (sx < 0 || sy < 0 || sx >= W - 1 || sy >= H - 1) continue
      const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, i = iy * W + ix
      R[y * RW + x] = (L[i] * (1 - fx) + L[i + 1] * fx) * (1 - fy) + (L[i + W] * (1 - fx) + L[i + W + 1] * fx) * fy
    }
  const V = new Float32Array(RW * RH), Hh = new Float32Array(RW * RH) // bordas em pé e deitadas
  for (let y = 1; y < RH - 1; y++)
    for (let x = 1; x < RW - 1; x++) {
      const i = y * RW + x
      const a = R[i - RW - 1], b = R[i - RW], d = R[i - RW + 1], e = R[i - 1], g = R[i + 1], h = R[i + RW - 1], k = R[i + RW], l = R[i + RW + 1]
      if (a < 0 || d < 0 || h < 0 || l < 0) continue
      const gx = Math.abs(d + 2 * g + l - a - 2 * e - h) / 4, gy = Math.abs(h + 2 * k + l - a - 2 * b - d) / 4
      if (gx > EDGE && gx > gy) V[i] = Math.min(1, gx / FULL)
      if (gy > EDGE && gy > gx) Hh[i] = Math.min(1, gy / FULL)
    }
  // Somas ao longo das linhas, com 1px de folga para o lado.
  const row = new Float32Array((RW + 1) * RH), col = new Float32Array(RW * (RH + 1))
  for (let y = 1; y < RH - 1; y++)
    for (let x = 0; x < RW; x++) {
      const i = y * RW + x
      row[y * (RW + 1) + x + 1] = row[y * (RW + 1) + x] + Math.max(Hh[i], Hh[i - RW], Hh[i + RW])
    }
  for (let y = 0; y < RH; y++)
    for (let x = 1; x < RW - 1; x++) {
      const i = y * RW + x
      col[(y + 1) * RW + x] = col[y * RW + x] + Math.max(V[i], V[i - 1], V[i + 1])
    }
  const score = new Float32Array(RW * RH)
  for (const land of [false, true])
    for (let ch = lo; ch <= hi; ch *= 1.07) {
      const w = Math.round(land ? ch : ch / CARD_RATIO), h = Math.round(land ? ch / CARD_RATIO : ch)
      const mx = Math.round(w * 0.08), my = Math.round(h * 0.08) // cantos arredondados ficam de fora
      const lw = w - 2 * mx, lh = h - 2 * my
      if (w >= RW - 2 || h >= RH - 2) continue
      const hits: number[] = []
      for (let y = 1; y + h < RH - 1; y++) {
        const top = y * (RW + 1), bot = (y + h) * (RW + 1), a0 = (y + my) * RW, a1 = (y + h - my) * RW
        for (let x = 1; x + w < RW - 1; x++) {
          const t = (row[top + x + w - mx] - row[top + x + mx]) / lw
          if (t < MIN_SIDE) continue
          const b = (row[bot + x + w - mx] - row[bot + x + mx]) / lw
          if (b < MIN_SIDE) continue
          const l = (col[a1 + x] - col[a0 + x]) / lh
          if (l < MIN_SIDE) continue
          const r = (col[a1 + x + w] - col[a0 + x + w]) / lh
          if (r < MIN_SIDE) continue
          const v = 0.5 * Math.min(t, b, l, r) + 0.125 * (t + b + l + r)
          if (v < MIN_SCORE) continue
          score[y * RW + x] = v
          hits.push(y * RW + x)
        }
      }
      for (const i of hits) {
        const x = i % RW, y = (i / RW) | 0, v = score[i]
        if (x < 3 || y < 3 || x >= RW - 3 || y >= RH - 3) continue
        let top = true
        for (let dy = -2; dy <= 2 && top; dy++) for (let dx = -2; dx <= 2; dx++) if (score[(y + dy) * RW + x + dx] > v) { top = false; break }
        if (!top) continue
        const u = x + w / 2 - RW / 2, vv = y + h / 2 - RH / 2
        const r = { cx: u * c - vv * s + W / 2, cy: u * s + vv * c + H / 2, s: v }
        // Deitada: o lado curto fica a 90 graus.
        out.push(land ? { ...r, w: h, h: w, ang: ang + Math.PI / 2 } : { ...r, w, h, ang })
      }
      for (const i of hits) score[i] = 0
    }
}
