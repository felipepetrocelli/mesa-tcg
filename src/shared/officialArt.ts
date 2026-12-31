import { gameOfCard } from '../../shared/games'

/**
 * Mostrar imagem e texto oficiais das cartas de One Piece (Bandai).
 * O Felipe tirou em 30/12/2026 (a Bandai não deixa reproduzir sem autorização) e pediu de volta no mesmo dia. O pedido de autorização está com a Bandai.
 * Para tirar de novo, troque por `false`: a carta passa a ser desenhada pelo app (nome, código e números), com um link para a página oficial.
 */
export const OFFICIAL_ART: boolean = true

/** As fotos de One Piece levam a marca SAMPLE por cima, como no site oficial (pedido do Felipe). A câmera compara com a foto sem a marca. */
export const hasSample = (id: string) => gameOfCard(id) === 'onepiece'

/** A marca, do tamanho de uma carta. */
export const SAMPLE = new URL('../assets/look/sample.svg', import.meta.url).href

/** A carta no site oficial, onde estão a imagem e o texto dela. */
export const officialUrl = (id: string) => `https://en.onepiece-cardgame.com/cardlist/?freewords=${encodeURIComponent(id.split('_')[0])}`
