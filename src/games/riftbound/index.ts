import { assetUrl } from '../kit'
import type { GameDef, TokenTool } from '../types'

const label = (text: string, color: string): TokenTool => ({ kind: 'label', text, color })

export const riftbound: GameDef = {
  id: 'riftbound',
  name: 'Riftbound',
  short: 'Riftbound',
  owner: 'Riot Games',
  // Só liga depois que a Riot aprovar o app (docs/riftbound.md).
  off: true,
  // A regra da Riot proíbe ranking e taxa de vitória por deck, carta ou confronto. Preço: falta fonte autorizada.
  without: ['ranking', 'meta', 'matchups', 'deckScore', 'price'],
  // Texto exigido pela Riot, palavra por palavra: não traduzir.
  legal: 'Playmat Live was created under Riot Games\' "Legal Jibber Jabber" policy using assets owned by Riot Games. Riot Games does not endorse or sponsor this project.',
  lead: { label: 'Lenda', inside: false, required: true },
  parts: [
    { id: 'main', label: 'Deck principal', min: 40, max: 40 },
    { id: 'runes', label: 'Runas', min: 12, max: 12 },
    { id: 'battlefields', label: 'Campos de batalha', min: 3, max: 3 },
    { id: 'side', label: 'Reserva', min: 0, max: 10 },
  ],
  hand: 4,
  counters: [
    { id: 'life', label: 'Pontos', start: 0, max: 20, win: 8, act: { label: 'Marquei 1 ponto', add: 1 }, voice: { pt: 'pontos?', en: 'points?', say: { pt: ['um ponto', 'pontos'], en: ['one point', 'points'] } }, hint: 'Vence quem chega a 8 com mais pontos que o oponente (11 em duplas).' },
    { id: 'xp', label: 'XP', start: 0, max: 99, hint: 'XP de cartas como as de Caçada (Hunt). Não some no fim do turno.' },
  ],
  tokens: [
    { title: 'Força (Might)', tools: [1, 2, 3, -1, -2, -3].map((value) => ({ kind: 'power', value, hint: 'Muda a força da unidade' })) },
    { title: 'Dano', tools: [1, 2, 3, 5].map((value) => ({ kind: 'count', value, color: '#d64531', name: `${value}`, hint: 'Dano na unidade: clique no marcador para somar 1 (Shift para tirar)' })) },
    {
      title: 'Estados',
      tools: [
        { ...label('Buff +1', '#2f8f4e'), hint: 'Cada unidade só pode ter um buff' },
        { ...label('Atordoada', '#b08a00'), hint: 'Stun: não causa dano de combate neste turno' },
        { ...label('Fortalecida', '#7d3fb0'), hint: 'Empowered: continua até uma carta tirar' },
        { ...label('Temporária', '#4a5568'), hint: 'Temporary' },
      ],
    },
    { title: 'Fichas', more: true, tools: ['Recruit', 'Gold', 'Sprite', 'Mech', 'Bird'].map((text) => label(text, '#1f6f8b')) },
    {
      title: 'Turno',
      tools: [{ ...label('Já pontuou', '#8b6a1f'), hint: 'Cada campo de batalha dá ponto uma vez por turno para cada jogador' }, label('Habilidade usada', '#4a5568')],
    },
  ],
  zones: [
    { id: 'battlefields', label: 'Campos de batalha', x: 0.17, y: 0.03, w: 0.66, h: 0.36 },
    { id: 'legend', label: 'Lenda', x: 0.02, y: 0.03, w: 0.13, h: 0.3 },
    { id: 'champion', label: 'Campeão', x: 0.02, y: 0.36, w: 0.13, h: 0.3 },
    { id: 'base', label: 'Base', x: 0.17, y: 0.42, w: 0.66, h: 0.3 },
    { id: 'runeDeck', label: 'Deck de runas', x: 0.02, y: 0.69, w: 0.13, h: 0.29 },
    { id: 'runes', label: 'Runas', x: 0.17, y: 0.75, w: 0.66, h: 0.23 },
    { id: 'deck', label: 'Deck', x: 0.85, y: 0.36, w: 0.13, h: 0.3 },
    { id: 'trash', label: 'Descarte', x: 0.85, y: 0.69, w: 0.13, h: 0.29 },
  ],
  faceless: ['runeDeck', 'runes', 'deck', 'trash'],
  images: (id) => [assetUrl(`/api/riftbound/img/${encodeURIComponent(id)}`)],
  mat: { near: 'Runas', test: 'Coloque a Lenda e o Campeão nos lugares deles.' },
  // O índice só pode ser gerado com as fotos da API oficial: scripts/riftbound-index.ts, depois da aprovação.
  index: null,
  rules: () => import('./rules'),
  load: () => import('./data'),
}
