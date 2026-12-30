// Índice da câmera para o Yu-Gi-Oh!: public/yugioh/index.json e index.bin (formato em scripts/lib/cardIndex.ts), só com a ilustração.
// Uso: npx tsx scripts/yugioh-index.ts <cardinfo.json do YGOPRODeck> <pasta com <código>.jpg> <foto do verso (images/cards/back_high.jpg)>
// O verso entra com o id '-' (NOT_CARD em recog.ts): carta virada para baixo é comum no jogo e não pode virar outra carta.
// As fotos ficam fora do repositório e do site, por regra da Konami (docs/yugioh.md). Baixe cada uma só uma vez, até 15 por segundo: é a regra do YGOPRODeck.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import sharp from 'sharp'
import { artFeature, FEAT_LEN, quantize, type Quad } from '../src/features/camera/vision.ts'
import { YGO_ART } from '../src/games/yugioh/art.ts'
import type { RawYgo } from '../src/games/yugioh/data.ts'

const [infoFile, dir, backFile] = process.argv.slice(2)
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
const read = async (file: string) => quantize(artFeature({ data: await sharp(file).resize(W, H, { fit: 'fill' }).ensureAlpha().raw().toBuffer(), width: W, height: H }, Q, YGO_ART))
const back = await read(backFile)
/** Carta ainda sem foto no YGOPRODeck vem com a foto do verso. */
const isBack = (f: Int8Array) => f.reduce((s, v, i) => s + v * back[i], 0) / 400 ** 2 > 0.9
const got: { id: string; feat: Int8Array }[] = new Array(items.length)
let next = 0
await Promise.all(
  Array.from({ length: 8 }, async () => {
    while (next < items.length) {
      const n = next++
      if (!existsSync(items[n].file)) continue
      const feat = await read(items[n].file)
      if (!isBack(feat)) got[n] = { id: items[n].id, feat }
    }
  }),
)
const list = [{ id: '-', feat: back }, ...got.filter(Boolean)]
// `cards`: quantas posições atrás está a primeira foto da mesma carta. Pelo nome: "Dark Magician" tem dois códigos.
const nameOf = new Map(cat.cards.map((c) => [c[0], c[2]]))
const first = new Map<string, number>()
const cards = list.map((x, i) => {
  const n = nameOf.get(x.id) ?? x.id
  if (!first.has(n)) first.set(n, i)
  return i - first.get(n)!
})
const bin = new Uint8Array(list.length * FEAT_LEN)
list.forEach((x, i) => bin.set(new Uint8Array(x.feat.buffer), i * FEAT_LEN))
writeFileSync('public/yugioh/index.bin', bin)
writeFileSync('public/yugioh/index.json', JSON.stringify({ v: createHash('sha256').update(bin).digest('hex').slice(0, 10), ids: list.map((x) => (x.id === '-' ? x.id : `ygo:${x.id}`)).join(','), cards: cards.join(',') }))
const seen = new Set(list.map((x) => x.id))
console.log(list.length - 1, 'fotos,', seen.size - 1, 'de', have.size, 'cartas; sem foto:', cat.cards.filter((c) => !seen.has(c[0])).map((c) => c[2]).slice(0, 25).join(' | '))
