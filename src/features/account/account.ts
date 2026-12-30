import type { GameId } from '../../../shared/games'
import { GAME } from '../../games/current'
import type { PlayerPage } from '../../../shared/player'
import type { Suspension } from '../../../shared/reports'
import type { Deck } from '../decks/decks'
import { joinVersions } from '../decks/versions'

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

/** `recovery`: código de recuperação novo, mostrado uma única vez e nunca guardado no navegador. */
export type SignInResult = { session: Session; recovery?: string }

async function enter(path: string, data: Record<string, string>): Promise<SignInResult> {
  const { user, token, recovery } = await call<Session & { recovery?: string }>(path, { method: 'POST', body: JSON.stringify(data) })
  const session = { user, token }
  storeSession(session)
  return { session, recovery }
}
export const signIn = (user: string, pass: string, create: boolean) => enter(create ? '/api/register' : '/api/login', { user, pass })
/** Esqueci a senha: entra com uma senha nova usando o código de recuperação. */
export const resetPassword = (user: string, code: string, pass: string) => enter('/api/reset', { user, code, pass })

/** `recovery`: já tem código de recuperação (contas antigas e as do Google começam sem). `social`: entra por rede social, sem senha. */
export type AccountInfo = { admin?: boolean; recovery?: boolean; social?: boolean; /** Suspensa por quem cuida do app: não joga na Partida rápida nem alcança outros jogadores. */ suspended?: Suspension | null }
export const accountInfo = (s: Session) => call<AccountInfo>('/api/me', { token: s.token })
export const newRecovery = async (s: Session) => (await call<{ recovery: string }>('/api/recovery', { method: 'POST', token: s.token })).recovery

export async function signOut(s: Session) {
  storeSession(null)
  await call('/api/logout', { method: 'POST', token: s.token }).catch(() => {})
}

/** Apaga a conta e tudo o que o servidor guarda dela. Os decks deste navegador ficam. */
export async function deleteAccount(s: Session, confirm: string, pass: string) {
  await call('/api/me/delete', { method: 'POST', token: s.token, body: JSON.stringify({ confirm, pass }) })
  storeSession(null)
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

/** Junta decks locais e da nuvem: mesmo nome fica o mais novo, com as versões e os placares dos dois. */
export function mergeDecks(local: Deck[], cloud: Deck[]): Deck[] {
  const by = new Map<string, Deck>()
  for (const d of [...cloud, ...local]) {
    const k = d.name.trim().toLowerCase()
    const cur = by.get(k)
    by.set(k, !cur ? d : d.updated > cur.updated ? joinVersions(d, cur) : joinVersions(cur, d))
  }
  return [...by.values()].sort((a, b) => b.updated - a.updated)
}

export type MatchRow = { at: number; won: boolean; quick: boolean; opp: string; leader: string; oppLeader: string; deck: string; turns: number; /** Só quando não é One Piece. */ game?: GameId }
export type Profile = { user: string; points: number; wins: number; losses: number; rankedWins: number; rankedLosses: number; recent: MatchRow[]; season?: string; sPoints?: number; sWins?: number; sLosses?: number; leaders?: Record<string, { w: number; l: number }>; medals?: string[]; /** Ligas em que a derrota acabou de contar (só na resposta de quem perdeu). */ leagues?: string[]; /** O mesmo para os grupos. */ groups?: string[]; /** Pontos dos outros jogos: os da raiz são só do One Piece (vitórias e derrotas, de todos). */ games?: Partial<Record<GameId, Pick<Profile, 'points' | 'wins' | 'losses' | 'rankedWins' | 'rankedLosses' | 'season' | 'sPoints' | 'sWins' | 'sLosses'>>> }
export type Champ = { season: string; top: RankRow[] }
export type RankResp = { list: RankRow[]; season: string; current: string; champions: Champ[] }
export type RankRow = { user: string; points: number; wins: number; losses: number }

/** Placar contra um amigo e as últimas partidas da dupla, do meu ponto de vista. */
export type Versus = { wins: number; losses: number; recent: { at: number; won: boolean; leader: string; oppLeader: string; turns: number }[] }

/** Partida rápida que vale ranking: open = falta o resultado do oponente; counted = valeu pontos; void = os dois não concordaram. */
export type RankedState = 'open' | 'counted' | 'void'
export type PendingAsk = { id: string; opp: string; at: number }
export type PendingResults = { ask: PendingAsk[]; mine: (PendingAsk & { state: RankedState })[] }
/** `ask` = o oponente disse que venceu e espera a minha resposta; `mine` = as que eu já mandei. */
export async function fetchPending(s: Session): Promise<PendingResults> {
  const r = await call<Partial<PendingResults>>('/api/result/pending', { token: s.token })
  return { ask: r.ask ?? [], mine: r.mine ?? [] }
}
export const answerResult = (s: Session, id: string, lost: boolean) => call<Profile>('/api/result/confirm', { method: 'POST', token: s.token, body: JSON.stringify({ id, lost }) })

/**
 * Partida online terminada com login: entra no perfil. `code` = sala: se a partida rápida juntou duas contas nela, o servidor
 * espera o resultado dos dois e devolve `ranked`. `vs` = conta do oponente, para o placar entre amigos.
 */
export type Reported = Profile & { ranked?: { state: RankedState; id: string } }
export async function reportResult(s: Session, row: Omit<MatchRow, 'at' | 'quick'> & { vs?: string; code?: string; /** Fim de uma melhor de 3: jogos que o perdedor venceu. */ bo3?: number }): Promise<Reported> {
  return call<Reported>('/api/result', { method: 'POST', keepalive: true, token: s.token, body: JSON.stringify(row) })
}
export async function fetchRanking(season?: string): Promise<RankResp> {
  const r = await call<Partial<RankResp> & { list: RankRow[] }>(`/api/ranking?game=${GAME}${season ? `&season=${encodeURIComponent(season)}` : ''}`)
  return { list: r.list, season: r.season ?? 'all', current: r.current ?? '', champions: r.champions ?? [] }
}
export const fetchPlayer = (user: string) => call<PlayerPage>(`/api/player?u=${encodeURIComponent(user)}`)
export async function fetchProfile(user: string): Promise<Profile> {
  return call<Profile>(`/api/profile?u=${encodeURIComponent(user)}`)
}
