/** Regras de validação compartilhadas pelas rotas. */
export const normUser = (u: unknown) => (typeof u === 'string' ? u.trim().toLowerCase() : '')
export const USER_RE = /^[a-z0-9._-]{3,24}$/
export const cleanCode = (s: unknown, max: number) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, max)
export const cleanId = (s: unknown) => String(s ?? '').replace(/[^a-z0-9]/gi, '')
// Sem letras e números que se confundem (0/O, 1/I).
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
/** Código de 6 letras para ligas e desafios. */
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ABC[b % ABC.length]).join('')
