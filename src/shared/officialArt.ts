import { OFFICIAL_ART, gameOfCard, type GameId } from '../../shared/games'

/** O app mostra as imagens deste jogo? As chaves ficam em `OFFICIAL_ART` (shared/games.ts). */
export const showsArt = (game: GameId) => OFFICIAL_ART[game] ?? true

/** As fotos levam a marca SAMPLE por cima (pedido do Felipe), menos em Magic e Riftbound, por regra das fontes. A câmera compara com a foto sem a marca. */
export const hasSample = (id: string) => OFFICIAL_ART[gameOfCard(id) ?? 'onepiece'] !== undefined

/** A marca, do tamanho de uma carta. */
export const SAMPLE = new URL('../assets/look/sample.svg', import.meta.url).href

/** A carta no site oficial, onde estão a imagem e o texto dela. */
export const officialUrl = (id: string) => `https://en.onepiece-cardgame.com/cardlist/?freewords=${encodeURIComponent(id.split('_')[0])}`
