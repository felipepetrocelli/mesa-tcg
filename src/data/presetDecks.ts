import { decodeDeckCode } from '../lib/deckCode'
import type { Deck } from '../lib/decks'

/** Decks prontos (um por líder) que qualquer jogador pode usar, ou copiar e editar. */
const LIST: [name: string, code: string][] = [
  ['Spandam (lista 1)', '2gSE8kAaOOAiNfG3jhRywEhiIx0ZOM_GgjTxqI2sbuN5HAjjx1As'],
  ['Spandam (lista 2)', '2gSE8oIKGaAYOGAgO-AiNvHAjlAJDERjoycZ2NBGnjURtY3cbyOBHHjox1QW'],
  ['Sabo (lista 1)', '2gNAQgIKBPC4hfgAgggHiwgIihxS4psVGK_Fni7xf47wCQuYQIFoA'],
  ['Sabo (lista 2)', '2gNAQcIKBPC_AEBBAPFiARFDilxUYr8WeLvF_jvAJC5hAgXg8'],
  ['Nico Robin', '2kFAogIICTDrEFBChlQ04b8OcAkaoAwcMA0H2OMAcO2AeOgAiC1G3jkgB'],
  ['Rocks.D.Xebec', '2gRCceIKDgAQGcAiFHCphYwt4XcMOGPDJhpw24b8OOO2b'],
  ['Buggy', '2gJCogIKCuASGHDOhxw5wEAzYcYCIbICQZsNWHaQAKgEyAXAPgJwFwP'],
  ['Franky', '2gSBUeIECPCOAJE7APE7ASBvg-wi4TMPeJDEviZxNonQwQCwf'],
]

export const PRESET_DECKS: Deck[] = LIST.flatMap(([name, code]) => {
  const d = decodeDeckCode(code)
  if (!d) return []
  const cards: Record<string, number> = {}
  for (const e of d.entries) cards[e.code] = (cards[e.code] ?? 0) + e.qty
  return [{ name, leader: d.leader, cards, updated: 0, preset: true }]
})
