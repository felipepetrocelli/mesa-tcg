import { assetUrl } from '../kit'
import type { GameDef, TokenTool } from '../types'
import { YGO_ART, YGO_RATIO } from './art'

const label = (text: string, color: string, hint?: string): TokenTool & { hint?: string } => ({ kind: 'label', text, color, ...(hint && { hint }) })
const counter = (value: number, color: string): TokenTool => ({ kind: 'count', value, color })

export const yugioh: GameDef = {
  id: 'yugioh',
  name: 'Yu-Gi-Oh! TCG',
  short: 'Yu-Gi-Oh!',
  owner: 'Konami Digital Entertainment, Kazuki Takahashi, Shueisha e TV Tokyo',
  lead: { label: 'Carta de capa', inside: true, required: false },
  parts: [
    { id: 'main', label: 'Deck Principal', min: 40, max: 60 },
    { id: 'extra', label: 'Deck Adicional', min: 0, max: 15 },
    { id: 'side', label: 'Deck Auxiliar', min: 0, max: 15 },
  ],
  hand: 5,
  counters: [
    { id: 'life', label: 'PV', start: 8000, min: 0, max: 99999, steps: [100, 500, 1000], free: true, hint: 'Pontos de Vida. Quem chega a 0 perde o duelo.' },
  ],
  tokens: [
    {
      title: 'Marcadores',
      tools: [
        { ...counter(1, '#2f6fd0'), name: 'Marcador de Magia', hint: 'Clique no marcador para somar 1 (Shift para tirar)' },
        { ...counter(1, '#7d3fb0'), name: 'Outro marcador', hint: 'Predador, Névoa, Bushido… Clique para somar 1 (Shift para tirar)' },
      ],
    },
    {
      title: 'ATK e DEF',
      tools: [500, 1000, -500, -1000].map((v) => ({ kind: 'power' as const, value: v, name: v > 0 ? `+${v}` : `−${-v}` })),
      free: 'Outro…',
    },
    {
      title: 'Estado da carta',
      tools: [
        label('Efeito negado', '#a33333'),
        label('Efeito usado', '#4a5568', 'Para os efeitos que só valem uma vez por turno'),
        label('Não pode atacar', '#4a5568'),
        label('Ficha', '#8b6a1f', 'Ficha de Monstro'),
        label('Alvo', '#b06a00'),
      ],
    },
    {
      title: 'Turno',
      tools: [
        label('Invocação-Normal usada', '#1f6f8b'),
        label('Fase de Apoio', '#3b5b8c'),
        label('Fase Principal 1', '#3b5b8c'),
        label('Fase de Batalha', '#a33333'),
        label('Fase Principal 2', '#3b5b8c'),
        label('Fase Final', '#3b5b8c'),
      ],
    },
  ],
  // Campo oficial (Regra Mestra de 2020), com as Zonas de Monstro Adicional em cima, divididas com o oponente.
  zones: [
    { id: 'exmonster', label: 'Zonas de Monstro Adicional', x: 0.28, y: 0.01, w: 0.44, h: 0.24 },
    { id: 'field', label: 'Zona de Campo', x: 0.01, y: 0.27, w: 0.13, h: 0.33 },
    { id: 'monster', label: 'Zonas de Monstro', x: 0.16, y: 0.27, w: 0.68, h: 0.33 },
    { id: 'grave', label: 'Cemitério', x: 0.86, y: 0.27, w: 0.13, h: 0.33 },
    { id: 'banished', label: 'Banidas', x: 0.86, y: 0.01, w: 0.13, h: 0.24 },
    { id: 'extra', label: 'Deck Adicional', x: 0.01, y: 0.63, w: 0.13, h: 0.35 },
    { id: 'spell', label: 'Zonas de Magia e Armadilha', x: 0.16, y: 0.63, w: 0.68, h: 0.35 },
    { id: 'deck', label: 'Deck', x: 0.86, y: 0.63, w: 0.13, h: 0.35 },
  ],
  faceless: ['deck', 'extra'],
  // Sem loja conferida para o link de preço.
  without: ['price'],
  // Fotos com a marca SAMPLE, por escolha do Felipe e sem autorização da Konami (docs/yugioh.md). Vêm da nossa cópia (worker/durable/cardPhotos.ts); carta sem código de 8 números não tem foto.
  images: (id) => (/^ygo:\d+$/.test(id) ? [assetUrl(`/api/yugioh/img/${id.slice(4)}`)] : []),
  index: '/yugioh/index',
  artWindow: YGO_ART,
  cardRatio: YGO_RATIO,
  mat: { near: 'Zonas de Magia e Armadilha', test: 'Coloque um monstro em pé e outro deitado, em posição de defesa.' },
  rules: () => import('./rules'),
  load: () => import('./data'),
}
