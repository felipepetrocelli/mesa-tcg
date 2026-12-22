import { useSyncExternalStore } from 'react'

const phone = matchMedia('(max-width: 760px)')
const touch = matchMedia('(hover: none)')
const watch = (m: MediaQueryList) => (f: () => void) => {
  m.addEventListener('change', f)
  return () => m.removeEventListener('change', f)
}
const [onPhone, onTouch] = [watch(phone), watch(touch)]

/** Tela estreita (celular em pé). */
export const usePhone = () => useSyncExternalStore(onPhone, () => phone.matches)
/** Tela de toque, sem mouse: os textos falam em tocar, não em clicar. */
export const useTouch = () => useSyncExternalStore(onTouch, () => touch.matches)
