/** Confere uma mesa pronta: dá mesmo para vencer neste turno contra qualquer defesa? Usado por quem cria desafios (scripts/daily-puzzles.ts e a tela dos amigos). */
import { counterEvent } from './counterEvent'
import { dailyStart, type Daily, type Level } from './daily'
import { applyStep, Lethal, TooBig, Unclear } from './lethal'
import { seeded, Sim, type Cards, type SimState } from './sim'

export const rootOf = (d: Daily): SimState => ({ p: dailyStart(d), active: 0, turn: d.turn, winner: null, tried: [], battle: null })

/** Cartas do defensor com escolhas no meio da batalha: quem resolve não teria como prever. */
const TRICKY = /\[On Block\]|\[On Your Opponent's Attack\]|instead|\[Opponent's Turn\][^.]*(?:draw|look)/i
/** Cartas do oponente que não servem num desafio: efeito surpresa em campo, ou counter que faz mais do que dar poder. */
export function trickyCards(x: Cards, s: SimState): string[] {
  const D = s.active === 0 ? 1 : 0
  const opp = s.p[D]
  const field = [opp.leader, opp.stage, ...opp.chars].flatMap((c) => (c && TRICKY.test(x.effects.get(c.id) ?? '') ? [c.id] : []))
  const cx = { s: new Sim(x, s, seeded(1)).cont(D), opp: null, myTurn: false, byId: x.byId, effects: x.effects, turn: s.turn }
  const events = [...opp.hand, ...opp.life].flatMap((c) => (counterEvent(c, x.byId.get(c.id), opp.leader, cx)?.extra ? [c.id] : []))
  return [...new Set([...field, ...events])]
}

/** Joga a solução contra a melhor defesa e anota o tipo de cada jogada (p, a, x, c, d; "?" = não venceu). */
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

/** Dificuldade: quantas das primeiras jogadas possíveis vencem, e o tamanho da solução. */
export const levelFor = (ways: number, steps: number, len: number): Level => (ways / steps <= 0.08 && len >= 3 ? 3 : ways / steps <= 0.16 ? 2 : 1)

/** none = sem solução; big = jogadas demais para conferir; hidden = depende do que ninguém vê (compra, deck); tricky = cartas do oponente que não servem. */
export type Verdict = { kind: 'ok'; level: Level } | { kind: 'none' | 'big' | 'hidden' } | { kind: 'tricky'; ids: string[] }

export function checkPuzzle(x: Cards, d: Daily, ms: number): Verdict {
  const root = rootOf(d)
  const ids = trickyCards(x, root)
  if (ids.length) return { kind: 'tricky', ids }
  try {
    if (!new Lethal(x, 0, { ms: ms * 0.6, strict: true }).solve(root)) return { kind: 'none' }
  } catch (e) {
    if (e instanceof TooBig) return { kind: 'big' }
    if (e instanceof Unclear) return { kind: 'hidden' }
    throw e
  }
  try {
    const L = new Lethal(x, 0, { ms: ms * 0.4 })
    const steps = L.steps(root)
    return { kind: 'ok', level: levelFor(steps.filter((st) => L.stepWins(root, st)).length, steps.length, solutionKinds(x, L, root).length) }
  } catch (e) {
    // Tem solução, mas não deu tempo de contar as saídas: é difícil.
    if (e instanceof TooBig) return { kind: 'ok', level: 3 }
    throw e
  }
}
