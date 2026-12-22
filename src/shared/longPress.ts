/** Tempo segurando parado para valer como "segurar", e quanto o dedo pode tremer. */
const PRESS_MS = 500
const SLOP = 10

/**
 * O Safari do iPhone/iPad não dispara "contextmenu" quando se segura o dedo (os outros navegadores disparam).
 * Ligado só nesses aparelhos (main.tsx): aqui o app dispara o evento por ele. É o que abre a carta grande, apaga um marcador do vídeo e tira uma carta do deck.
 */
export function enableLongPress() {
  let timer = 0
  let used = false
  let x = 0
  let y = 0
  const clear = () => window.clearTimeout(timer)
  window.addEventListener(
    'touchstart',
    (e) => {
      clear()
      used = false
      const el = e.target as Element | null
      if (e.touches.length !== 1 || !el) return
      x = e.touches[0].clientX
      y = e.touches[0].clientY
      timer = window.setTimeout(() => {
        if (!el.isConnected) return
        used = !el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 2 }))
      }, PRESS_MS)
    },
    { capture: true, passive: true },
  )
  window.addEventListener(
    'touchmove',
    (e) => {
      const t = e.touches[0]
      if (t && Math.hypot(t.clientX - x, t.clientY - y) > SLOP) clear()
    },
    { capture: true, passive: true },
  )
  window.addEventListener(
    'touchend',
    (e) => {
      clear()
      // Segurar já fez alguma coisa: soltar o dedo não conta como toque na carta.
      if (used && e.cancelable) e.preventDefault()
      used = false
    },
    { capture: true, passive: false },
  )
  window.addEventListener('touchcancel', clear, true)
  // Se um dia o Safari passar a disparar o evento sozinho, vale o dele.
  window.addEventListener('contextmenu', (e) => e.isTrusted && clear(), true)
}
