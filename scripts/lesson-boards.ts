/**
 * Situações das aulas por líder: acha mãos iniciais e turnos em que uma escolha é claramente melhor nas partidas simuladas.
 * As mesas de "vença neste turno" vêm de scripts/daily-puzzles.ts (modo gera).
 * Uso: npx tsx scripts/lesson-boards.ts <cards.json> maos   <parte> <partes>            > maos.jsonl
 *      npx tsx scripts/lesson-boards.ts <cards.json> turnos <segundos> <parte> <partes> > turnos.jsonl
 *      npx tsx scripts/lesson-boards.ts <cards.json> linhas candidatos*.jsonl           > mesas.jsonl  (com a solução escrita)
 *      npx tsx scripts/lesson-boards.ts <cards.json> mede   <parte> <partes>            > medidas.jsonl  (as situações de src/data/lessonDrills.json, com as regras de hoje)
 *      npx tsx scripts/lesson-boards.ts <cards.json> junta  medidas*.jsonl              (grava em lessonDrills.json)
 *   K0 = primeiro sorteio, para achar outras; SO = só estes Líderes.
 * A escolha final é à mão: a explicação de cada situação fica em src/data/lessons/.
 */
import fs from 'node:fs'
import type { Card } from '../src/features/decks/cards'
import { candidates, hideFrom, startMove } from '../src/features/game/botSearch'
import type { BotMove } from '../src/features/game/bot'
import { packPile, type Daily, type DailySide } from '../src/features/game/daily'
import { applyStep, Lethal, stepText } from '../src/features/game/lethal'
import { levelFor, rootOf } from '../src/features/game/puzzleCheck'
import { other, seeded, shuffleWith, Sim, type Cards, type Side, type SimState } from '../src/features/game/sim'
import { newGame, startGame, startTurn, type VCard, type VState } from '../src/features/game/virtual'

const [file, mode, ...rest] = process.argv.slice(2)
type D = { name: string; leader: string; cards: Record<string, number> }

function load(): Cards {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, never>
  const fx = JSON.parse(fs.readFileSync('tests/fixtures/effects.json', 'utf8')) as Record<string, [string | null, string | null]>
  const byId = new Map<string, Card>()
  for (const c of Object.values(raw) as unknown as (Card & { card_id: string })[]) byId.set(c.card_id, { ...c, id: c.card_id, baseId: c.card_id.split('_')[0], types: c.types ?? [], colors: c.colors ?? [] })
  const effects = new Map<string, string | null>()
  for (const [id, [e, t]] of Object.entries(fx)) {
    effects.set(id, e)
    if (t) effects.set(`trigger:${id}`, t)
  }
  return { byId, effects }
}
const x = load()
const decks = JSON.parse(fs.readFileSync('e2e/decks20.json', 'utf8')) as D[]
const K0 = Number(process.env.K0 ?? 0)
/** SO="OP01-001 ST30-001": só estes Líderes. */
const skip = (d: D) => !!process.env.SO && !process.env.SO.includes(d.leader)
const nm = (id: string) => x.byId.get(id)?.name ?? id
const lifeOf = (d: D) => x.byId.get(d.leader)?.cost ?? 5

function setup(d: D, seed: number): VState {
  const s = newGame({ ...d, updated: 0 } as never)
  const all = shuffleWith([...s.hand, ...s.deck].sort((a, b) => a.id.localeCompare(b.id)), seeded(seed))
  return startGame({ ...s, hand: all.slice(0, 5), deck: all.slice(5) }, lifeOf(d))
}
/** O mesmo deck com esta mão; o resto embaralhado. */
function withHand(d: D, hand: string[], seed: number): VState {
  const s = newGame({ ...d, updated: 0 } as never)
  const pool = [...s.hand, ...s.deck].sort((a, b) => a.id.localeCompare(b.id))
  const h = hand.map((id) => pool.splice(pool.findIndex((c) => c.id === id), 1)[0])
  return startGame({ ...s, hand: h, deck: shuffleWith(pool, seeded(seed)) }, lifeOf(d))
}
/** Taxa de vitória começando com esta mão (null = mão qualquer, como depois de trocar), contra todos os decks prontos. */
export function handRate(d: D, hand: string[] | null, first: boolean, games: number, seed: number) {
  let w = 0
  for (let n = 0; n < games; n++) {
    const foe = decks[n % decks.length]
    const mine = hand ? withHand(d, hand, seed + n) : setup(d, seed + n)
    const his = setup(foe, seed + n + 500_000)
    const me: Side = first ? 0 : 1
    const p: [VState, VState] = first ? [mine, his] : [his, mine]
    p[0] = startTurn(p[0], { first: true, turn: 1 })
    const g = new Sim(x, { p, active: 0, turn: 1, winner: null, tried: [], battle: null }, seeded(seed + n * 3))
    g.play()
    w += g.winner === me ? 1 : g.winner == null ? 0.5 : 0
  }
  return w / games
}

