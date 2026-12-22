// Acrescenta cartas ao índice de reconhecimento a partir de imagens soltas (ex.: sets novos que o espelho ainda não tem).
// Uso: node scripts/add-to-index.ts <pasta-com-<id>.webp> <prefixo-de-url-da-imagem>
// O caminho guardado vira a URL completa (prefixo + arquivo), para mostrar a imagem certa depois.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { warpCard, feature, quantize, FEAT_LEN, type Quad } from '../src/features/camera/vision.ts'

const [dir, urlPrefix] = process.argv.slice(2)
const pathsFile = 'src/data/cardPaths.json'
const featsFile = 'src/data/cardFeats.json'
const P = JSON.parse(readFileSync(pathsFile, 'utf8')) as { ids: string; paths: string }
const F = JSON.parse(readFileSync(featsFile, 'utf8')) as { featLen: number; feats: string }
const ids = P.ids.split(',')
const paths = P.paths.split(',')
const have = new Set(ids)
const old = new Int8Array(Buffer.from(F.feats, 'base64').buffer.slice(0))
const add: { id: string; path: string; feat: Int8Array }[] = []
for (const f of readdirSync(dir).sort()) {
  const m = f.match(/^(.+)\.(png|jpg|webp)$/)
  if (!m || have.has(m[1])) continue
  const { data, info } = await sharp(join(dir, f)).resize(240, 335, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const img = { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height }
  const quad: Quad = [{ x: 0, y: 0 }, { x: info.width, y: 0 }, { x: info.width, y: info.height }, { x: 0, y: info.height }]
  add.push({ id: m[1], path: urlPrefix + f, feat: quantize(feature(warpCard(img, quad))) })
}
const feats = new Int8Array(old.length + add.length * FEAT_LEN)
feats.set(old)
add.forEach((a, j) => feats.set(a.feat, old.length + j * FEAT_LEN))
writeFileSync(pathsFile, JSON.stringify({ ids: [...ids, ...add.map((a) => a.id)].join(','), paths: [...paths, ...add.map((a) => a.path)].join(',') }))
writeFileSync(featsFile, JSON.stringify({ featLen: FEAT_LEN, feats: Buffer.from(feats.buffer).toString('base64') }))
console.log('acrescentadas', add.length, 'total', ids.length + add.length)
