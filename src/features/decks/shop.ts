/**
 * Busca da carta na Liga One Piece, onde o jogador vê o preço em reais nas lojas.
 * É só um link: o app não lê nem guarda preço de lá (o site bloqueia acesso automático e ainda
 * não temos autorização). A busca vai só pelo código: lá o nome é escrito de outro jeito
 * ("Nico Robin (016)"), e com ele muitas cartas não aparecem. O código mostra todas as artes.
 */
export function priceUrl(id: string): string {
  const q = new URLSearchParams({ view: 'cards/search', card: id.split('_')[0], tipo: '1' })
  return `https://www.ligaonepiece.com.br/?${q}`
}
