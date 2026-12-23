import { Icon } from '../../shared/Icon'
import type { Card } from '../decks/cards'
import { CardChoice, cardByName } from './CardChoice'

/** Efeito do oponente em que você escolhe uma opção ("Your opponent chooses one"). */
export function ChoicePrompt({ title, src, options, onPick, byId }: { title: string; src?: string; options: string[]; onPick: (i: number) => void; byId?: Map<string, Card> }) {
  const card = cardByName(byId, src)
  return (
    <CardChoice id="opcao" cardId={card?.id} card={card} title={<><Icon name="help" size={16} /> {title}</>} sub={`Efeito do oponente${src ? ` (${src})` : ''}. Você escolhe uma.`}>
      {options.map((o, i) => (
        <button key={i} className={i === 0 ? 'primary' : ''} onClick={() => onPick(i)}>
          {o}
        </button>
      ))}
    </CardChoice>
  )
}
