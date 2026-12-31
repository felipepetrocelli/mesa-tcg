import { DIGITAL_ON } from './digital'

/**
 * Mostrar imagem e texto oficiais das cartas (Bandai).
 * Desligado no site desde 30/12/2026, por escolha do Felipe: a Bandai não deixa reproduzir sem autorização, e o pedido foi feito a ela.
 * Desligado, a carta é desenhada pelo app (nome, código e números) com um link para a página oficial.
 * Se a Bandai autorizar, troque por `true`. O build de teste do jogo digital antigo liga porque depende dos textos.
 * A câmera ainda compara o vídeo com as fotos das cartas novas (useRecognition), sem mostrar nenhuma na tela.
 */
export const OFFICIAL_ART: boolean = DIGITAL_ON

/** A carta no site oficial, onde estão a imagem e o texto dela. */
export const officialUrl = (id: string) => `https://en.onepiece-cardgame.com/cardlist/?freewords=${encodeURIComponent(id.split('_')[0])}`
