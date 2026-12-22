/**
 * Cria desafios do dia: joga partidas entre robôs, para no começo de cada turno e guarda as mesas em que
 * dá para vencer naquele turno contra qualquer defesa, mas a jogada óbvia não basta (src/features/game/lethal.ts confere).
 * Uso: npx tsx scripts/daily-puzzles.ts <cards.json> gera <segundos> <parte> <partes>  > candidatos.jsonl
 *      npx tsx scripts/daily-puzzles.ts <cards.json> escolhe <quantos> candidatos*.jsonl > src/data/dailyPuzzles.json
 *   K0 = primeiro sorteio, para achar mesas novas (a mesma semente repete as mesmas).
 *   cards.json = https://raw.githubusercontent.com/buhbbl/punk-records/HEAD/english/index/cards_by_id.json
 * A lista publicada não muda de ordem: acrescente os novos no fim, senão o desafio de hoje troca no meio do dia.
 */
import fs from 'node:fs'
import type { Card } from '../src/features/decks/cards'
import { dailyStart, packPile, type Daily, type DailySide, type Level } from '../src/features/game/daily'
import { applyStep, Lethal, TooBig, Unclear } from '../src/features/game/lethal'
import { counterEvent } from '../src/features/game/counterEvent'
import { seeded, shuffleWith, Sim, type Cards, type SimState } from '../src/features/game/sim'
import { newGame, startGame, startTurn, type VCard, type VState } from '../src/features/game/virtual'

const [file, mode, ...rest] = process.argv.slice(2)
type D = { name: string; leader: string; cards: Record<string, number> }
type Found = { d: Daily; ways: number; steps: number; len: number; nodes: number; kinds: string }

function load(): Cards {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, never>
  const fx = JSON.parse(fs.readFileSync('tests/fixtures/effects.json', 'utf8')) as Record<string, [string | null, string | null]>
  const byId = new Map<string, Card>()
  for (const c of Object.values(raw) as unknown as (Card & { card_id: string })[]) byId.set(c.card_id, { ...c, id: c.card_id, baseId: c.card_id.split('_')[0], types: c.types ?? [], colors: c.colors ?? [], effect: fx[c.card_id]?.[0], trigger: fx[c.card_id]?.[1] })
  const effects = new Map<string, string | null>()
  for (const [id, [e, t]] of Object.entries(fx)) {
    effects.set(id, e)
    if (t) effects.set(`trigger:${id}`, t)
  }
  return { byId, effects }
}

/** Marcas de efeitos de turnos passados: a mesa pronta não tem como mostrar isso. */
const marked = (c: VCard | null) => !!c && !!(c.tags?.length || c.cm || c.lb || c.bb || c.boost || c.cnt)
/** Cartas do defensor com escolhas no meio da batalha: o jogador não teria como prever. */
const TRICKY = /\[On Block\]|\[On Your Opponent's Attack\]|instead|\[Opponent's Turn\][^.]*(?:draw|look)/i

