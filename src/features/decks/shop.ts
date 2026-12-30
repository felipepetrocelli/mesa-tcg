import { gameOfCard } from '../../../shared/games'
import { cardPrice, type Card } from './cards'

/**
 * Busca da carta na Liga One Piece, onde o jogador vê o preço em reais nas lojas.
 * É só um link: o app não lê nem guarda preço de lá (o site bloqueia acesso automático e ainda
 * não temos autorização). A busca vai só pelo código: lá o nome é escrito de outro jeito
 * ("Nico Robin (016)"), e com ele muitas cartas não aparecem. O código mostra todas as artes.
 * Nos outros jogos o endereço vem de `GameData.price` (null = sem preço).
 */
export function priceUrl(id: string, card?: Card): string | null {
  if (gameOfCard(id) !== 'onepiece') return cardPrice(card)?.url ?? null
  const q = new URLSearchParams({ view: 'cards/search', card: id.split('_')[0], tipo: '1' })
  return `https://www.ligaonepiece.com.br/?${q}`
}
/** Nome do site do preço, para o texto do botão. */
export const priceSite = (id: string, card?: Card): string => (gameOfCard(id) === 'onepiece' ? 'Liga One Piece' : (cardPrice(card)?.name ?? ''))
