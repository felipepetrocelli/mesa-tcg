/**
 * Página da carta na Liga One Piece, onde o jogador vê o preço em reais nas lojas.
 * É só um link: o app não lê nem guarda preço de lá (o site bloqueia acesso automático e ainda
 * não temos autorização). Lá a carta se chama "Nome (CÓDIGO)".
 */
export function priceUrl(id: string, name?: string): string {
  const code = id.split('_')[0]
  const q = new URLSearchParams({ view: 'cards/card', card: name ? `${name} (${code})` : code })
  return `https://www.ligaonepiece.com.br/?${q}`
}