const marked = (c: VCard | null) => !!c && !!(c.tags?.length || c.cm || c.lb || c.bb || c.boost || c.cnt || c.don)
export function pack(s: VState): DailySide {
  const f = (c: VCard) => c.id + (c.rested ? '*' : '')
  return {
    leader: f(s.leader!),
    ...(s.chars.length ? { chars: s.chars.map(f) } : {}),
    ...(s.stage ? { stage: f(s.stage) } : {}),
    hand: s.hand.map((c) => c.id),
    life: s.life.map((c) => c.id).reverse(),
    ...(s.trash.length ? { trash: packPile(s.trash.map((c) => c.id)) } : {}),
    deck: packPile(s.deck.map((c) => c.id)),
    don: s.donActive,
    ...(s.donRested ? { donRested: s.donRested } : {}),
  }
}

/** Chance de vitória de cada jogada, nas mesmas partidas embaralhadas. */
function rates(root: SimState, moves: BotMove[], sims: number, seed: number) {
  const w = moves.map(() => 0)
  for (let n = 0; n < sims; n++) {
    const world = hideFrom(root, 0, seeded(seed + n * 7919))
    moves.forEach((mv, i) => {
      const g = new Sim(x, world, seeded(seed + n * 104729 + 1))
      startMove(g, mv)
      g.play()
      w[i] += g.winner === 0 ? 1 : g.winner == null ? 0.5 : 0
    })
  }
  return w.map((v) => v / sims)
}
/** Jogada em texto curto, igual em qualquer cópia da mesa: "play OP01-001", "act OP01-001", "atk A>B", "don A3", "end". */
const code = (mv: BotMove, s: SimState): string => {
  const at = (u: string) => [s.p[0].leader, ...s.p[0].chars].find((c) => c?.uid === u)?.id
  if (mv.kind === 'play') return `play ${mv.c.id}`
  if (mv.kind === 'activate') return `act ${mv.c.id}`
  if (mv.kind === 'attack') return `atk ${mv.a.id}>${mv.target === 'leader' ? 'L' : mv.t.id}`
  if (mv.kind === 'don') return `don ${mv.plan.map((p) => `${at(p.uid)}+${p.n}`).join()}`
  return 'end'
}

function maos(part: number, parts: number) {
  decks.forEach((d, i) => {
    if (i % parts !== part || skip(d)) return
    for (const first of [i % 2 === 0]) {
      const base = handRate(d, null, first, 800, 9_000_000)
      const list = []
      for (let k = 0; k < 24; k++) {
        const s = newGame({ ...d, updated: 0 } as never)
        const hand = shuffleWith([...s.hand, ...s.deck].sort((a, b) => a.id.localeCompare(b.id)), seeded(K0 + k * 31 + i)).slice(0, 5).map((c) => c.id)
        list.push({ hand, r: handRate(d, hand, first, 60, 1_000_000 + k * 1000) })
      }
      list.sort((a, b) => b.r - a.r)
      for (const l of [...list.slice(0, 2), ...list.slice(-2)]) {
        const r = handRate(d, l.hand, first, 400, 5_000_000)
        console.log(JSON.stringify({ leader: d.leader, first, hand: l.hand, names: l.hand.map((h) => `${nm(h)} (${x.byId.get(h)?.cost ?? 0})`), keep: +r.toFixed(3), swap: +base.toFixed(3) }))
      }
    }
  })
}

