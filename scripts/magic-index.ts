// Gera o índice de reconhecimento de Magic (public/magic/index.json e index.bin): uma foto por ilustração, com as duas faces.
// Uso: npx tsx scripts/magic-index.ts [pasta para guardar as fotos reduzidas]   (rode antes scripts/magic-cards.ts)
import { readFileSync } from 'node:fs'
import { photoUrl } from '../src/games/magic/index.ts'
import { buildIndex, compactIndex } from './lib/cardIndex.ts'

/** Só a ilustração: moldura, nome e texto são quase iguais em milhares de cartas e atrapalham mais do que ajudam. */
const WIN = [0.06, 0.1, 0.94, 0.56] as const
const RAW = '.cache/magic/index'

const art = JSON.parse(readFileSync('.cache/magic/art.json', 'utf8')) as { id: string; face: 'front' | 'back'; card: string }[]
const items = art.map((x) => ({ id: x.id, url: photoUrl(x.id, x.face, 'small'), card: x.card }))
// Aos poucos: se cair no meio, o que já foi lido está gravado e não é baixado de novo.
for (let n = 8000; ; n += 8000) {
  await buildIndex(RAW, items.slice(0, n), process.argv[2], WIN)
  if (n >= items.length) break
}
compactIndex(RAW, 'public/magic/index', WIN)
