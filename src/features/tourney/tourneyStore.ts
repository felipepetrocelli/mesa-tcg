/**
 * Onde o torneio fica guardado: um JSON pequeno no servidor (Durable Object com controle de versão)
 * ou, no arquivo local, neste navegador. E a partida do torneio que está sendo jogada nesta aba.
 */
import { seriesDone, type Series } from '../../../shared/series'
import { BASE, loadSession } from '../account/account'
import { clientId, reportGames, setResult, type Tourney } from './tourney'

// ---------- Armazenamento ----------

export const tourneyOnline = BASE !== null
const LOCAL_KEY = 'mesa.tourney.local.'
const LIST_KEY = 'mesa.tourneys'

export type Stored = { v: number; data: Tourney }

export function myTourneys(): { code: string; name: string }[] {
  try {
    return JSON.parse(localStorage.getItem(LIST_KEY) ?? '[]')
  } catch {
    return []
  }
}
export function rememberTourney(code: string, name: string) {
  const list = myTourneys().filter((x) => x.code !== code)
  list.unshift({ code, name })
  localStorage.setItem(LIST_KEY, JSON.stringify(list.slice(0, 20)))
}
export function forgetTourney(code: string) {
  localStorage.setItem(LIST_KEY, JSON.stringify(myTourneys().filter((x) => x.code !== code)))
}

async function call(path: string, init?: RequestInit): Promise<Response> {
  const token = loadSession()?.token
  return fetch(`${BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-cid': clientId(), ...(token && { authorization: `Bearer ${token}` }) } })
}

export async function createRemote(t: Tourney): Promise<string> {
  if (BASE === null) {
    const code = 'L' + Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0')
    localStorage.setItem(LOCAL_KEY + code, JSON.stringify({ v: 1, data: t }))
    return code
  }
  const r = await call('/api/tourney', { method: 'POST', body: JSON.stringify(t) })
  const d = (await r.json().catch(() => ({}))) as { code?: string; error?: string }
  if (!r.ok || !d.code) throw new Error(d.error ?? `erro ${r.status}`)
  return d.code
}

export async function loadRemote(code: string): Promise<Stored> {
  if (code.startsWith('L') || BASE === null) {
    const raw = localStorage.getItem(LOCAL_KEY + code)
    if (!raw) throw new Error(BASE === null ? 'Esse torneio não está neste navegador. Torneios com amigos funcionam no site publicado.' : 'Torneio não encontrado.')
    return JSON.parse(raw)
  }
  const r = await call(`/api/tourney/${encodeURIComponent(code)}`)
  const d = (await r.json().catch(() => ({}))) as Stored & { error?: string }
  if (!r.ok) throw new Error(d.error ?? `erro ${r.status}`)
  return d
}

/** Aplica uma mudança com controle de versão (tenta de novo se outro jogador mudou antes). */
export async function updateRemote(code: string, fn: (t: Tourney) => Tourney): Promise<Stored> {
  for (let i = 0; i < 4; i++) {
    const cur = await loadRemote(code)
    const data = fn(cur.data)
    const next = { v: cur.v + 1, data }
    if (code.startsWith('L') || BASE === null) {
      localStorage.setItem(LOCAL_KEY + code, JSON.stringify(next))
      return next
    }
    const r = await call(`/api/tourney/${encodeURIComponent(code)}`, { method: 'PUT', body: JSON.stringify({ v: cur.v, data }) })
    if (r.status === 409) continue
    const d = (await r.json().catch(() => ({}))) as Stored & { error?: string }
    if (!r.ok) throw new Error(d.error ?? `erro ${r.status}`)
    return d
  }
  throw new Error('Muitas mudanças ao mesmo tempo. Tente de novo.')
}

// ---------- Partida do torneio em andamento (para mandar o resultado sozinho no fim) ----------

const CUR_KEY = 'mesa.tmatch'
export type CurMatch = { code: string; r: number; m: number; room: string; me: number; /** Melhor de 3: jogos que a chave já tem. */ g?: [number, number] }
export const setCurMatch = (c: CurMatch | null) => (c ? sessionStorage.setItem(CUR_KEY, JSON.stringify(c)) : sessionStorage.removeItem(CUR_KEY))
export function curMatch(): CurMatch | null {
  try {
    return JSON.parse(sessionStorage.getItem(CUR_KEY) ?? 'null')
  } catch {
    return null
  }
}

/** No fim de uma partida online, registra o resultado no torneio (se a sala for de um torneio). */
export async function reportFromRoom(roomCode: string, won: boolean, series: Series) {
  const c = curMatch()
  if (!c || c.room !== roomCode) return null
  const st = await updateRemote(c.code, (t) => {
    const m = t.rounds[c.r]?.[c.m]
    if (!m || m.b === null || m.w !== null) return t
    // Quem cria a sala é sempre o jogador "a" da mesa.
    if (t.best === 3) return reportGames(t, c.r, c.m, series.w)
    const other = m.a === c.me ? m.b : m.a
    return setResult(t, c.r, c.m, won ? c.me : other)
  })
  if (seriesDone(series)) setCurMatch(null)
  return st.data
}
