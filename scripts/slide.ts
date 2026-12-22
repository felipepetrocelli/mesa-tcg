// Protótipo: busca por janela deslizante (sem detectar bordas). Uso: node scripts/slide.ts img
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { FEAT_W, FEAT_H, FEAT_LEN } from '../src/features/camera/vision.ts'
const idx = JSON.parse(readFileSync('/tmp/cardIndex.json', 'utf8'))
const ids: string[] = idx.ids.split(',')
const feats = new Int8Array(Buffer.from(idx.feats, 'base64'))
const names = JSON.parse(readFileSync('/tmp/pr/byid.json', 'utf8'))
const file = process.argv[2]
const rot = process.argv[3] === 'rot'
let img = sharp(file); if (rot) img = img.rotate(180)
const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true })
const W = info.width, H = info.height
// integral por canal
const I = [0, 1, 2].map(() => new Float64Array((W + 1) * (H + 1)))
for (let c = 0; c < 3; c++) { const S = I[c]; for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += data[(y * W + x) * 3 + c]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row } } }
const box = (c: number, x0: number, y0: number, x1: number, y1: number) => { const S = I[c], w = W + 1; return (S[y1 * w + x1] - S[y0 * w + x1] - S[y1 * w + x0] + S[y0 * w + x0]) / Math.max(1, (x1 - x0) * (y1 - y0)) }
function feat(x: number, y: number, w: number, h: number, flip: boolean) {
  const inset = 0.05, ix = x + w * inset, iy = y + h * inset, iw = w * (1 - 2 * inset), ih = h * (1 - 2 * inset)
  const f = new Float32Array(FEAT_LEN)
  for (let cy = 0; cy < FEAT_H; cy++) for (let cx = 0; cx < FEAT_W; cx++) {
    const x0 = Math.round(ix + (cx * iw) / FEAT_W), x1 = Math.round(ix + ((cx + 1) * iw) / FEAT_W)
    const y0 = Math.round(iy + (cy * ih) / FEAT_H), y1 = Math.round(iy + ((cy + 1) * ih) / FEAT_H)
    const tx = flip ? FEAT_W - 1 - cx : cx, ty = flip ? FEAT_H - 1 - cy : cy
    for (let c = 0; c < 3; c++) f[(ty * FEAT_W + tx) * 3 + c] = box(c, x0, y0, x1, y1)
  }
  for (let c = 0; c < 3; c++) { let m = 0; for (let i = c; i < FEAT_LEN; i += 3) m += f[i]; m /= FEAT_LEN / 3; let v = 0; for (let i = c; i < FEAT_LEN; i += 3) { f[i] -= m; v += f[i] * f[i] } const sd = Math.sqrt(v / (FEAT_LEN / 3)) || 1; for (let i = c; i < FEAT_LEN; i += 3) f[i] /= sd }
  let n = 0; for (let i = 0; i < FEAT_LEN; i++) n += f[i] * f[i]; n = Math.sqrt(n) || 1; for (let i = 0; i < FEAT_LEN; i++) f[i] /= n
  return f
}
const N = ids.length
const t0 = performance.now()
const hits: { s: number; id: string; x: number; y: number; w: number; h: number; flip: boolean }[] = []
let windows = 0
for (let ch = H * 0.25; ch <= H * 0.75; ch *= 1.12) {
  const cw = ch / 1.396, st = Math.max(2, cw / 7)
  for (let y = 0; y + ch <= H; y += st) for (let x = 0; x + cw <= W; x += st) for (const flip of [false, true]) {
    windows++
    const f = feat(x, y, cw, ch, flip)
    let bs = -1, bi = 0
    for (let i = 0; i < N; i++) { let s = 0; const o = i * FEAT_LEN; for (let j = 0; j < FEAT_LEN; j++) s += f[j] * feats[o + j]; if (s > bs) { bs = s; bi = i } }
    hits.push({ s: bs / 400, id: ids[bi], x, y, w: cw, h: ch, flip })
  }
}
console.log('windows', windows, 'ms', (performance.now() - t0).toFixed(0))
hits.sort((a, b) => b.s - a.s)
const kept: typeof hits = []
for (const h of hits) { if (kept.length >= 12) break; if (kept.some((k) => Math.abs(k.x + k.w / 2 - h.x - h.w / 2) < k.w * 0.6 && Math.abs(k.y + k.h / 2 - h.y - h.h / 2) < k.h * 0.6)) continue; kept.push(h) }
for (const k of kept) console.log(k.s.toFixed(3), k.id, names[k.id]?.name, `@${k.x | 0},${k.y | 0} ${k.w | 0}x${k.h | 0}`, k.flip ? 'flip' : '')
