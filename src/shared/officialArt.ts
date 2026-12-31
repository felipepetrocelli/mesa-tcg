/**
 * Mostrar imagem e texto oficiais das cartas de One Piece (Bandai).
 * O Felipe tirou em 30/12/2026 (a Bandai não deixa reproduzir sem autorização) e pediu de volta no mesmo dia. O pedido de autorização está com a Bandai.
 * Para tirar de novo, troque por `false`: a carta passa a ser desenhada pelo app (nome, código e números), com um link para a página oficial.
 */
export const OFFICIAL_ART: boolean = true

/** A carta no site oficial, onde estão a imagem e o texto dela. */
export const officialUrl = (id: string) => `https://en.onepiece-cardgame.com/cardlist/?freewords=${encodeURIComponent(id.split('_')[0])}`