function turnos(seconds: number, part: number, parts: number) {
  const end = Date.now() + seconds * 1000
  const got = new Map<string, number>()
  for (let k = K0 + part; Date.now() < end; k += parts)
    for (let i = 0; i < decks.length && Date.now() < end; i++) {
      if (skip(decks[i]) || (got.get(decks[i].leader) ?? 0) >= 4) continue
      const seed = k * 1000 + i * 13 + 3
      const foe = decks[(i + 1 + (k % (decks.length - 1))) % decks.length]
      const side: Side = k % 2 ? 1 : 0
      const p: [VState, VState] = side === 0 ? [setup(decks[i], seed), setup(foe, seed + 7777)] : [setup(foe, seed + 7777), setup(decks[i], seed)]
      p[0] = startTurn(p[0], { first: true, turn: 1 })
      const g = new Sim(x, { p, active: 0, turn: 1, winner: null, tried: [], battle: null }, seeded(seed))
      const want = 3 + (Math.floor(k / 2) % 3) * 2 + side // turnos 3, 5, 7 (ou 4, 6, 8)
      while (g.winner == null && g.turn < want) g.step()
      if (g.winner != null || g.turn !== want || g.active !== side || g.battle) continue
      const s = g.snapshot()
      const me = s.p[side]
      const opp = s.p[other(side)]
      if ([me.leader, me.stage, ...me.chars, opp.leader, opp.stage, ...opp.chars].some(marked) || [...me.life, ...opp.life].some((c) => c.up)) continue
      const board: Daily = { level: 1, turn: s.turn, me: pack(me), opp: pack(opp) }
      const root = rootOf(board)
      const seen = new Set<string>()
      const moves = candidates(new Sim(x, root, seeded(1))).filter((mv) => {
        const c = code(mv, root)
        if (mv.kind === 'don' || seen.has(c)) return false
        seen.add(c)
        return true
      })
      if (moves.length < 4) continue
      const r0 = rates(root, moves, 40, seed)
      const order = moves.map((_, j) => j).sort((a, b) => r0[b] - r0[a])
      const top = order[0]
      if (r0[top] < 0.2 || r0[top] > 0.92 || moves[top].kind === 'end' || r0[top] - r0[order[2]] < 0.06) continue
      const few = order.filter((j, n) => n < 5 || moves[j].kind === 'end')
      const r = rates(root, few.map((j) => moves[j]), 300, seed + 5)
      const opts = few.map((j, n) => ({ mv: code(moves[j], root), r: +r[n].toFixed(3) })).sort((a, b) => b.r - a.r)
      if (opts[0].mv === 'end' || opts.filter((o) => opts[0].r - o.r >= 0.07 && o.mv !== 'end').length < 2) continue
      got.set(decks[i].leader, (got.get(decks[i].leader) ?? 0) + 1)
      console.log(JSON.stringify({ leader: decks[i].leader, opts, board }))
    }
}

