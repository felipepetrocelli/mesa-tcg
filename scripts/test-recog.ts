// Testa detecção + reconhecimento numa imagem. Uso: node scripts/test-recog.ts img x0 y0 x1 y1 [inset]
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'
import { detectCards, warpCard, feature, boxDown, flipQuad, rotQuad, FEAT_LEN, type Quad } from '../src/features/camera/vision.ts'

const [file, x0, y0, x1, y1, insetS] = process.argv.slice(2)
const inset = Number(insetS ?? 0.05)
const idx = JSON.parse(readFileSync('/tmp/cardIndex.json', 'utf8'))
const ids: string[] = idx.ids.split(',')
const feats = new Int8Array(Buffer.from(idx.feats, 'base64'))
const names = JSON.parse(readFileSync('/tmp/pr/byid.json', 'utf8'))
const { data, info } = await sharp(file).extract({ left: +x0, top: +y0, width: +x1 - +x0, height: +y1 - +y0 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const full = { data: new Uint8ClampedArray(data), width: info.width, height: info.height }
const small = boxDown(full, 960)
const sc = full.width / small.width
const t0 = performance.now()
const dets = detectCards(small)
const t1 = performance.now()
console.log(`frame ${full.width}x${full.height} small ${small.width}x${small.height} dets ${dets.length} in ${(t1 - t0).toFixed(0)}ms`)
const match = (q: Quad) => {
  const f = feature(warpCard(full, q, inset))
  const scores: [number, number][] = []
  for (let i = 0; i < ids.length; i++) {
    let s = 0
    const o = i * FEAT_LEN
    for (let j = 0; j < FEAT_LEN; j++) s += f[j] * feats[o + j]
    scores.push([s / 400, i])
  }
  scores.sort((a, b) => b[0] - a[0])
  return scores.slice(0, 3)
}
let n = 0
const svg: string[] = []
for (const d of dets) {
  const q = d.quad.map((p) => ({ x: p.x * sc, y: p.y * sc })) as Quad
  const cands = d.landscape ? [q, flipQuad(q), rotQuad(q), flipQuad(rotQuad(q))] : [q, flipQuad(q)]
  let best: [number, number][] | null = null
  for (const c of cands) { const m = match(c); if (!best || m[0][0] > best[0][0]) best = m }
  const cx = q.reduce((a, p) => a + p.x, 0) / 4, cy = q.reduce((a, p) => a + p.y, 0) / 4
  console.log(`#${n++} @(${cx | 0},${cy | 0}) ${d.landscape ? 'deitada' : 'em pé'} ` + best!.map(([s, i]) => `${ids[i]} ${names[ids[i]]?.name ?? '?'} ${s.toFixed(3)}`).join(' | '))
  svg.push(`<polygon points="${q.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="lime" stroke-width="3"/><text x="${cx}" y="${cy}" fill="yellow" font-size="22">${n - 1}</text>`)
}
const over = Buffer.from(`<svg width="${full.width}" height="${full.height}" xmlns="http://www.w3.org/2000/svg">${svg.join('')}</svg>`)
await sharp(file).extract({ left: +x0, top: +y0, width: +x1 - +x0, height: +y1 - +y0 }).composite([{ input: over }]).png().toFile('/tmp/recog-out.png')
