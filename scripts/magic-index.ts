// Gera o índice de reconhecimento de Magic (public/magic/index.json e index.bin): uma foto por ilustração, com as duas faces.
// Uso: npx tsx scripts/magic-index.ts [pasta para guardar as fotos reduzidas]   (rode antes scripts/magic-cards.ts)
import { readFileSync } from 'node:fs'
import { photoUrl } from '../src/games/magic/index.ts'
import { buildIndex } from './lib/cardIndex.ts'

const art = JSON.parse(readFileSync('.cache/magic/art.json', 'utf8')) as { id: string; face: 'front' | 'back'; card: string }[]
await buildIndex('public/magic/index', art.map((x) => ({ id: x.id, url: photoUrl(x.id, x.face, 'small'), card: x.card })), process.argv[2])
