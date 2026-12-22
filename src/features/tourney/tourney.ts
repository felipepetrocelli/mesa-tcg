/**
 * Torneio entre amigos: chaves, rodadas e classificação.
 * O estado inteiro fica num JSON pequeno guardado no servidor (Durable Object com controle de versão)
 * ou, no arquivo local, neste navegador. Toda a lógica roda aqui no app.
 */
import { BASE } from '../account/account'

export type TFormat = 'swiss' | 'rr' | 'ko'
/** Partida: índices dos jogadores; b = null é folga (a vence sozinho); w = índice do vencedor. */
export type TMatch = { a: number; b: number | null; w: number | null }
export type Tourney = {
  name: string
  format: TFormat
  players: string[]
  rounds: TMatch[][]
  maxRounds: number
  created: number
  /** 'lobby': esperando os amigos entrarem (sem rodadas ainda). Sem campo = já começou (torneios antigos). */
  status?: 'lobby' | 'running'
  /** Navegador de quem criou (só ele começa o torneio e tira jogadores da sala). */
  owner?: string
  /** Navegador de cada jogador, na mesma ordem de players (para reconhecer quem volta). */
  pids?: string[]
  /** Robôs que completam o torneio, pelo pid ("bot:…"): deck (null = um deck pronto sorteado a cada partida) e nível. */
  bots?: Record<string, TBot>
  /** Relógio de rodada em minutos (0/ausente = sem relógio) e hora de início de cada rodada. */
  roundMin?: number
  roundStart?: number[]
}

export type TBotLevel = 'easy' | 'normal' | 'hard'
export type TBot = { deck: string | null; level: TBotLevel }
const LEVEL_PT: Record<TBotLevel, string> = { easy: 'Fácil', normal: 'Normal', hard: 'Difícil' }

/** Robô do jogador i (ou undefined se for gente). */
export const botOf = (t: Tourney, i: number | null): TBot | undefined => (i == null ? undefined : t.bots?.[t.pids?.[i] ?? ''])

/** Põe um robô na sala de espera. */
export function addBot(t: Tourney, deck: string | null, level: TBotLevel): Tourney {
  if (t.status !== 'lobby' || t.players.length >= 64) return t
  const pid = 'bot:' + Math.random().toString(36).slice(2, 8)
  const taken = t.players.join('|')
  let k = 1
  while (taken.includes(`🤖 Robô ${k} (`)) k++
  return {
    ...t,
    players: [...t.players, `🤖 Robô ${k} (${LEVEL_PT[level]})`],
    pids: [...(t.pids ?? t.players.map(() => '')), pid],
    bots: { ...(t.bots ?? {}), [pid]: { deck, level } },
  }
}

/** Partidas robô × robô: decididas na hora (o nível mais alto tem mais chance; o difícil ganha ~85% contra o normal, medido em scripts/bot-lab.ts), para o torneio não parar. */
function autoBots(t: Tourney): Tourney {
  const w = (b: TBot) => (b.level === 'hard' ? 11 : b.level === 'normal' ? 2 : 1)
  let cur = t
  for (let guard = 0; guard < 2000; guard++) {
    let hit: { r: number; m: number; a: number; b: number } | null = null
    for (let r = 0; r < cur.rounds.length && !hit; r++)
      for (let m = 0; m < cur.rounds[r].length; m++) {
        const x = cur.rounds[r][m]
        if (x.w === null && x.b !== null && botOf(cur, x.a) && botOf(cur, x.b)) {
          hit = { r, m, a: x.a, b: x.b }
          break
        }
      }
    if (!hit) return cur
    const pa = w(botOf(cur, hit.a)!)
    const pb = w(botOf(cur, hit.b)!)
    cur = setResultRaw(cur, hit.r, hit.m, Math.random() * (pa + pb) < pa ? hit.a : hit.b)
  }
  return cur
}

