import type { GameDef, TokenTool } from '../types'

/** Nome do arquivo da foto. Só a Classic Collection de Celebrações tem "_" no número de lá (cel25c-2_A), que aqui é reservado. */
export const photoId = (id: string) => (id.startsWith('cel25c-') ? id.replace(/^(cel25c-\d+)([A-Z]\d?)$/, '$1_$2') : id)

const label = (text: string, color: string): TokenTool => ({ kind: 'label', text, color })
const damage = (value: number): TokenTool => ({ kind: 'count', value, step: 10, color: '#d64531' })

export const pokemon: GameDef = {
  id: 'pokemon',
  name: 'Pokémon TCG',
  short: 'Pokémon',
  owner: 'The Pokémon Company, Nintendo, Creatures e GAME FREAK',
  off: true,
  lead: { label: 'Pokémon principal', inside: true, required: false },
  parts: [{ id: 'main', label: 'Deck', min: 60, max: 60 }],
  hand: 7,
  counters: [{ id: 'life', label: 'Prêmios', start: 6, max: 6, hint: 'Prêmios que ainda faltam pegar. Quem pega o último vence.' }],
  tokens: [
    { title: 'Dano', tools: [10, 20, 50, 100].map((v) => ({ ...damage(v), name: `${v}`, hint: 'Dano na carta: clique no marcador para somar 10 (Shift para tirar)' })) },
    {
      title: 'Condições',
      tools: [label('Envenenado', '#7d3fb0'), label('Queimado', '#d2571e'), label('Adormecido', '#3b5b8c'), label('Paralisado', '#b08a00'), label('Confuso', '#b03a78')],
    },
    { title: 'Turno', tools: [label('Habilidade usada', '#4a5568'), label('Não ataca', '#4a5568'), label('Não recua', '#4a5568'), label('GX usado', '#1f6f8b'), label('VSTAR usado', '#8b6a1f')] },
  ],
  zones: [
    { id: 'prizes', label: 'Prêmios', x: 0.02, y: 0.06, w: 0.16, h: 0.86 },
    { id: 'active', label: 'Pokémon Ativo', x: 0.41, y: 0.06, w: 0.18, h: 0.42 },
    { id: 'stadium', label: 'Estádio', x: 0.21, y: 0.06, w: 0.17, h: 0.42 },
    { id: 'bench', label: 'Banco (até 5)', x: 0.2, y: 0.53, w: 0.61, h: 0.42 },
    { id: 'deck', label: 'Deck', x: 0.84, y: 0.1, w: 0.14, h: 0.38 },
    { id: 'discard', label: 'Descarte', x: 0.84, y: 0.53, w: 0.14, h: 0.38 },
  ],
  faceless: ['prizes', 'deck', 'discard'],
  images: (id) => {
    const file = photoId(id)
    const [set, num] = file.split('-')
    return [`https://static.dotgg.gg/pokemon/card/${file}.webp`, `https://images.pokemontcg.io/${set}/${num}.png`]
  },
  index: '/pokemon/index',
  load: () => import('./data'),
}
