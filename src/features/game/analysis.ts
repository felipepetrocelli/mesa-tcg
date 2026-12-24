/**
 * Análise depois da partida: estima a chance de vitória no fim de cada turno, a partir dos quadros do histórico,
 * e aponta os turnos em que ela mais mudou. Só olha o que o replay já guarda, então vale para partidas antigas também.
 */
import type { Card } from '../decks/cards'
import type { Frame } from './frames'
import type { Match } from './history'
import type { PublicBoard, VCard } from './virtual'

/** Poder impresso dos Personagens em campo, em milhares. */
const fieldPower = (b: PublicBoard, byId: Map<string, Card>) => b.chars.reduce((s, c) => s + (byId.get(c.id)?.power ?? 0) / 1000, 0)

/** Lado do quadro: 'a' = eu (embaixo), 'b' = oponente. */
export type Who = 'a' | 'b'
export type TurnReport = {
  t: number
  /** De quem foi o turno. */
  who: Who
  /** Minha chance de vitória (0 a 1) antes e depois do turno. */
  before: number
  after: number
  /** Quadros do turno: o primeiro (para assistir) e o último. */
  from: number
  to: number
  /** O que aconteceu, em frases curtas. */
  facts: string[]
  /** Situação no fim do turno, meu lado × o do oponente: vidas, mão e poder em campo (em milhares). */
  state: { life: [number, number]; hand: [number, number]; field: [number, number] }
  title: string
  /** Fechou a partida (o último turno, com resultado). */
  final?: boolean
}
export type Analysis = { turns: TurnReport[]; key: TurnReport[] }

const other = (w: Who): Who => (w === 'a' ? 'b' : 'a')

/** O que pesa na chance de quem vai jogar agora (`n`) contra quem acabou de passar o turno (`e`). k: quanto a partida já andou. */
export function winFeatures(n: PublicBoard, e: PublicBoard, turn: number, byId: Map<string, Card>): number[] {
  const k = Math.min(turn, 12) / 12
  const hand = n.handCount - e.handCount
  const field = fieldPower(n, byId) - fieldPower(e, byId)
  return [1, k, hand, k * hand, field, k * field, k * (n.lifeCount - e.lifeCount)]
}
/**
 * Pesos de `winFeatures`: regressão logística ajustada em 8.000 partidas completas entre robôs normais, com os 20 decks
 * prontos sorteados dos dois lados (scripts/analysis-fit.ts refaz a conta). Vida pesa mais no fim; mão e campo, no começo.
 */
const WEIGHTS = [-0.215, 2.519, 0.382, -0.317, 0.267, -0.201, 1.587]
export function winChance(n: PublicBoard, e: PublicBoard, turn: number, byId: Map<string, Card>): number {
  const z = winFeatures(n, e, turn, byId).reduce((s, x, i) => s + x * WEIGHTS[i], 0)
  return 1 / (1 + Math.exp(-z))
}

type Full = Frame & { a: PublicBoard; b: PublicBoard }
type Span = { t: number; from: number; to: number; first: Full; last: Full }

/** Junta os quadros por turno. Se a partida voltou jogadas (desfazer), vale o caminho que ficou. */
function spans(frames: Frame[]): Span[] {
  let out: Span[] = []
  frames.forEach((f, i) => {
    if (!f.a || !f.b || !f.t) return
    const full = f as Full
    out = out.filter((s) => s.t <= f.t)
    const cur = out[out.length - 1]
    if (cur?.t === f.t) {
      cur.to = i
      cur.last = full
    } else out.push({ t: f.t, from: i, to: i, first: full, last: full })
  })
  return out
}

