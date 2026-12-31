declare const __DIGITAL__: boolean | undefined
/**
 * Jogar com cartas digitais (deck virtual, robô, treinos, aulas, desafios, selado, destaques).
 * Desligado no site desde 30/12/2026, a pedido do Felipe, por causa dos direitos autorais: o app é só para cartas físicas.
 * Só o build de teste liga (`VITE_DIGITAL=1`). Escreva sempre `DIGITAL_ON && …` ou `DIGITAL_ON ? … : …` direto no lugar,
 * porque é assim que o código desligado fica fora do que é publicado.
 */
export const DIGITAL_ON: boolean = typeof __DIGITAL__ !== 'undefined' && __DIGITAL__
