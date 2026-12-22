import type { Card } from '../decks/cards'
import { CardChoice, cardByName } from './CardChoice'

/** Efeito do oponente em que você escolhe uma opção ("Your opponent chooses one"). */
export function ChoicePrompt({ title, src, options, onPick, byId }: { title: string; src?: string; options: string[]; onPick: (i: number) => void; byId?: Map<string, Card> }) {
  const card = cardByName(byId, src)
  return (
    <CardChoice id="opcao" cardId={card?.id} card={card} title={<>🤔 {title}</>} sub={`Efeito do oponente${src ? ` (${src})` : ''}. Você escolhe uma.`}>
      {options.map((o, i) => (
        <button key={i} className={i === 0 ? 'primary' : ''} onClick={() => onPick(i)}>
          {o}
        </button>
      ))}
    </CardChoice>
  )
}
/** Robô escolhendo entre "o oponente compra N" (0) e "eu descarto K" (1): descarta se tiver mão de sobra. */
export const botChoosesTrash = (handSize: number, k: number) => handSize - k >= 3
