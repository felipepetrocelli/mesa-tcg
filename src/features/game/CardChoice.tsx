import type { Card } from '../decks/cards'
import { CardImg } from '../../shared/CardImg'
import { Movable } from '../../shared/Movable'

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

/**
 * Fila de janelas: só a primeira da fila aparece; as outras ficam montadas mas escondidas
 * (assim não perdem o que já foi escolhido, como um bloqueador na defesa).
 */
export function Queued({ show, children }: { show: boolean; children: React.ReactNode }) {
  return <div className="queued" style={{ display: show ? 'contents' : 'none' }}>{children}</div>
}

/** Qual janela de escolha aparece agora: a primeira da lista que estiver aberta. */
export function frontOf<K extends string>(order: [K, unknown][]): K | null {
  for (const [k, v] of order) if (v) return k
  return null
}
