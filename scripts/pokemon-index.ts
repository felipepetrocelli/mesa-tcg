// Gera o índice de reconhecimento de Pokémon (public/pokemon/index.json e index.bin) com as fotos das cartas de Espada e Escudo em diante.
// Uso: npx tsx scripts/pokemon-index.ts [pasta para guardar as fotos reduzidas]   (rode antes scripts/pokemon-cards.ts)
// Cartas mais antigas entram pelo deck do jogador, no aparelho dele (useRecognition).
import { readFileSync } from 'node:fs'
import { pokemon } from '../src/games/pokemon/index.ts'
import { buildIndex } from './lib/cardIndex.ts'

const FROM = '2019-11-15' // as promos de Espada e Escudo (swshp) começam aqui
const cat = JSON.parse(readFileSync('public/pokemon/cards.json', 'utf8')) as { sets: string[][]; cards: [string, string][] }
const recent = new Set(cat.sets.filter((s) => s[4] >= FROM).map((s) => s[0]))
const items = cat.cards.filter((c) => recent.has(c[0].split('-')[0])).map(([id, name]) => ({ id, url: pokemon.images(id)[0], card: name }))
await buildIndex('public/pokemon/index', items, process.argv[2])
