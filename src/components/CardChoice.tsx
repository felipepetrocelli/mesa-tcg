import type { Card } from '../lib/cards'
import { CardImg } from './CardImg'
import { Movable } from './Movable'

/**
 * Janela flutuante de escolha de efeito: imagem da carta à esquerda, o que ela faz e os botões à direita.
 * Usada no [Trigger] e nas outras escolhas (opção do oponente, descarte, ficar em campo).
 * O jogador arrasta para onde quiser; a posição fica guardada (por id).
 */
export function CardChoice({ id, cardId, card, title, text, sub, children, className }: { id: string; cardId?: string; card?: Card; title: React.ReactNode; text?: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Movable id={`escolha-${id}`} className={`card-choice ${className ?? ''}`}>
      {cardId && (
        <span className="cc-card" data-card-id={cardId}>
          <CardImg id={cardId} alt={card?.name ?? cardId} card={card} className="cc-img" />
        </span>
      )}
      <div className="cc-body">
        <strong className="cc-title">{title}</strong>
        {sub && <div className="muted small">{sub}</div>}
        {text && <div className="cc-text">{text}</div>}
        <div className="cc-actions">{children}</div>
      </div>
    </Movable>
  )
}

/** Procura a carta pelo nome (os efeitos guardam o nome da carta de origem). */
export function cardByName(byId: Map<string, Card> | undefined, name?: string): Card | undefined {
  if (!byId || !name) return undefined
  for (const c of byId.values()) if (c.name === name) return c
  return undefined
}
