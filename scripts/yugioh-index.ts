// Índice da câmera para o Yu-Gi-Oh!: public/yugioh/index.json e index.bin (formato em scripts/lib/cardIndex.ts), só com a ilustração.
// Uso: npx tsx scripts/yugioh-index.ts <cardinfo.json do YGOPRODeck> <pasta com <código>.jpg>
// As fotos ficam fora do repositório e do site, por regra da Konami (docs/yugioh.md). Baixe cada uma só uma vez, até 15 por segundo: é a regra do YGOPRODeck.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { artFeature, FEAT_LEN, quantize, type Quad } from '../src/features/camera/vision.ts'
import { YGO_ART } from '../src/games/yugioh/art.ts'
import type { RawYgo } from '../src/games/yugioh/data.ts'

const [infoFile, dir] = process.argv.slice(2)
const cat = JSON.parse(readFileSync('public/yugioh/cards.json', 'utf8')) as RawYgo
const have = new Set(cat.cards.map((c) => c[0]))
const byName = new Map(cat.cards.map((c) => [c[2], c[0]]))
const info = (JSON.parse(readFileSync(infoFile, 'utf8')) as { data: { id: number; name: string; card_images: { id: number }[] }[] }).data
const items = info.flatMap((c) =>
  c.card_images.flatMap((i) => {
    const id = have.has(String(i.id)) ? String(i.id) : (cat.alts[i.id] ?? (have.has(String(c.id)) ? String(c.id) : byName.get(c.name)))
    return id ? [{ id, file: join(dir, `${i.id}.jpg`) }] : []
  }),
)
const W = 240, H = 350
const Q: Quad = [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }]
const got: { id: string; feat: Int8Array }[] = new Array(items.length)
let next = 0
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (next < items.length) {
      const n = next++
      if (!existsSync(items[n].file)) continue
      const data = await sharp(items[n].file).resize(W, H, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
      got[n] = { id: items[n].id, feat: quantize(artFeature({ data, width: W, height: H }, Q, YGO_ART)) }
    }
  }),
)
const list = got.filter(Boolean)
// Fotos da mesma carta com o mesmo desenho contam como uma só na hora de medir a folga.
const first = new Map<string, number[]>()
const groups = list.map((x, i) => {
  const same = first.get(x.id) ?? []
  const j = same.find((k) => {
    let s = 0, a = 0, b = 0
    for (let n = 0; n < FEAT_LEN; n++) (s += x.feat[n] * list[k].feat[n]), (a += x.feat[n] ** 2), (b += list[k].feat[n] ** 2)
    return s / Math.sqrt(a * b) > 0.97
  })
  // Só a primeira foto de cada desenho entra na lista: as outras apontam para ela.
  if (j === undefined) first.set(x.id, [...same, i])
  return j === undefined ? 0 : i - j
})
const bin = new Uint8Array(list.length * FEAT_LEN)
list.forEach((x, i) => bin.set(new Uint8Array(x.feat.buffer), i * FEAT_LEN))
writeFileSync('public/yugioh/index.bin', bin)
writeFileSync('public/yugioh/index.json', JSON.stringify({ ids: list.map((x) => `ygo:${x.id}`).join(','), groups: groups.join(',') }))
const seen = new Set(list.map((x) => x.id))
console.log(list.length, 'fotos,', seen.size, 'de', have.size, 'cartas; sem foto:', cat.cards.filter((c) => !seen.has(c[0])).map((c) => c[2]).slice(0, 25).join(' | '))