/** De quem é o turno: vem gravado no quadro; em partidas antigas, é de quem comprou carta e recebeu DON!! na virada. */
function owner(frames: Frame[], s: Span, prev: Span | undefined, prevWho: Who | undefined): Who | null {
  if (s.last.w) return s.last.w
  if (prev && s.t === prev.t + 1)
    for (let i = s.from; i <= s.to; i++) {
      const { a, b } = frames[i]
      if (!a || !b) continue
      const took = (x: PublicBoard, p: PublicBoard) => x.deckCount < p.deckCount || x.donDeck < p.donDeck
      const A = took(a, prev.last.a)
      const B = took(b, prev.last.b)
      if (A !== B) return A ? 'a' : 'b'
      if (A && B) break
    }
  if (prevWho) return other(prevWho)
  // Primeiro turno da partida: só quem começa já recebeu DON!!.
  const don = (b: PublicBoard) => b.donActive + b.donRested + [b.leader, ...b.chars].reduce((n, c) => n + (c?.don ?? 0), 0)
  const d = don(s.last.a) - don(s.last.b)
  return d ? (d > 0 ? 'a' : 'b') : null
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function factsOf(m: Match, frames: Frame[], s: Span, prev: Span | undefined, who: Who, byId: Map<string, Card>, ended: boolean): string[] {
  const nm = { a: m.me.name, b: m.opp.name }
  const start = prev?.last ?? s.first
  const foe = other(who)
  const out: string[] = []
  const names = (l: VCard[]) => {
    const n = new Map<string, number>()
    for (const c of l) {
      const x = byId.get(c.id)?.name ?? c.id
      n.set(x, (n.get(x) ?? 0) + 1)
    }
    return [...n].map(([x, k]) => (k > 1 ? `${k}× ${x}` : x)).join(', ')
  }
  // Personagens que passaram pelo campo no turno (inclusive os que entraram e saíram no meio).
  const field = (w: Who) => {
    const old = new Set(start[w].chars.map((c) => c.uid))
    const seen = new Map(start[w].chars.map((c) => [c.uid, c]))
    for (let i = s.from; i <= s.to; i++) for (const c of frames[i][w]?.chars ?? []) seen.set(c.uid, c)
    const now = new Set(s.last[w].chars.map((c) => c.uid))
    const trash = new Set(s.last[w].trash.map((c) => c.uid))
    const all = [...seen.values()]
    return { entered: all.filter((c) => !old.has(c.uid)), lost: all.filter((c) => !now.has(c.uid) && trash.has(c.uid)), gone: all.filter((c) => !now.has(c.uid) && !trash.has(c.uid)) }
  }
  const mine = field(who)
  const theirs = field(foe)
  const life = (w: Who) => {
    const x = start[w].lifeCount
    const y = s.last[w].lifeCount
    if (y < x) out.push(`${nm[w]} perdeu ${plural(x - y, 'vida', 'vidas')} (de ${x} para ${y})`)
    else if (y > x && x + y > 0 && start[w].started !== false) out.push(`${nm[w]} ganhou ${plural(y - x, 'vida', 'vidas')} (de ${x} para ${y})`)
  }
  life(foe)
  life(who)
  if (theirs.lost.length) out.push(`${nm[foe]} perdeu do campo: ${names(theirs.lost)}`)
  if (theirs.gone.length) out.push(`Saiu do campo de ${nm[foe]}: ${names(theirs.gone)}`)
  if (mine.entered.length) out.push(`${nm[who]} pôs em campo: ${names(mine.entered)}`)
  if (mine.lost.length) out.push(`${nm[who]} perdeu do campo: ${names(mine.lost)}`)
  const spent = start[foe].handCount + Math.max(0, start[foe].lifeCount - s.last[foe].lifeCount) - s.last[foe].handCount
  if (spent >= 2) out.push(`A mão de ${nm[foe]} encolheu: de ${start[foe].handCount} para ${s.last[foe].handCount} ${s.last[foe].handCount === 1 ? 'carta' : 'cartas'}`)
  // O registro diz quantos ataques houve (só quando está inteiro).
  if (m.log.length >= s.last.n) {
    const lines = m.log.slice(start.n, s.last.n).filter((l) => l.from === (who === 'a' ? 'eu' : 'oponente') && /^atacou /.test(l.text)).length
    if (lines) out.push(`${nm[who]} fez ${plural(lines, 'ataque', 'ataques')}`)
    else if (s.t > 2 && !ended) out.push(`${nm[who]} não atacou`)
  }
  if (s.last[who].donActive >= 2 && !ended) out.push(`${nm[who]} terminou com ${s.last[who].donActive} DON!! sem usar`)
  return out
}

/** Os turnos da partida e de quem é cada um (só os que têm os dois tabuleiros). */
export function turnsOf(frames: Frame[]): (Span & { who: Who })[] {
  const out: (Span & { who: Who })[] = []
  let who: Who | undefined
  spans(frames).forEach((s, i, sp) => {
    const w = owner(frames, s, sp[i - 1], who)
    if (w) out.push({ ...s, who: (who = w) })
  })
  return out
}

/** Quanto a chance precisa mudar para o turno contar como decisivo. */
const MIN_SWING = 0.08
const MAX_KEY = 3

/** Análise da partida; null quando não há tabuleiro digital dos dois lados ou a partida foi curta demais. */
export function analyze(m: Match, byId: Map<string, Card>): Analysis | null {
  const sp = spans(m.frames)
  const nm = { a: m.me.name, b: m.opp.name }
  const turns: TurnReport[] = []
  let before: number | null = sp[0]?.t === 1 ? 0.5 : null
  let who: Who | undefined
  sp.forEach((s, i) => {
    const prev = sp[i - 1]
    const w = owner(m.frames, s, prev, who)
    if (!w) return
    who = w
    const final = i === sp.length - 1 && m.result != null
    // Quem joga depois: quase sempre o outro (turno extra: o mesmo lado de novo).
    const nx = sp[i + 1] ? (owner(m.frames, sp[i + 1], s, w) ?? other(w)) : other(w)
    const p = winChance(s.last[nx], s.last[other(nx)], s.t, byId)
    const after = final ? (m.result === 'win' ? 1 : 0) : nx === 'a' ? p : 1 - p
    if (before != null) {
      const d = after - before
      const up: Who = d >= 0 ? 'a' : 'b'
      const flipped = before < 0.5 !== after < 0.5
      const title = final
        ? `${nm[up]} fechou a partida`
        : Math.abs(d) < MIN_SWING
          ? 'Turno equilibrado'
          : up !== w
            ? `${nm[w]} perdeu terreno`
            : flipped
              ? `${nm[up]} passou à frente`
              : (up === 'a' ? after : 1 - after) < 0.5
                ? `${nm[up]} reagiu`
                : `${nm[up]} abriu vantagem`
      turns.push({ t: s.t, who: w, before, after, from: s.from, to: s.to, facts: factsOf(m, m.frames, s, prev, w, byId, final), state: { life: [s.last.a.lifeCount, s.last.b.lifeCount], hand: [s.last.a.handCount, s.last.b.handCount], field: [fieldPower(s.last.a, byId), fieldPower(s.last.b, byId)] }, title, ...(final ? { final } : {}) })
    }
    before = after
  })
  if (turns.length < 2) return null
  const swing = (r: TurnReport) => Math.abs(r.after - r.before)
  const key = turns
    .filter((r) => swing(r) >= MIN_SWING)
    .sort((x, y) => swing(y) - swing(x))
    .slice(0, MAX_KEY)
    .sort((x, y) => x.t - y.t)
  return { turns, key }
}
