import { PRESETS_UPDATED } from '../data/presetDecks'
import { deckSize, type Deck } from '../lib/decks'

/** Opções de um <select> de decks: os do jogador e, separados, os decks prontos. O valor é o índice na lista. */
export function DeckOptions({ decks }: { decks: Deck[] }) {
  const mine = decks.map((d, i) => [d, i] as const).filter(([d]) => !d.preset)
  const ready = decks.map((d, i) => [d, i] as const).filter(([d]) => d.preset)
  const opt = ([d, i]: readonly [Deck, number]) => (
    <option key={i} value={i}>
      {d.name} ({deckSize(d)} cartas)
    </option>
  )
  return (
    <>
      {mine.length > 0 && <optgroup label="Meus decks">{mine.map(opt)}</optgroup>}
      {ready.length > 0 && <optgroup label={`Decks prontos (meta de ${PRESETS_UPDATED.split('-').reverse().join('/')})`}>{ready.map(opt)}</optgroup>}
    </>
  )
}
