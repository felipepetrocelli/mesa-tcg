/** Rolagem suave, menos para quem pediu menos movimento no aparelho. */
export const SMOOTH: ScrollBehavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
