import type { TradeCard, TradeFriend } from '../../../shared/trades'
import { tr } from '../../i18n'

/** Cartas escolhidas para a mensagem: quantas cópias de cada. */
export type Picked = Record<string, number>

/** Cada clique pede mais uma cópia; depois da última que sobra, tira a carta da mensagem. */
export function toggleCard(p: Picked, c: TradeCard): Picked {
  const n = (p[c.id] ?? 0) + 1
  const { [c.id]: _, ...rest } = p
  return n > c.n ? rest : { ...rest, [c.id]: n }
}

const forDeck = (l: TradeCard[]) => l.filter((c) => c.need > 0).length
/** Primeiro quem tem mais cartas que faltam para um deck seu; depois, quem tem algo para os dois lados. */
export const sortFriends = (l: TradeFriend[]): TradeFriend[] =>
  [...l].sort(
    (a, b) =>
      forDeck(b.get) - forDeck(a.get) ||
      Number(b.get.length > 0 && b.give.length > 0) - Number(a.get.length > 0 && a.give.length > 0) ||
      b.get.length + b.give.length - (a.get.length + a.give.length) ||
      a.user.localeCompare(b.user),
  )

/** Mensagem pronta para mandar ao amigo (WhatsApp, Discord…). Vazia enquanto nada foi escolhido. */
export function tradeMessage(to: string, get: Picked, give: Picked, byId: Map<string, { name: string }>): string {
  const list = (p: Picked) => Object.entries(p).map(([id, n]) => `${n}x ${byId.get(id)?.name ?? ''} (${id})`.replace('  ', ' ')).join(', ')
  const want = list(get)
  const offer = list(give)
  if (!want && !offer) return ''
  return [
    tr(`Oi, ${to}! Vamos trocar cartas?`),
    want && tr(`Queria de você: ${want}.`),
    offer && tr(`Tenho repetida para você: ${offer}.`),
  ]
    .filter(Boolean)
    .join('\n')
}