export const FORMAT_LABEL: Record<TFormat, string> = {
  swiss: 'Suíço',
  rr: 'Todos contra todos',
  ko: 'Mata-mata',
}
export const FORMAT_HELP: Record<TFormat, string> = {
  swiss: 'Cada rodada junta quem tem a mesma pontuação, sem repetir adversário. Bom para muitos jogadores.',
  rr: 'Todo mundo joga contra todo mundo uma vez. Ideal para até 8 jogadores.',
  ko: 'Quem perde sai. O último que sobrar é o campeão.',
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const bye = (a: number): TMatch => ({ a, b: null, w: a })

/** Todos contra todos pelo método do círculo. */
function roundRobin(n: number): TMatch[][] {
  const ids: (number | null)[] = shuffle([...Array(n).keys()])
  if (n % 2) ids.push(null)
  const m = ids.length
  const rounds: TMatch[][] = []
  for (let r = 0; r < m - 1; r++) {
    const round: TMatch[] = []
    for (let i = 0; i < m / 2; i++) {
      const x = ids[i]
      const y = ids[m - 1 - i]
      if (x === null && y === null) continue
      if (x === null) round.push(bye(y!))
      else if (y === null) round.push(bye(x))
      else round.push(r % 2 ? { a: y, b: x, w: null } : { a: x, b: y, w: null })
    }
    rounds.push(round)
    ids.splice(1, 0, ids.pop()!)
  }
  return rounds
}

export function createTourney(name: string, players: string[], format: TFormat): Tourney {
  const n = players.length
  const t: Tourney = { name, format, players, rounds: [], maxRounds: 0, created: Date.now() }
  if (format === 'rr') {
    t.rounds = roundRobin(n)
    t.maxRounds = t.rounds.length
  } else {
    t.maxRounds = Math.max(1, Math.ceil(Math.log2(n)))
    const order = shuffle([...Array(n).keys()])
    const round: TMatch[] = []
    for (let i = 0; i + 1 < order.length; i += 2) round.push({ a: order[i], b: order[i + 1], w: null })
    if (order.length % 2) round.push(bye(order[order.length - 1]))
    t.rounds = [round]
  }
  return t
}

/** Identidade deste navegador nos torneios. */
export function clientId(): string {
  let id = localStorage.getItem('mesa.cid')
  if (!id) {
    id = Math.random().toString(36).slice(2, 12)
    localStorage.setItem('mesa.cid', id)
  }
  return id
}

/** Sala de espera: quem cria entra primeiro; os outros entram pelo link ou código. */
export function newLobby(name: string, format: TFormat, ownerName: string, roundMin = 0): Tourney {
  const cid = clientId()
  return { roundMin, name, format, players: [ownerName], pids: [cid], owner: cid, rounds: [], maxRounds: 0, created: Date.now(), status: 'lobby' }
}

/** Entra na sala de espera (ou só atualiza o nome, se já estava). */
export function joinLobby(t: Tourney, name: string, cid: string): Tourney {
  if (t.status !== 'lobby') return t
  const pids = t.pids ?? t.players.map(() => '')
  const i = pids.indexOf(cid)
  const taken = new Set(t.players.filter((_, k) => k !== i).map((n) => n.toLowerCase()))
  let nm = name.trim().slice(0, 24) || 'Jogador'
  for (let k = 2; taken.has(nm.toLowerCase()); k++) nm = `${name.trim().slice(0, 21)} ${k}`
  if (i >= 0) return t.players[i] === nm ? t : { ...t, players: t.players.map((x, k) => (k === i ? nm : x)) }
  if (t.players.length >= 64) return t
  return { ...t, players: [...t.players, nm], pids: [...pids, cid] }
}

export function removePlayer(t: Tourney, i: number): Tourney {
  if (t.status !== 'lobby' || i <= 0) return t
  const pid = t.pids?.[i]
  const bots = { ...(t.bots ?? {}) }
  if (pid) delete bots[pid]
  return { ...t, players: t.players.filter((_, k) => k !== i), pids: (t.pids ?? []).filter((_, k) => k !== i), bots }
}

/** Fecha a sala de espera e sorteia a 1ª rodada (ou todas, no todos contra todos). */
export function startTourney(t: Tourney): Tourney {
  if (t.status !== 'lobby' || t.players.length < 2) return t
  const made = createTourney(t.name, t.players, t.format)
  const now = Date.now()
  // No todos contra todos as rodadas já existem; o relógio de cada uma começa quando a anterior termina.
  return autoBots({ ...t, rounds: made.rounds, maxRounds: made.maxRounds, status: 'running', roundStart: [now] })
}

export type Standing = { i: number; name: string; wins: number; losses: number; byes: number; played: number; tb: number; out: boolean }

/** Classificação: vitórias (folga conta como vitória), depois soma das vitórias dos adversários. */
export function standings(t: Tourney): Standing[] {
  const s: Standing[] = t.players.map((name, i) => ({ i, name, wins: 0, losses: 0, byes: 0, played: 0, tb: 0, out: false }))
  const opps: number[][] = t.players.map(() => [])
  for (const r of t.rounds)
    for (const m of r) {
      if (m.b === null) {
        // Folga vale vitória no suíço e no mata-mata; no todos contra todos todo mundo tem o mesmo número de folgas.
        if (t.format !== 'rr') s[m.a].wins++
        s[m.a].byes++
        continue
      }
      opps[m.a].push(m.b)
      opps[m.b].push(m.a)
      if (m.w === null) continue
      const l = m.w === m.a ? m.b : m.a
      s[m.w].wins++
      s[m.w].played++
      s[l].losses++
      s[l].played++
      if (t.format === 'ko') s[l].out = true
    }
  for (const x of s) x.tb = opps[x.i].reduce((a, o) => a + s[o].wins, 0)
  return [...s].sort((a, b) => b.wins - a.wins || b.tb - a.tb || a.losses - b.losses || a.name.localeCompare(b.name))
}

export const roundDone = (r: TMatch[]) => r.every((m) => m.w !== null)

export function finished(t: Tourney) {
  const last = t.rounds[t.rounds.length - 1]
  if (!last || !roundDone(last)) return false
  if (t.format === 'ko') return last.length === 1 && last[0].b !== null
  return t.rounds.length >= t.maxRounds
}

export function champion(t: Tourney): number | null {
  if (!finished(t)) return null
  if (t.format === 'ko') return t.rounds[t.rounds.length - 1][0].w
  return standings(t)[0].i
}

/** Próxima rodada (suíço e mata-mata), quando a atual terminou. */
function nextRound(t: Tourney): TMatch[] | null {
  const last = t.rounds[t.rounds.length - 1]
  if (!last || !roundDone(last) || finished(t)) return null
  if (t.format === 'rr') return null
  if (t.format === 'ko') {
    // Quem teve folga vai para o começo, para não ter folga de novo.
    const alive = [...last.filter((m) => m.b === null), ...last.filter((m) => m.b !== null)].map((m) => m.w!)
    const round: TMatch[] = []
    for (let i = 0; i + 1 < alive.length; i += 2) round.push({ a: alive[i], b: alive[i + 1], w: null })
    if (alive.length % 2) round.push(bye(alive[alive.length - 1]))
    return round
  }
  // Suíço: ordena pela classificação e junta vizinhos que ainda não se enfrentaram.
  const st = standings(t)
  const met = new Set<string>()
  const hadBye = new Set<number>()
  for (const r of t.rounds)
    for (const m of r) {
      if (m.b === null) hadBye.add(m.a)
      else met.add(`${Math.min(m.a, m.b)}-${Math.max(m.a, m.b)}`)
    }
  let pool = st.map((x) => x.i)
  const round: TMatch[] = []
  if (pool.length % 2) {
    // Folga para o pior colocado que ainda não teve.
    const k = [...pool].reverse().find((i) => !hadBye.has(i)) ?? pool[pool.length - 1]
    pool = pool.filter((i) => i !== k)
    round.push(bye(k))
  }
  while (pool.length) {
    const a = pool.shift()!
    let j = pool.findIndex((b) => !met.has(`${Math.min(a, b)}-${Math.max(a, b)}`))
    if (j < 0) j = 0
    const b = pool.splice(j, 1)[0]
    round.unshift({ a, b, w: null })
  }
  // Mesas na ordem da classificação, folga por último.
  return [...round.filter((m) => m.b !== null).reverse(), ...round.filter((m) => m.b === null)]
}

/** Registra (ou apaga, com w = null) o resultado e cria a próxima rodada quando for a hora. */
export function setResult(t: Tourney, r: number, m: number, w: number | null): Tourney {
  return autoBots(setResultRaw(t, r, m, w))
}

function setResultRaw(t: Tourney, r: number, m: number, w: number | null): Tourney {
  const rounds = t.rounds.map((round) => round.map((x) => ({ ...x })))
  const match = rounds[r]?.[m]
  if (!match || match.b === null) return t
  // Mudar um resultado de uma rodada que já tem a seguinte só vale para todos contra todos.
  if (t.format !== 'rr' && r < rounds.length - 1) return t
  match.w = w
  let nt = { ...t, rounds }
  const nr = nextRound(nt)
  if (nr) nt = { ...nt, rounds: [...nt.rounds, nr], roundStart: [...(nt.roundStart ?? []), Date.now()] }
  // Todos contra todos: a rodada seguinte começa a contar quando esta termina.
  if (t.format === 'rr' && roundDone(rounds[r]) && (nt.roundStart?.length ?? 0) === r + 1 && r + 1 < rounds.length) nt = { ...nt, roundStart: [...(nt.roundStart ?? []), Date.now()] }
  return nt
}

/** Código da sala de uma partida do torneio: igual para os dois jogadores. */
export const matchRoom = (code: string, r: number, m: number) => `T${code}${String.fromCharCode(65 + (r % 26))}${(m % 36).toString(36).toUpperCase()}`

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
  return fetch(`${BASE}${path}`, { ...init, headers: { 'content-type': 'application/json', 'x-cid': clientId() } })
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
export type CurMatch = { code: string; r: number; m: number; room: string; me: number }
export const setCurMatch = (c: CurMatch | null) => (c ? sessionStorage.setItem(CUR_KEY, JSON.stringify(c)) : sessionStorage.removeItem(CUR_KEY))
export function curMatch(): CurMatch | null {
  try {
    return JSON.parse(sessionStorage.getItem(CUR_KEY) ?? 'null')
  } catch {
    return null
  }
}

/** No fim de uma partida online, registra o resultado no torneio (se a sala for de um torneio). */
export async function reportFromRoom(roomCode: string, won: boolean) {
  const c = curMatch()
  if (!c || c.room !== roomCode) return null
  const st = await updateRemote(c.code, (t) => {
    const m = t.rounds[c.r]?.[c.m]
    if (!m || m.b === null || m.w !== null) return t
    const other = m.a === c.me ? m.b : m.a
    return setResult(t, c.r, c.m, won ? c.me : other)
  })
  setCurMatch(null)
  return st.data
}
