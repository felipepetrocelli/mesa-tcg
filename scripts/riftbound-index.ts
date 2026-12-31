// Gera o índice de reconhecimento de Riftbound (public/riftbound/index.json e index.bin) com as fotos da API oficial da Riot.
// Só funciona depois da aprovação, com a RIOT_API_KEY no Worker (docs/riftbound.md). Uso: npx tsx scripts/riftbound-index.ts [endereço do site]
import type { RiftCatalog } from '../shared/riftbound.ts'
import { buildIndex } from './lib/cardIndex.ts'

const site = process.argv[2] ?? 'https://mesa-tcg.favpetrocelli.workers.dev'
const r = await fetch(`${site}/api/riftbound/cards`)
if (!r.ok) throw new Error(`Sem cartas: ${r.status} ${await r.text()}`)
const { cards } = (await r.json()) as RiftCatalog
await buildIndex('public/riftbound/index', cards.map((c) => ({ id: c.id, url: `${site}/api/riftbound/img/${encodeURIComponent(c.id)}`, card: `${c.kind} ${c.name}` })))
