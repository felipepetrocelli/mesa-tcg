import type { Deck } from './decks'

/**
 * Conta para guardar os decks na nuvem (API do próprio site, em worker/index.ts).
 * Aberto como arquivo local, usa o site publicado definido em VITE_API_BASE.
 */
export const BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? (location.protocol === 'file:' ? null : '')
const KEY = 'mesa.account.v1'

export type Session = { user: string; token: string }

export const accountAvailable = BASE !== null

export function loadSession(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
}
function storeSession(s: Session | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s))
  else localStorage.removeItem(KEY)
}

/**
 * Volta do login com rede social: o servidor manda para "/#login=<token>&user=<nome>"
 * (ou "#loginerro=<mensagem>"). Guarda a sessão e limpa o endereço antes do app ler a conta.
 */
export let socialLoginError: string | null = null
function takeSocialLogin() {
  if (typeof location === 'undefined' || !/^#login(erro)?=/.test(location.hash)) return
  const h = new URLSearchParams(location.hash.slice(1))
  const token = h.get('login')
  const user = h.get('user')
  if (token && user) storeSession({ user, token })
  else socialLoginError = h.get('loginerro')
  history.replaceState(null, '', location.pathname + location.search)
}
takeSocialLogin()

/** Redes sociais ligadas no servidor (o botão só aparece se estiver configurada). */
export async function socialProviders(): Promise<Record<string, boolean>> {
  if (BASE === null) return {}
  return call<Record<string, boolean>>('/api/oauth/providers').catch(() => ({}))
}
export const socialLoginUrl = (provider: string) => `${BASE ?? ''}/api/oauth/${provider}/start?back=${encodeURIComponent(location.pathname)}`

export class AuthError extends Error {}

export async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  if (BASE === null) throw new Error('Login só funciona no site publicado.')
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (init.token) headers.authorization = `Bearer ${init.token}`
  let r: Response
  try {
    r = await fetch(`${BASE}${path}`, { ...init, headers })
  } catch {
    throw new Error('Sem conexão com o servidor.')
  }
  const data = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (r.status === 401 && init.token) throw new AuthError(data.error ?? 'Sessão expirada.')
  if (!r.ok) throw new Error(data.error ?? `Erro ${r.status}`)
  return data
}

export async function signIn(user: string, pass: string, create: boolean): Promise<Session> {
  const s = await call<Session>(create ? '/api/register' : '/api/login', { method: 'POST', body: JSON.stringify({ user, pass }) })
  storeSession(s)
  return s
}

export async function signOut(s: Session) {
  storeSession(null)
  await call('/api/logout', { method: 'POST', token: s.token }).catch(() => {})
}

export function forgetSession() {
  storeSession(null)
}

export async function fetchCloudDecks(s: Session): Promise<Deck[]> {
  const r = await call<{ decks: Deck[] }>('/api/decks', { token: s.token })
  return r.decks
}

export async function pushCloudDecks(s: Session, decks: Deck[]) {
  await call('/api/decks', { method: 'PUT', token: s.token, body: JSON.stringify({ decks }) })
}

/** Junta decks locais e da nuvem: mesmo nome fica a versão mais nova. */
export function mergeDecks(local: Deck[], cloud: Deck[]): Deck[] {
  const by = new Map<string, Deck>()
  for (const d of [...cloud, ...local]) {
    const k = d.name.trim().toLowerCase()
    const cur = by.get(k)
    if (!cur || d.updated > cur.updated) by.set(k, d)
  }
  return [...by.values()].sort((a, b) => b.updated - a.updated)
}

export type MatchRow = { at: number; won: boolean; quick: boolean; opp: string; leader: string; oppLeader: string; deck: string; turns: number }
export type Profile = { user: string; points: number; wins: number; losses: number; rankedWins: number; rankedLosses: number; recent: MatchRow[]; season?: string; sPoints?: number; sWins?: number; sLosses?: number; leaders?: Record<string, { w: number; l: number }> }
export type Champ = { season: string; top: RankRow[] }
export type RankResp = { list: RankRow[]; season: string; current: string; champions: Champ[] }
export type RankRow = { user: string; points: number; wins: number; losses: number }

/** Partida online terminada com login: entra no perfil (e no ranking, se foi partida rápida). */
export async function reportResult(s: Session, row: Omit<MatchRow, 'at'>): Promise<Profile> {
  return call<Profile>('/api/result', { method: 'POST', token: s.token, body: JSON.stringify(row) })
}
export async function fetchRanking(season?: string): Promise<RankResp> {
  const r = await call<Partial<RankResp> & { list: RankRow[] }>(`/api/ranking${season ? `?season=${encodeURIComponent(season)}` : ''}`)
  return { list: r.list, season: r.season ?? 'all', current: r.current ?? '', champions: r.champions ?? [] }
}
export async function fetchProfile(user: string): Promise<Profile> {
  return call<Profile>(`/api/profile?u=${encodeURIComponent(user)}`)
}
