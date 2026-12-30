import { ONE_PIECE } from '../../games/current'
import { PRESETS_UPDATED } from '../../data/presetDecks'
import { deckSize, isMine, type Deck } from './decks'
import { DIGITAL_ON } from '../../shared/digital'

/** Opções de um <select> de decks: os do jogador e, separados, o selado e os decks prontos. O valor é o índice na lista. */
export function DeckOptions({ decks }: { decks: Deck[] }) {
  const mine = decks.map((d, i) => [d, i] as const).filter(([d]) => isMine(d))
  const sealed = decks.map((d, i) => [d, i] as const).filter(([d]) => d.sealed)
  const ready = decks.map((d, i) => [d, i] as const).filter(([d]) => d.preset && ONE_PIECE)
  const opt = ([d, i]: readonly [Deck, number]) => (
    <option key={i} value={i}>
      {d.name} ({deckSize(d)} cartas)
    </option>
  )
  return (
    <>
      {mine.length > 0 && <optgroup label="Meus decks">{mine.map(opt)}</optgroup>}
      {DIGITAL_ON && sealed.length > 0 && <optgroup label="Modo selado">{sealed.map(opt)}</optgroup>}
      {ready.length > 0 && <optgroup label={`Decks prontos (meta de ${PRESETS_UPDATED.split('-').reverse().join('/')})`}>{ready.map(opt)}</optgroup>}
    </>
  )
}
