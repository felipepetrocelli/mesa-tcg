/**
 * Confere se um pedido veio mesmo do GitHub Actions deste repositório, no `main`.
 * O GitHub assina um token de poucos minutos para cada execução (OIDC), então não existe senha para guardar nem para vazar.
 */
const ISSUER = 'https://token.actions.githubusercontent.com'
const REPO = 'felipepetrocelli/mesa-tcg'
export const AUDIENCE = 'playmat-live'

const bytes = (b64u: string) => Uint8Array.from(atob(b64u.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const parse = (b64u: string) => JSON.parse(new TextDecoder().decode(bytes(b64u))) as Record<string, unknown>

export async function fromMainWorkflow(token: string): Promise<boolean> {
  try {
    const [head, claims, sig, extra] = token.split('.')
    if (!sig || extra !== undefined) return false
    const { alg, kid } = parse(head)
    const c = parse(claims)
    const now = Date.now() / 1000
    // Confere o que é barato antes de buscar as chaves do GitHub.
    if (alg !== 'RS256' || c.iss !== ISSUER || c.aud !== AUDIENCE || c.repository !== REPO || c.ref !== 'refs/heads/main') return false
    if (!(Number(c.exp) > now) || Number(c.nbf ?? 0) > now + 60) return false
    const r = await fetch(`${ISSUER}/.well-known/jwks`)
    if (!r.ok) return false
    const jwk = ((await r.json()) as { keys: (JsonWebKey & { kid?: string })[] }).keys.find((k) => k.kid === kid)
    if (!jwk) return false
    const alg256 = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, alg256, false, ['verify'])
    return await crypto.subtle.verify(alg256, key, bytes(sig), new TextEncoder().encode(`${head}.${claims}`))
  } catch {
    return false
  }
}
