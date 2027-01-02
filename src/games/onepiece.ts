import { showsArt } from '../shared/officialArt'
import type { GameDef } from './types'

/** One Piece: o montador, as regras e o índice dele continuam nos arquivos de sempre (features/decks, features/game, recog.worker). */
export const onepiece: GameDef = {
  id: 'onepiece',
  name: 'One Piece Card Game',
  short: 'One Piece',
  owner: 'Bandai',
  lead: { label: 'Líder', inside: false, required: true },
  parts: [{ id: 'main', label: 'Deck', min: 50, max: 50 }],
  hand: 5,
  counters: [{ id: 'life', label: 'Vida', start: 5, max: 20 }],
  tokens: [
    { tools: [1000, 2000, 3000, -1000, -2000, -3000].map((value) => ({ kind: 'power' as const, value })), free: 'Poder ±…' },
    { tools: ['Bloqueador', 'Rush', 'Não ataca', 'Congelado'].map((text) => ({ kind: 'label' as const, text })) },
  ],
  zones: [
    { id: 'characters', label: 'Personagens (até 5)', x: 0.17, y: 0.04, w: 0.66, h: 0.4 },
    { id: 'life', label: 'Vida', x: 0.02, y: 0.04, w: 0.13, h: 0.58 },
    { id: 'leader', label: 'Líder', x: 0.3, y: 0.48, w: 0.18, h: 0.3 },
    { id: 'stage', label: 'Estágio', x: 0.51, y: 0.48, w: 0.16, h: 0.3 },
    { id: 'deck', label: 'Deck', x: 0.85, y: 0.3, w: 0.13, h: 0.32 },
    { id: 'trash', label: 'Lixo', x: 0.85, y: 0.66, w: 0.13, h: 0.3 },
    { id: 'donDeck', label: 'DON!! deck', x: 0.02, y: 0.66, w: 0.13, h: 0.3 },
    { id: 'cost', label: 'Área de custo (DON!!)', x: 0.17, y: 0.81, w: 0.66, h: 0.16 },
  ],
  // DON!! padrão na área de custo e no deck de DON!!, verso no deck e no lixo.
  faceless: ['cost', 'donDeck', 'deck', 'trash'],
  mat: { near: 'líder, área de DON!!', test: 'Coloque o seu líder e uma ou duas cartas na área de Personagens.' },
  images: (id) => {
    const set = id.split('-')[0]
    const [base, alt] = id.split('_')
    const tpl = (import.meta.env?.VITE_IMG_TEMPLATE as string | undefined) ?? 'https://static.dotgg.gg/onepiece/card/{id}.webp'
    return [
      tpl.replace('{id}', id).replace('{set}', set),
      // As outras fontes são só para mostrar na tela.
      ...(!showsArt('onepiece') ? [] : [
      `https://optcgapi.com/media/static/Card_Images/${id}.jpg`,
      `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/${set}/${base}${alt ? '_' + alt.toUpperCase() : ''}_EN.webp`,
      ]),
    ]
  },
  index: null,
  load: () => Promise.reject(new Error('One Piece usa o montador próprio')),
}