function pack(s: VState): DailySide {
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

export const rootOf = (d: Daily): SimState => ({ p: dailyStart(d), active: 0, turn: d.turn, winner: null, tried: [], battle: null })

/**
 * Aperta a mesa até sobrar só a conta certa: menos vida, menos cartas na mão e o MENOR número de DON!! que ainda vence.
 * O turno acompanha os DON!! (quem começa tem 1 no turno 1, 3 no turno 3…; o outro, 2 no turno 2, 4 no turno 4…).
 */
function tighten(s: SimState, rng: () => number): ((don: number) => Daily) | null {
  const me = s.p[s.active]
  const opp = s.p[s.active === 0 ? 1 : 0]
  const int = (a: number, b: number) => a + Math.floor(rng() * (b - a + 1))
  const cut = (v: VState, hand: number, life: number): VState => {
    const h = shuffleWith(v.hand, rng)
    return { ...v, hand: h.slice(0, hand), life: v.life.slice(Math.max(0, v.life.length - life)), trash: [...v.trash, ...h.slice(hand), ...v.life.slice(0, Math.max(0, v.life.length - life))] }
  }
  const m = cut(me, int(1, 4), int(1, 3))
  const o = cut(opp, int(1, 4), int(0, 2))
  if (!m.hand.length || m.chars.length + 1 < o.life.length + 1) return null
  return (don) => {
    const oa = Math.min(o.donActive, don - 1)
    return { level: 1, turn: don, me: pack({ ...m, donActive: don, donRested: 0 }), opp: pack({ ...o, donActive: oa, donRested: don - 1 - oa }) }
  }
}

function check(x: Cards, s: SimState, rng: () => number): Found | null {
  const me = s.p[s.active]
  const D = s.active === 0 ? 1 : 0
  const opp = s.p[D]
  if (s.turn < 7 || [me.leader, me.stage, ...me.chars, opp.leader, opp.stage, ...opp.chars].some(marked) || [...me.life, ...opp.life].some((c) => c.up)) return null
  if ([opp.leader, opp.stage, ...opp.chars].some((c) => c && TRICKY.test(x.effects.get(c.id) ?? ''))) return null
  const cx = { s: new Sim(x, s, seeded(1)).cont(D), opp: null, myTurn: false, byId: x.byId, effects: x.effects, turn: s.turn }
  if ([...opp.hand, ...opp.life].some((c) => counterEvent(c, x.byId.get(c.id), opp.leader, cx)?.extra)) return null
  const at = tighten(s, rng)
  if (!at) return null
  try {
    for (let don = 3; don <= 10; don++) {
      const d = at(don)
      const root = rootOf(d)
      const L = new Lethal(x, 0, { nodes: 6000, ms: 1500, strict: true })
      if (!L.solve(root)) continue
      // Com o mínimo de DON!! já vence: não há conta para fazer.
      if (don === 3) return null
      // A jogada do robô comum já vence? Fácil demais.
      const g = new Sim(x, root, seeded(1))
      for (let i = 0; i < 60 && g.winner == null && g.active === 0; i++) {
        if (g.battle) g.defend(L.refute(g.snapshot()) ?? g.baseDefense())
        else g.apply(g.baseMove())
      }
      if (g.winner === 0) return null
      const steps = L.steps(root)
      const good = steps.filter((st) => L.stepWins(root, st))
      const kinds = solutionKinds(x, L, root)
      return { d, ways: good.length, steps: steps.length, len: kinds.length, kinds: kinds.join(''), nodes: L.nodes }
    }
    return null
  } catch (e) {
    if (e instanceof TooBig || e instanceof Unclear) return null
    throw e
  }
}

/** Joga a solução contra a melhor defesa e anota o tipo de cada jogada (p, a, x, d). */
export function solutionKinds(x: Cards, L: Lethal, root: SimState): string[] {
  const g = new Sim(x, root, seeded(1))
  const out: string[] = []
  for (let i = 0; i < 40 && g.winner == null; i++) {
    const s = { ...g.snapshot(), tried: [] }
    // Escolhas dentro dos efeitos: o resolvedor responde pelos dois lados.
    for (const sd of [0, 1] as const) g.decider[sd] = { effect: (sim, pt, ask) => L.choose({ ...sim.snapshot(), tried: [] }, pt, ask), trigger: (sim, pt) => L.trigger({ ...sim.snapshot(), tried: [] }, pt) ?? true }
    if (s.battle) {
      g.defend(L.refute(s) ?? g.baseDefense())
      continue
    }
    const st = L.solve(s)
    if (!st) break
    out.push(st.mv.kind === 'play' ? 'p' : st.mv.kind === 'activate' ? 'a' : st.mv.kind === 'don' ? 'd' : st.mv.target === 'leader' ? 'x' : 'c')
    applyStep(g, st)
  }
  if (g.winner !== 0) out.push('?')
  return out
}

function gera(x: Cards, seconds: number, part: number, parts: number) {
  const decks = JSON.parse(fs.readFileSync('e2e/decks20.json', 'utf8')) as D[]
  const setup = (d: D, seed: number): VState => {
    const s = newGame({ ...d, updated: 0 } as never)
    const all = shuffleWith([...s.hand, ...s.deck].sort((a, b) => a.id.localeCompare(b.id)), seeded(seed))
    return startGame({ ...s, hand: all.slice(0, 5), deck: all.slice(5) }, x.byId.get(d.leader)?.cost ?? 5)
  }
  let games = 0
  const end = Date.now() + seconds * 1000
  for (let k = Number(process.env.K0 ?? 0) + part; Date.now() < end; k += parts)
    for (let i = 0; i < decks.length && Date.now() < end; i++) {
      const seed = k * 1000 + i * 17 + 9
      const j = (i + 1 + (k % (decks.length - 1))) % decks.length
      const g = new Sim(x, { p: [startTurn(setup(decks[i], seed), { first: true, turn: 1 }), setup(decks[j], seed + 7777)], active: 0, turn: 1, winner: null, tried: [], battle: null }, seeded(seed))
      let last = 1
      games++
      for (let n = 0; g.winner == null && n < 1500; n++) {
        g.step()
        if (g.turn === last || g.battle || g.winner != null) continue
        last = g.turn
        // Um corte sorteado por mesa; a semente repete o mesmo resultado.
        const f = check(x, g.snapshot(), seeded(seed * 100 + g.turn))
        if (f) console.log(JSON.stringify(f))
      }
    }
  console.error(`parte ${part}: ${games} partidas`)
}

function escolhe(x: Cards, n: number, files: string[]) {
  const all = files.flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)).map((l) => JSON.parse(l) as Found)
  // Tem mais do que somar DON!!: joga carta, ativa efeito, ataca Personagem.
  const rich = (f: Found) => /[pacd]/.test(f.kinds)
  const ok = all.filter((f) => !f.kinds.includes('?') && f.len <= 12 && (f.len >= 3 || (f.len === 2 && rich(f))) && f.ways / f.steps <= 0.35)
  const level = (f: Found): Level => (f.ways / f.steps <= 0.08 && f.len >= 3 ? 3 : f.ways / f.steps <= 0.16 ? 2 : 1)
  const rng = seeded(20261222)
  const used = new Map<string, number>()
  const byLevel = new Map<Level, Found[]>([1, 2, 3].map((l) => [l as Level, shuffleWith(ok.filter((f) => level(f) === l), rng).sort((a, b) => Number(rich(b)) - Number(rich(a)))]))
  const out: Daily[] = []
  // Alterna a dificuldade e não repete muito o mesmo Líder.
  const order: Level[] = [1, 2, 3, 2, 1, 3, 2]
  for (let i = 0; out.length < n && i < n * 4; i++) {
    const l = order[i % order.length]
    const list = byLevel.get(l)!
    const near = new Set(out.slice(-4).map((d) => d.me.leader.replace('*', '')))
    const cap = Math.ceil(n / 10)
    const at = list.findIndex((f) => !near.has(f.d.me.leader) && (used.get(f.d.me.leader) ?? 0) < cap)
    if (at < 0) continue
    const [f] = list.splice(at, 1)
    // As regras podem ter mudado desde que o candidato foi achado.
    const kinds = solutionKinds(x, new Lethal(x, 0, { nodes: 60000, strict: true }), rootOf(f.d))
    if (kinds.includes('?')) {
      i--
      continue
    }
    used.set(f.d.me.leader, (used.get(f.d.me.leader) ?? 0) + 1)
    out.push({ ...f.d, level: l })
  }
  console.error(`${all.length} candidatos, ${ok.length} bons, ${out.length} escolhidos`, Object.fromEntries(used))
  console.log('[\n' + out.map((d) => JSON.stringify(d)).join(',\n') + '\n]')
}

if (mode === 'gera') gera(load(), Number(rest[0]), Number(rest[1] ?? 0), Number(rest[2] ?? 1))
else if (mode === 'escolhe') escolhe(load(), Number(rest[0]), rest.slice(1))
