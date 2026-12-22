// Gera o índice de reconhecimento a partir de uma pasta de imagens de cartas.
// Uso: node scripts/build-index.ts <pasta-com-subpastas-por-colecao> <cards_by_id.json do punk-records> <pasta-de-saida>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { warpCard, feature, quantize, FEAT_LEN, type Quad } from '../src/features/camera/vision.ts'

const [root, catalogFile, outDir] = process.argv.slice(2)
const catalog = JSON.parse(readFileSync(catalogFile, 'utf8')) as Record<string, unknown>
const files: { id: string; set: string; ext: string; path: string }[] = []
for (const set of readdirSync(root)) {
  if (set === 'Backs' || set === 'Base' || set === 'Don') continue
  for (const f of readdirSync(join(root, set))) {
    const m = f.match(/^(.+)\.(png|jpg|webp)$/)
    if (m && m[1] in catalog) files.push({ id: m[1], set, ext: m[2], path: join(root, set, f) })
  }
}
files.sort((a, b) => a.id.localeCompare(b.id))
console.log(files.length, 'imagens')

const feats = new Int8Array(files.length * FEAT_LEN)
const ok: boolean[] = []
let i = 0
const conc = 8
let next = 0
async function worker() {
  while (next < files.length) {
    const k = next++
    const f = files[k]
    try {
      const { data, info } = await sharp(f.path).resize(240, 335, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
      const img = { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height }
      const W = info.width, H = info.height
      const quad: Quad = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }]
      feats.set(quantize(feature(warpCard(img, quad))), k * FEAT_LEN)
      ok[k] = true
    } catch (e) {
      ok[k] = false
      console.warn('falhou', f.path, String(e))
    }
    if (++i % 500 === 0) console.log(i)
  }
}
await Promise.all(Array.from({ length: conc }, worker))
const keep = files.map((f, k) => ({ ...f, k })).filter((f) => ok[f.k])
const packed = new Int8Array(keep.length * FEAT_LEN)
keep.forEach((f, j) => packed.set(feats.subarray(f.k * FEAT_LEN, (f.k + 1) * FEAT_LEN), j * FEAT_LEN))
writeFileSync(
  join(outDir, 'cardPaths.json'),
  JSON.stringify({ ids: keep.map((f) => f.id).join(','), paths: keep.map((f) => `${f.set}/${f.id}.${f.ext}`).join(',') }),
)
writeFileSync(join(outDir, 'cardFeats.json'), JSON.stringify({ featLen: FEAT_LEN, feats: Buffer.from(packed.buffer).toString('base64') }))
console.log('ok', keep.length)
