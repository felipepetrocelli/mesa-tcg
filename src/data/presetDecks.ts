import type { Deck } from '../lib/decks'
import data from './presetDecks.json'

/**
 * Decks prontos: um por líder, os 20 líderes mais jogados do meta (OPlayTCG, ranqueadas dos últimos 30 dias).
 * presetDecks.json é atualizado sozinho todo mês por scripts/update-presets.mjs (GitHub Action "Decks prontos do meta").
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
