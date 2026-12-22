import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { warpCard, feature, flipQuad, FEAT_LEN } from '../src/features/camera/vision.ts'
import { rectQuad } from '../src/features/camera/edgeDetect.ts'
const idx = JSON.parse(readFileSync('/tmp/cardIndex.json', 'utf8'))
const ids: string[] = idx.ids.split(',')
const feats = new Int8Array(Buffer.from(idx.feats, 'base64'))
const { data, info } = await sharp(process.argv[2]).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
const img = { data: new Uint8ClampedArray(data), width: info.width, height: info.height }
const [x, y, w, h] = process.argv.slice(3, 7).map(Number)
const want = process.argv.slice(7)
let bestAll: [number,string][] = []
for (const ins of [0.02, 0.05, 0.08]) for (const flip of [0, 1]) {
  let q = rectQuad({ x, y, w, h, landscape: false }); if (flip) q = flipQuad(q)
  const f = feature(warpCard(img, q, ins))
  const sc = (id: string) => { const i = ids.indexOf(id); if (i < 0) return NaN; let s = 0; for (let j = 0; j < FEAT_LEN; j++) s += f[j] * feats[i * FEAT_LEN + j]; return s / 400 }
  const all = ids.map((id) => [sc(id), id] as [number, string]).sort((a, b) => b[0] - a[0])
  console.log('inset', ins, 'flip', flip, want.map((id) => `${id}=${sc(id).toFixed(3)} rank ${all.findIndex((a) => a[1] === id)}`).join(' '), 'top', all[0][1], all[0][0].toFixed(3))
}
