import { useSyncExternalStore } from 'react'

const phone = matchMedia('(max-width: 760px)')
const compact = matchMedia('(max-width: 900px), (max-height: 560px)')
const touch = matchMedia('(hover: none)')
const watch = (m: MediaQueryList) => (f: () => void) => {
  m.addEventListener('change', f)
  return () => m.removeEventListener('change', f)
}
const [onPhone, onCompact, onTouch] = [watch(phone), watch(compact), watch(touch)]

/** Tela estreita (celular em pé). */
export const usePhone = () => useSyncExternalStore(onPhone, () => phone.matches)
/** Celular em pé ou deitado: a mesma medida do CSS da mesa. */
export const useCompact = () => useSyncExternalStore(onCompact, () => compact.matches)
/** Tela de toque, sem mouse: os textos falam em tocar, não em clicar. */
export const useTouch = () => useSyncExternalStore(onTouch, () => touch.matches)
