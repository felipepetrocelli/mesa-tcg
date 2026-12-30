// Gera o índice de reconhecimento de Pokémon (public/pokemon/index.json e index.bin), de Black & White em diante (o que vale no Expandido).
// Uso: npx tsx scripts/pokemon-index.ts [pasta para guardar as fotos reduzidas]   (rode antes scripts/pokemon-cards.ts)
// As fotos são baixadas uma vez, só para tirar a impressão digital que ensina a câmera: elas não entram no app nem no repositório (docs/JOGOS.md).
import { readFileSync } from 'node:fs'
import { buildIndex } from './lib/cardIndex.ts'

const FROM = '2011-03-01' // as promos de Black & White (bwp) começam aqui
/** Nome do arquivo da foto. Só a Classic Collection de Celebrações tem "_" no número de lá (cel25c-2_A), que no app é reservado. */
const photoId = (id: string) => (id.startsWith('cel25c-') ? id.replace(/^(cel25c-\d+)([A-Z]\d?)$/, '$1_$2') : id)
const cat = JSON.parse(readFileSync('public/pokemon/cards.json', 'utf8')) as { sets: string[][]; cards: [string, string][] }
const recent = new Set(cat.sets.filter((s) => s[4] >= FROM).map((s) => s[0]))
const items = cat.cards.filter((c) => recent.has(c[0].split('-')[0])).map(([id, name]) => ({ id, url: `https://static.dotgg.gg/pokemon/card/${photoId(id)}.webp`, card: name }))
await buildIndex('public/pokemon/index', items, process.argv[2])
