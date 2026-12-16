/** Arrastar cartas com o dedo (celular/tablet): o navegador não faz arrastar-e-soltar HTML5 no toque, então usamos um polyfill.
 * Segurar ~0,25 s inicia o arraste; um toque rápido continua rolando a tela normalmente. */
import { polyfill } from 'mobile-drag-drop'
import { scrollBehaviourDragImageTranslateOverride } from 'mobile-drag-drop/scroll-behaviour'
import 'mobile-drag-drop/default.css'

export function enableTouchDrag() {
  if (typeof window === 'undefined' || !('ontouchstart' in window || navigator.maxTouchPoints > 0)) return
  polyfill({ holdToDrag: 250, dragImageTranslateOverride: scrollBehaviourDragImageTranslateOverride })
  // iOS: sem isso o arraste rola a página em vez de mover a carta.
  window.addEventListener('touchmove', () => {}, { passive: false })
  // O polyfill segue a regra do HTML5: só vira alvo quem cancela o dragenter. As zonas aceitam ou não no dragover.
  document.addEventListener('dragenter', (e) => e.preventDefault())
}
