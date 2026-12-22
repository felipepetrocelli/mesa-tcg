// Testa o detector por contorno + reconhecimento. Uso: node scripts/edge-test.ts img [rot]
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { warpCard, feature, flipQuad, FEAT_LEN, type Quad } from '../src/features/camera/vision.ts'
import { edgeRectsMulti as edgeRects, rectQuad } from '../src/features/camera/edgeDetect.ts'
const idx = JSON.parse(readFileSync('/tmp/cardIndex.json', 'utf8'))
const ids: string[] = idx.ids.split(',')
const feats = new Int8Array(Buffer.from(idx.feats, 'base64'))
const names = JSON.parse(readFileSync('/tmp/pr/byid.json', 'utf8'))
let s = sharp(process.argv[2]); if (process.argv[3] === 'rot') s = s.rotate(180)
const { data, info } = await s.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const img = { data: new Uint8ClampedArray(data), width: info.width, height: info.height }
const t0 = performance.now()
const rects = edgeRects(img)
const t1 = performance.now()
const top = (f: Float32Array, pool?: number[]) => { const r: [number, number][] = []; for (const i of pool ?? ids.map((_, i) => i)) { let s = 0; const o = i * FEAT_LEN; for (let j = 0; j < FEAT_LEN; j++) s += f[j] * feats[o + j]; r.push([s / 400, i]) } return r.sort((a, b) => b[0] - a[0]) }
const res: { r: typeof rects[0]; s: number; i: number }[] = []
for (const r of rects) {
  const q = rectQuad(r)
  let best: [number, number] = [-1, 0]
  for (const qq of [q, flipQuad(q)]) { const m = top(feature(warpCard(img, qq, 0.05)))[0]; if (m[0] > best[0]) best = m }
  res.push({ r, s: best[0], i: best[1] })
}
const t2 = performance.now()
console.log(`edge ${(t1 - t0) | 0}ms match ${(t2 - t1) | 0}ms rects ${rects.length}`)
// refinamento: pequenos deslocamentos/escala contra as melhores candidatas
const t3 = performance.now()
for (const x of res.filter((r) => r.r.s > 0).slice(0, 20)) {
  const r0 = x.r
  const pool = new Set<number>()
  for (const qq of [rectQuad(r0), flipQuad(rectQuad(r0))]) top(feature(warpCard(img, qq, 0.05))).slice(0, 15).forEach(([, i]) => pool.add(i))
  const P = [...pool]
  let best = { s: x.s, i: x.i, r: r0 }
  for (const sc of [0.93, 1, 1.07]) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const w = r0.w * sc, h = r0.h * sc
    const r = { ...r0, w, h, x: r0.x + (r0.w - w) / 2 + dx * r0.w * 0.05, y: r0.y + (r0.h - h) / 2 + dy * r0.h * 0.05 }
    for (const qq of [rectQuad(r), flipQuad(rectQuad(r))]) { const m = top(feature(warpCard(img, qq, 0.04)), P)[0]; if (m[0] > best.s) best = { s: m[0], i: m[1], r } }
  }
  x.s = best.s; x.i = best.i; x.r = best.r
}
console.log('refine ms', (performance.now() - t3) | 0)
res.sort((a, b) => b.s - a.s)
for (const x of res.slice(0, 15)) console.log(x.s.toFixed(3), `edge ${x.r.s.toFixed(0)}`, `@${x.r.x | 0},${x.r.y | 0} ${x.r.w | 0}x${x.r.h | 0}`, ids[x.i], names[ids[x.i]]?.name)
