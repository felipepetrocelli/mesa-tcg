import { pick } from '../../i18n'
import type { GameDef, TokenTool } from '../types'

const label = (text: string, color = '#4a5568', hint?: string): TokenTool & { hint?: string } => ({ kind: 'label', text, color, ...(hint && { hint }) })
const count = (text: string, value: number, color: string, hint: string): TokenTool & { name: string; hint: string } => ({ kind: 'count', value, step: 1, text, color, name: text, hint })

/** "mtg:" + id da impressão na Scryfall, sem os traços. */
export const photoUrl = (id: string, face: 'front' | 'back' = 'front', size: 'small' | 'normal' = 'normal') => {
  const s = id.slice(4)
  const uuid = `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
  return `https://cards.scryfall.io/${size}/${face}/${s[0]}/${s[1]}/${uuid}.jpg`
}

/**
 * Magic: The Gathering, só com cartas físicas. Regras da Wizards para fãs (Fan Content Policy): grátis, com o aviso de `legal`,
 * sem logotipo nem símbolo dela. A Scryfall pede a foto da carta inteira, sem cortar nem mudar as cores.
 */
export const magic: GameDef = {
  id: 'magic',
  name: 'Magic: The Gathering',
  short: 'Magic',
  owner: 'Wizards of the Coast',
  legal:
    pick(
      'Playmat Live é conteúdo de fã não oficial, permitido pela Política de Conteúdo de Fãs. Não é aprovado nem endossado pela Wizards. Partes do material usado são propriedade da Wizards of the Coast. ©Wizards of the Coast LLC. Dados e fotos das cartas: Scryfall, que não tem ligação com este site.',
      'Playmat Live is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC. Card data and images: Scryfall, which is not affiliated with this site.',
    ),
  lead: { label: 'Comandante', inside: false, required: false },
  parts: [
    { id: 'main', label: 'Deck', min: 60, max: 250 },
    { id: 'side', label: 'Reserva', min: 0, max: 15 },
    { id: 'partner', label: 'Segundo comandante', min: 0, max: 1 },
  ],
  hand: 7,
  counters: [
    { id: 'life', label: 'Vida', start: 20, starts: [20, 40], startLead: 40, max: 999, steps: [1, 5], hint: '20 na maioria dos formatos, 40 no Commander.', voice: { pt: 'vidas?', en: 'life|lives', say: { pt: ['uma vida', 'vida'], en: ['one life', 'life'] } } },
    { id: 'poison', label: 'Veneno', start: 0, max: 99, hint: 'Com 10 marcadores de veneno, o jogador perde.', voice: { pt: 'venenos?', en: 'poison', say: { pt: ['um veneno', 'veneno'], en: ['one poison', 'poison'] } } },
    { id: 'cmd', label: 'Dano de comandante', start: 0, max: 99, hint: 'Dano de combate que você levou do mesmo comandante: com 21, você perde. Tire a vida também.' },
    { id: 'tax', label: 'Taxa do comandante', start: 0, max: 40, steps: [2], hint: 'Mana a mais para conjurar o comandante de novo: 2 para cada vez que ele já saiu da zona de comando.' },
    { id: 'energy', label: 'Energia', start: 0, max: 999 },
  ],
  tokens: [
    {
      title: 'Marcadores na carta',
      tools: [
        count('+1/+1', 1, '#2f8f4e', 'Clique na carta. Depois, clique no marcador para somar 1 (Shift para tirar)'),
        count('-1/-1', 1, '#a33a3a', 'Clique na carta. Depois, clique no marcador para somar 1 (Shift para tirar)'),
        count('Lealdade', 3, '#4b5fb0', 'Para Planeswalker. Clique no marcador para somar 1 (Shift para tirar)'),
        count('Carga', 1, '#8a6d1f', 'Para artefatos, sagas e outros. Clique no marcador para somar 1 (Shift para tirar)'),
        count('Dano', 1, '#c2512b', 'Dano que a criatura levou neste turno. Tire no fim do turno'),
      ],
    },
    { title: 'Habilidades', more: true, tools: ['Voar', 'Atropelar', 'Vigilância', 'Ímpeto', 'Toque mortífero', 'Vínculo com a vida', 'Indestrutível', 'Resistência a magia'].map((t) => label(t, '#33597a')) },
    { title: 'Situação', tools: [label('Enjoo de invocação', '#4a5568', 'Entrou neste turno: não ataca nem vira para usar habilidade'), label('Não desvira'), label('Copiada'), label('Ficha'), label('Monarca', '#8b6a1f'), label('Iniciativa', '#8b6a1f')] },
  ],
  zones: [
    { id: 'battlefield', label: 'Campo de batalha', x: 0.02, y: 0.04, w: 0.8, h: 0.52 },
    { id: 'lands', label: 'Terrenos', x: 0.19, y: 0.6, w: 0.63, h: 0.36 },
    { id: 'command', label: 'Comandante', x: 0.02, y: 0.6, w: 0.15, h: 0.36 },
    { id: 'exile', label: 'Exílio', x: 0.85, y: 0.04, w: 0.13, h: 0.28 },
    { id: 'library', label: 'Grimório', x: 0.85, y: 0.36, w: 0.13, h: 0.28 },
    { id: 'graveyard', label: 'Cemitério', x: 0.85, y: 0.68, w: 0.13, h: 0.28 },
  ],
  faceless: ['library', 'graveyard', 'exile'],
  mat: { near: 'Terrenos', test: 'Coloque um terreno e uma criatura no campo de batalha.' },
  images: (id) => [photoUrl(id)],
  index: '/magic/index',
  rules: () => import('./rules'),
  load: () => import('./data'),
}
