import type { GameDef, TokenTool } from '../types'

/** Nome do arquivo da foto. Só a Classic Collection de Celebrações tem "_" no número de lá (cel25c-2_A), que aqui é reservado. */
export const photoId = (id: string) => (id.startsWith('cel25c-') ? id.replace(/^(cel25c-\d+)([A-Z]\d?)$/, '$1_$2') : id)

const label = (text: string, color: string, hint?: string): TokenTool & { hint?: string } => ({ kind: 'label', text, color, ...(hint && { hint }) })
const damage = (value: number): TokenTool => ({ kind: 'count', value, step: 10, color: '#c93a26' })

export const pokemon: GameDef = {
  id: 'pokemon',
  name: 'Pokémon TCG',
  short: 'Pokémon',
  owner: 'The Pokémon Company, Nintendo, Creatures e GAME FREAK',
  off: true,
  lead: { label: 'Pokémon principal', inside: true, required: false },
  parts: [{ id: 'main', label: 'Deck', min: 60, max: 60 }],
  hand: 7,
  counters: [
    {
      id: 'life',
      label: 'Prêmios',
      start: 6,
      max: 6,
      win: 0,
      zone: 'prizes',
      act: { label: 'Peguei 1 prêmio', add: -1 },
      hint: 'Prêmios que ainda faltam pegar. Quem pega o último vence.',
      voice: { pt: 'premios?', en: 'prizes?(?: cards?)?', say: { pt: ['um prêmio', 'prêmios'], en: ['one prize', 'prizes'] } },
    },
  ],
  tokens: [
    {
      title: 'Dano',
      tools: [
        ...[10, 20, 50, 100].map((v) => ({ ...damage(v), name: `${v}`, hint: 'Clique na carta. Em cima de um dano que já está lá, soma' })),
        ...[-10, -30].map((v) => ({ ...damage(v), name: `−${-v}`, hint: 'Cura: clique no dano que está na carta. Em 0, ele some' })),
      ],
      free: 'Outro…',
    },
    {
      title: 'Condições Especiais',
      tools: [
        label('Envenenado', '#7d3fb0', 'No Checape: 10 de dano'),
        label('Queimado', '#c04a14', 'No Checape: 20 de dano. Depois, moeda: cara cura'),
        label('Adormecido', '#3b5b8c', 'Não ataca nem recua. No Checape, moeda: cara acorda'),
        label('Paralisado', '#8a6c00', 'Não ataca nem recua no próximo turno do dono. Depois passa'),
        label('Confuso', '#b03a78', 'Para atacar, moeda: coroa falha e causa 30 no próprio Pokémon'),
      ],
    },
    { title: 'Lembretes', tools: [label('Habilidade usada', '#4a5568'), label('Não ataca', '#4a5568'), label('Não recua', '#4a5568'), label('Entrou agora', '#4a5568', 'Não pode evoluir neste turno')] },
    { title: 'Uma vez por partida', more: true, tools: [label('Ataque GX usado', '#1f6f8b'), label('Poder V-ASTRO usado', '#7a5c14')] },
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
  mat: { near: 'Banco', test: 'Coloque o Pokémon Ativo e um no Banco.' },
  images: (id) => {
    const file = photoId(id)
    const [set, num] = file.split('-')
    return [`https://static.dotgg.gg/pokemon/card/${file}.webp`, `https://images.pokemontcg.io/${set}/${num}.png`]
  },
  index: '/pokemon/index',
  rules: () => import('./rules'),
  load: () => import('./data'),
}
