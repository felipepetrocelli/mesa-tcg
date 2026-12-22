// Protótipo: acha retângulos de carta pelas bordas (perímetro com borda forte). Uso: node scripts/rects.ts img
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { warpCard, feature, FEAT_LEN, type Quad } from '../src/features/camera/vision.ts'
const idx = JSON.parse(readFileSync('/tmp/cardIndex.json', 'utf8'))
const ids: string[] = idx.ids.split(',')
const feats = new Int8Array(Buffer.from(idx.feats, 'base64'))
const names = JSON.parse(readFileSync('/tmp/pr/byid.json', 'utf8'))
const file = process.argv[2]
const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const W = info.width, H = info.height
const t0 = performance.now()
const lum = new Float32Array(W * H)
for (let i = 0; i < W * H; i++) lum[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]
const gx = new Float32Array(W * H), gy = new Float32Array(W * H)
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  const i = y * W + x
  gx[i] = Math.abs(lum[i - W + 1] + 2 * lum[i + 1] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - 1] - lum[i + W - 1]) / 4
  gy[i] = Math.abs(lum[i + W - 1] + 2 * lum[i + W] + lum[i + W + 1] - lum[i - W - 1] - 2 * lum[i - W] - lum[i - W + 1]) / 4
}
// tolerância de 1px: máximo vertical para gy, horizontal para gx
const gy2 = new Float32Array(W * H), gx2 = new Float32Array(W * H)
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; gy2[i] = Math.max(gy[i - W], gy[i], gy[i + W]); gx2[i] = Math.max(gx[i - 1], gx[i], gx[i + 1]) }
// prefixos: linhas (para segmentos horizontais) e colunas (verticais)
const rowP = new Float32Array((W + 1) * H), colP = new Float32Array(W * (H + 1))
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) rowP[y * (W + 1) + x + 1] = rowP[y * (W + 1) + x] + gy2[y * W + x]
for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) colP[x * (H + 1) + y + 1] = colP[x * (H + 1) + y] + gx2[y * W + x]
const hseg = (y: number, x0: number, x1: number) => (rowP[y * (W + 1) + x1] - rowP[y * (W + 1) + x0]) / (x1 - x0)
const vseg = (x: number, y0: number, y1: number) => (colP[x * (H + 1) + y1] - colP[x * (H + 1) + y0]) / (y1 - y0)
type C = { s: number; x: number; y: number; w: number; h: number }
const cands: C[] = []
for (const land of [false, true])
for (let ch = H * 0.2; ch <= H * 0.85; ch *= 1.05) {
  const cw = Math.round(ch / 1.396), chh = Math.round(ch)
  const w = land ? chh : cw, h = land ? cw : chh
  for (let y = 1; y + h < H - 1; y += 1) for (let x = 1; x + w < W - 1; x += 1) {
    // cada lado precisa de borda: usa o mínimo dos 4 lados (evita uma linha só)
    const t = hseg(y, x, x + w), b = hseg(y + h, x, x + w), l = vseg(x, y, y + h), r = vseg(x + w, y, y + h)
    const s = Math.min(t, b, l, r) * 0.6 + ((t + b + l + r) / 4) * 0.4
    if (s > 10) cands.push({ s, x, y, w, h })
  }
}
cands.sort((a, b) => b.s - a.s)
const kept: C[] = []
for (const c of cands) {
  if (kept.length > 25) break
  if (kept.some((k) => { const ox = Math.max(0, Math.min(k.x + k.w, c.x + c.w) - Math.max(k.x, c.x)), oy = Math.max(0, Math.min(k.y + k.h, c.y + c.h) - Math.max(k.y, c.y)); return ox * oy > 0.3 * Math.min(k.w * k.h, c.w * c.h) })) continue
  kept.push(c)
}
console.log('ms', (performance.now() - t0).toFixed(0), 'cands', cands.length)
const img = { data: new Uint8ClampedArray(data), width: W, height: H }
for (const k of kept) {
  const q: Quad = [{ x: k.x, y: k.y }, { x: k.x + k.w, y: k.y }, { x: k.x + k.w, y: k.y + k.h }, { x: k.x, y: k.y + k.h }]
  const qs: Quad[] = k.w > k.h ? [[q[1], q[2], q[3], q[0]], [q[3], q[0], q[1], q[2]]] : [q, [q[2], q[3], q[0], q[1]]]
  let bs = -1, bi = 0
  for (const qq of qs) { const f = feature(warpCard(img, qq, 0.05)); for (let i = 0; i < ids.length; i++) { let s = 0; const o = i * FEAT_LEN; for (let j = 0; j < FEAT_LEN; j++) s += f[j] * feats[o + j]; if (s > bs) { bs = s; bi = i } } }
  console.log(k.s.toFixed(1), `@${k.x},${k.y} ${k.w}x${k.h}`, (bs / 400).toFixed(3), ids[bi], names[ids[bi]]?.name)
}