type Drill = { hand: { first: boolean; cards: string[]; keep: number; swap: number }; turn: { board: Daily; opts: { mv: string; win: number }[] }; win: [Daily, Daily] }
/** Mede de novo as mãos e as jogadas já escolhidas em lessonDrills.json (rode depois de mudar regra ou robô). */
function mede(part: number, parts: number) {
  const all = JSON.parse(fs.readFileSync('src/data/lessonDrills.json', 'utf8')) as Record<string, Drill>
  decks.forEach((d, i) => {
    const dr = all[d.leader]
    if (i % parts !== part || !dr || skip(d)) return
    const { hand, turn } = dr
    const rate = (h: string[] | null) => +handRate(d, h, hand.first, 800, 5_000_000).toFixed(3)
    const root = rootOf(turn.board)
    const can = candidates(new Sim(x, root, seeded(1)))
    const moves = turn.opts.map((o) => {
      const mv = can.find((c) => code(c, root) === o.mv)
      if (!mv) throw new Error(`${d.leader}: não dá para fazer ${o.mv}`)
      return mv
    })
    const r = rates(root, moves, 600, 77)
    const opts = turn.opts.map((o, k) => ({ mv: o.mv, win: +r[k].toFixed(3) })).sort((a, b) => b.win - a.win)
    console.log(JSON.stringify({ leader: d.leader, drill: { ...dr, hand: { ...hand, keep: rate(hand.cards), swap: rate(null) }, turn: { ...turn, opts } } }))
  })
}
/** Grava o resultado de `mede` no lugar. */
function junta(files: string[]) {
  const f = 'src/data/lessonDrills.json'
  const all = JSON.parse(fs.readFileSync(f, 'utf8')) as Record<string, Drill>
  for (const l of files.flatMap((n) => fs.readFileSync(n, 'utf8').split('\n').filter(Boolean))) {
    const j = JSON.parse(l) as { leader: string; drill: Drill }
    all[j.leader] = j.drill
  }
  fs.writeFileSync(f, `{\n${Object.entries(all).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(',\n')}\n}\n`)
}

/** A solução contra a melhor defesa, em palavras, e as cartas que ela usa. */
function line(root: SimState) {
  const L = new Lethal(x, 0, { ms: 20_000 })
  const g = new Sim(x, root, seeded(1))
  const text: string[] = []
  const used = new Set<string>()
  for (let i = 0; i < 40 && g.winner == null; i++) {
    const s = { ...g.snapshot(), tried: [] }
    for (const sd of [0, 1] as const) g.decider[sd] = { effect: (sim, pt, ask) => L.choose({ ...sim.snapshot(), tried: [] }, pt, ask), trigger: (sim, pt) => L.trigger({ ...sim.snapshot(), tried: [] }, pt) ?? true }
    if (s.battle) {
      const d = L.refute(s) ?? g.baseDefense()
      text.push(`  [defesa: ${d.blocker ? 'bloqueia ' : ''}${d.use.length ? `counter x${d.use.length}` : d.blocker ? '' : 'passa'}]`)
      g.defend(d)
      continue
    }
    const st = L.solve(s)
    if (!st) return null
    if (st.mv.kind === 'play') used.add(`play ${st.mv.c.id}`)
    if (st.mv.kind === 'activate') used.add(`act ${st.mv.c.id}`)
    text.push(stepText(st, (c) => nm(c.id), g.p[0].leader?.uid))
    applyStep(g, st)
  }
  const steps = L.steps(root)
  const ways = steps.filter((st) => L.stepWins(root, st))
  return g.winner === 0 ? { text, used: [...used], ways: ways.length, steps: steps.length } : null
}
function linhas(files: string[]) {
  const daily = new Set((JSON.parse(fs.readFileSync('src/data/dailyPuzzles.json', 'utf8')) as Daily[]).map((d) => JSON.stringify([d.me, d.opp])))
  const all = files.flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)).map((l) => JSON.parse(l) as { d: Daily; ways: number; steps: number; len: number; kinds: string })
  for (const f of all) {
    if (f.kinds.includes('?') || f.len < 2 || f.len > 9 || daily.has(JSON.stringify([f.d.me, f.d.opp]))) continue
    try {
      const l = line(rootOf(f.d))
      if (l) console.log(JSON.stringify({ leader: f.d.me.leader.replace('*', ''), level: levelFor(l.ways, l.steps, f.len), kinds: f.kinds, ways: `${l.ways}/${l.steps}`, used: l.used, text: l.text, d: f.d }))
    } catch {
      /* grande demais */
    }
  }
}

if (mode === 'maos') maos(Number(rest[0] ?? 0), Number(rest[1] ?? 1))
else if (mode === 'turnos') turnos(Number(rest[0]), Number(rest[1] ?? 0), Number(rest[2] ?? 1))
else if (mode === 'linhas') linhas(rest)
else if (mode === 'mede') mede(Number(rest[0] ?? 0), Number(rest[1] ?? 1))
else if (mode === 'junta') junta(rest)
