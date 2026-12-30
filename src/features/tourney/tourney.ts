/**
 * Torneio entre amigos: chaves, rodadas e classificação. Toda a lógica roda aqui no app, sem tela e sem rede;
 * guardar e carregar fica em `tourneyStore.ts`.
 */
import type { GameId } from '../../../shared/games'

export type TFormat = 'swiss' | 'rr' | 'ko'
/** Partida: índices dos jogadores; b = null é folga (a vence sozinho); w = índice do vencedor; g = jogos de cada um na melhor de 3. */
export type TMatch = { a: number; b: number | null; w: number | null; g?: [number, number] }
export type Tourney = {
  name: string
  format: TFormat
  players: string[]
  rounds: TMatch[][]
  maxRounds: number
  created: number
  /** Cada confronto é uma melhor de 3 (sem o campo = partida única). */
  best?: 3
  /** 'lobby': esperando os amigos entrarem (sem rodadas ainda). Sem campo = já começou (torneios antigos). */
  status?: 'lobby' | 'running'
  /** Quem criou: `u:conta` ou, sem login, o navegador. Começa o torneio e tira jogadores da sala (a equipe do grupo também pode). */
  owner?: string
  /** Conta (`u:conta`) ou navegador de cada jogador, na mesma ordem de players (para reconhecer quem volta). */
  pids?: string[]
  /** Robôs que completam o torneio, pelo pid ("bot:…"): deck (null = um deck pronto sorteado a cada partida) e nível. */
  bots?: Record<string, TBot>
  /** Jogo do torneio, só quando não é One Piece. */
  game?: GameId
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
    const game = () => Math.random() * (pa + pb) < pa
    if (cur.best === 3) {
      const g: [number, number] = [0, 0]
      while (Math.max(...g) < 2) g[game() ? 0 : 1]++
      cur = setGamesRaw(cur, hit.r, hit.m, g)
    } else cur = setResultRaw(cur, hit.r, hit.m, game() ? hit.a : hit.b)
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

/** Quem sou eu nos torneios: com login, a conta (vale em qualquer aparelho) e também este navegador; sem login, só ele. O primeiro é o que fica gravado. */
export const tourneyIds = (user?: string | null): string[] => (user ? [`u:${user}`, clientId()] : [clientId()])

/** Meu lugar na lista de jogadores (-1 = não estou). */
export function seatOf(t: Tourney, ids: string[]): number {
  for (const id of ids) {
    const i = t.pids?.indexOf(id) ?? -1
    if (i >= 0) return i
  }
  return -1
}

/** Sala de espera: quem cria entra primeiro; os outros entram pelo link ou código. */
export function newLobby(name: string, format: TFormat, ownerName: string, id: string, roundMin = 0, best: 1 | 3 = 1): Tourney {
  return { roundMin, ...(best === 3 && { best }), name, format, players: [ownerName], pids: [id], owner: id, rounds: [], maxRounds: 0, created: Date.now(), status: 'lobby' }
}

/** Ainda falta gravar a minha conta: entrei ou criei o torneio neste navegador antes de fazer login. */
export const needsAccount = (t: Tourney, ids: string[]) => ids.slice(1).some((id) => t.owner === id || (t.pids?.includes(id) && !t.pids.includes(ids[0])))

/** Entra na sala de espera (ou só atualiza o nome e passa o lugar para a conta, se já estava). */
export function joinLobby(t: Tourney, name: string, ids: string[]): Tourney {
  if (t.status !== 'lobby') return t
  const pids = t.pids ?? t.players.map(() => '')
  const i = seatOf(t, ids)
  const taken = new Set(t.players.filter((_, k) => k !== i).map((n) => n.toLowerCase()))
  let nm = name.trim().slice(0, 24) || 'Jogador'
  for (let k = 2; taken.has(nm.toLowerCase()); k++) nm = `${name.trim().slice(0, 21)} ${k}`
  if (i >= 0) {
    const owner = t.owner && ids.includes(t.owner) ? ids[0] : t.owner
    return { ...t, owner, players: t.players.map((x, k) => (k === i ? nm : x)), pids: pids.map((x, k) => (k === i ? ids[0] : x)) }
  }
  if (t.players.length >= 64) return t
  return { ...t, players: [...t.players, nm], pids: [...pids, ids[0]] }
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

export type Standing = { i: number; name: string; wins: number; losses: number; byes: number; played: number; tb: number; /** Jogos vencidos e perdidos (melhor de 3). */ games: [number, number]; out: boolean }

/** Classificação: vitórias (folga conta como vitória), depois soma das vitórias dos adversários e, na melhor de 3, saldo de jogos. */
export function standings(t: Tourney): Standing[] {
  const s: Standing[] = t.players.map((name, i) => ({ i, name, wins: 0, losses: 0, byes: 0, played: 0, tb: 0, games: [0, 0], out: false }))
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
      if (m.g) {
        s[m.a].games = [s[m.a].games[0] + m.g[0], s[m.a].games[1] + m.g[1]]
        s[m.b].games = [s[m.b].games[0] + m.g[1], s[m.b].games[1] + m.g[0]]
      }
      if (m.w === null) continue
      const l = m.w === m.a ? m.b : m.a
      s[m.w].wins++
      s[m.w].played++
      s[l].losses++
      s[l].played++
      if (t.format === 'ko') s[l].out = true
    }
  for (const x of s) x.tb = opps[x.i].reduce((a, o) => a + s[o].wins, 0)
  const diff = (x: Standing) => x.games[0] - x.games[1]
  return [...s].sort((a, b) => b.wins - a.wins || b.tb - a.tb || diff(b) - diff(a) || a.losses - b.losses || a.name.localeCompare(b.name))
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

/** Melhor de 3: jogos já vencidos por cada um. Os dois apps mandam o mesmo placar, então um repetido ou atrasado não muda nada. */
export function reportGames(t: Tourney, r: number, m: number, g: [number, number]): Tourney {
  const cur = t.rounds[r]?.[m]
  if (!cur || cur.b === null || cur.w !== null || g[0] + g[1] <= (cur.g?.[0] ?? 0) + (cur.g?.[1] ?? 0)) return t
  return autoBots(setGamesRaw(t, r, m, g))
}
function setGamesRaw(t: Tourney, r: number, m: number, g: [number, number]): Tourney {
  const cur = t.rounds[r][m]
  const nt = { ...t, rounds: t.rounds.map((round, i) => (i === r ? round.map((x, k) => (k === m ? { ...x, g } : x)) : round)) }
  return Math.max(...g) < 2 ? nt : setResultRaw(nt, r, m, g[0] > g[1] ? cur.a : cur.b)
}

function setResultRaw(t: Tourney, r: number, m: number, w: number | null): Tourney {
  const rounds = t.rounds.map((round) => round.map((x) => ({ ...x })))
  const match = rounds[r]?.[m]
  if (!match || match.b === null) return t
  // Mudar um resultado de uma rodada que já tem a seguinte só vale para todos contra todos.
  if (t.format !== 'rr' && r < rounds.length - 1) return t
  match.w = w
  if (w === null) delete match.g
  let nt = { ...t, rounds }
  const nr = nextRound(nt)
  if (nr) nt = { ...nt, rounds: [...nt.rounds, nr], roundStart: [...(nt.roundStart ?? []), Date.now()] }
  // Todos contra todos: a rodada seguinte começa a contar quando esta termina.
  if (t.format === 'rr' && roundDone(rounds[r]) && (nt.roundStart?.length ?? 0) === r + 1 && r + 1 < rounds.length) nt = { ...nt, roundStart: [...(nt.roundStart ?? []), Date.now()] }
  return nt
}

/** Código da sala de uma partida do torneio: igual para os dois jogadores. */
export const matchRoom = (code: string, r: number, m: number) => `T${code}${String.fromCharCode(65 + (r % 26))}${(m % 36).toString(36).toUpperCase()}`
