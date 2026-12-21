/** Utilidades de criptografia (Web Crypto, roda no Worker e no Node). */
export const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf as ArrayBuffer)))
export const randomB64 = (n: number) =>
  b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g, (c) => (c === '+' ? '-' : c === '/' ? '_' : ''))

export async function hashPass(pass: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256)
  return b64(bits)
}
/** Compara em tempo constante (evita descobrir a senha pelo tempo de resposta). */
export function sameStr(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
