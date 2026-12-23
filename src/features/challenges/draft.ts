/** O desafio que está sendo montado: o que o jogador pôs em cada lugar da mesa. Sem tela. */
import { MAX_ZONE } from '../../../shared/challenge'
import type { Card } from '../decks/cards'
import { packPile, type Daily, type DailySide } from '../game/daily'

/** Carta sem efeito que completa o deck e a vida de quem joga: comprar nunca ajuda a resolver. */
export const FILLER = 'EB02-001'

/** Lugares da mesa. Em campo, "*" no fim = descansada. Vida: a primeira é a de cima. */
export type Zone = 'leader' | 'chars' | 'stage' | 'hand' | 'life' | 'trash'
export type DraftSide = Record<Zone, string[]> & { don: number; /** Vidas de quem joga: só a quantidade importa. */ lifeN: number }
export type Draft = { title: string; me: DraftSide; opp: DraftSide }
export type Who = 'me' | 'opp'

export const ZONE_MAX: Record<Zone, number> = { leader: 1, stage: 1, chars: MAX_ZONE.chars, hand: MAX_ZONE.hand, life: MAX_ZONE.life, trash: MAX_ZONE.trash }
export const FIELD_ZONES: Zone[] = ['leader', 'chars', 'stage']
export const fits = (z: Zone, c: Card) => (z === 'leader' ? c.category === 'Leader' : z === 'chars' ? c.category === 'Character' : z === 'stage' ? c.category === 'Stage' : c.category !== 'Leader')
export const bare = (c: string) => c.replace('*', '')

const side = (): DraftSide => ({ leader: [], chars: [], stage: [], hand: [], life: [], trash: [], don: 0, lifeN: 2 })
export const EMPTY_DRAFT: Draft = { title: '', me: { ...side(), don: 5 }, opp: side() }
export const isEmpty = (d: Draft) => !d.title && [d.me, d.opp].every((s) => (['leader', 'chars', 'stage', 'hand', 'life', 'trash'] as Zone[]).every((z) => !s[z].length))

/** O que falta para poder conferir; null = nada. */
export function missing(d: Draft, byId: Map<string, Card>): string | null {
  if (!d.me.leader.length) return 'Escolha o seu Líder.'
  if (!d.opp.leader.length) return 'Escolha o Líder do oponente.'
  const all = [d.me, d.opp].flatMap((s) => [...s.leader, ...s.chars, ...s.stage, ...s.hand, ...s.life, ...s.trash])
  const lost = all.find((c) => !byId.has(bare(c)))
  return lost ? `Não achei a carta ${bare(lost)}. Tire ela da mesa.` : null
}

export function boardOf(d: Draft): Daily {
  const pack = (s: DraftSide, life: string[]): DailySide => ({
    leader: s.leader[0],
    ...(s.chars.length ? { chars: s.chars } : {}),
    ...(s.stage.length ? { stage: s.stage[0] } : {}),
    hand: s.hand,
    life,
    ...(s.trash.length ? { trash: packPile(s.trash) } : {}),
    deck: `${FILLER}x20`,
    don: s.don,
  })
  // Ninguém ataca nos dois primeiros turnos.
  return { level: 1, turn: Math.max(3, d.me.don), me: pack(d.me, Array<string>(d.me.lifeN).fill(FILLER)), opp: pack(d.opp, d.opp.life) }
}

const KEY = 'mesa.challenge.draft'
export function loadDraft(): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Draft> | null
    if (d) return { title: d.title ?? '', me: { ...EMPTY_DRAFT.me, ...d.me }, opp: { ...EMPTY_DRAFT.opp, ...d.opp } }
  } catch {
    /* rascunho estragado: começa de novo */
  }
  return EMPTY_DRAFT
}
export function saveDraft(d: Draft | null) {
  try {
    if (d && !isEmpty(d)) localStorage.setItem(KEY, JSON.stringify(d))
    else localStorage.removeItem(KEY)
  } catch {
    /* sem espaço */
  }
}
