/**
 * Login com rede social (OAuth 2.0 / OpenID Connect, fluxo "authorization code").
 * Hoje: Google. Para ligar, crie as credenciais no Google Cloud e guarde como segredos do Worker:
 *   GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET (veja docs/login-social.md).
 * Novos provedores entram aqui com o mesmo formato.
 */
import type { Env } from '../core/env.ts'

export type SocialProfile = { sub: string; email?: string; name?: string }
export type Provider = {
  id: string
  enabled(env: Env): boolean
  authUrl(env: Env, redirectUri: string, state: string): string
  /** Troca o código pelo perfil da pessoa (chamada servidor → provedor, com o segredo). */
  profile(env: Env, code: string, redirectUri: string): Promise<SocialProfile>
}

const b64urlJson = (part: string) => JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='))) as Record<string, unknown>

export const google: Provider = {
  id: 'google',
  enabled: (env) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  authUrl: (env, redirectUri, state) =>
    'https://accounts.google.com/o/oauth2/v2/auth?' +
    new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID ?? '', redirect_uri: redirectUri, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' }),
  async profile(env, code, redirectUri) {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID ?? '', client_secret: env.GOOGLE_CLIENT_SECRET ?? '', redirect_uri: redirectUri, grant_type: 'authorization_code' }),
    })
    const t = (await r.json().catch(() => ({}))) as { id_token?: string }
    if (!r.ok || !t.id_token) throw new Error('O Google não confirmou o login.')
    // O id_token veio direto do Google (HTTPS + segredo do app), então dá para ler sem checar a assinatura.
    const p = b64urlJson(t.id_token.split('.')[1] ?? '')
    if (p.aud !== env.GOOGLE_CLIENT_ID || typeof p.sub !== 'string') throw new Error('Resposta do Google inválida.')
    return { sub: p.sub, email: p.email_verified ? String(p.email ?? '') : undefined, name: typeof p.name === 'string' ? p.name : undefined }
  },
}

export const PROVIDERS: Record<string, Provider> = { google }
