import type { Deck } from '../features/decks/decks'
import data from './presetDecks.json'

/**
 * Decks prontos: um por líder, os 20 líderes mais jogados do meta (OPlayTCG, ranqueadas dos últimos 30 dias).
 * presetDecks.json é atualizado à mão quando o Felipe pede (scripts/presets-oplaytcg.js, no console do oplaytcg.com).
 * Formato das cartas: "ID xQtd" separados por espaço.
 */
export const PRESETS_UPDATED: string = data.updated

export const PRESET_DECKS: Deck[] = data.decks.map(({ name, leader, cards: list }) => {
  const cards: Record<string, number> = {}
  for (const t of list.split(' ')) {
    const i = t.lastIndexOf('x')
    cards[t.slice(0, i)] = Number(t.slice(i + 1))
  }
  return { name, leader, cards, updated: 0, preset: true }
})
