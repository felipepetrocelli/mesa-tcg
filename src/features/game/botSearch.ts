/**
 * Robô difícil: testa cada jogada possível em cópias da partida e fica com a que mais ganha.
 * Para cada opção, joga a partida até o fim várias vezes (os dois lados com o robô de regras fixas) e conta as vitórias.
 * Não espia: a mão, a vida e o deck que ele não pode ver são embaralhados de novo em cada cópia.
 * (Ele sabe quais cartas o deck do oponente ainda tem, mas não onde estão.)
 */
import { MAX_CHARS, hasKw, powerOf } from './rules'
import { botCanAttack, type BotMove } from './bot'
import { playCost } from './contFx'
import { parseEffect } from './effects'
import { other, seeded, shuffleWith, Sim, type Cards, type Defense, type Rng, type Side, type SimState } from './sim'
import type { VCard, VState } from './virtual'

export type SearchOpts = {
  /** Tempo máximo para pensar (ms). */
  ms: number
  /** Máximo de partidas simuladas por decisão (testes usam para não depender da velocidade do computador). */
  sims?: number
  seed?: number
}

const byCard = (a: VCard, b: VCard) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.uid < b.uid ? -1 : 1)
/** Embaralha o que `me` não vê: a ordem do deck e da vida dele; mão, vida e deck do oponente. */
export function hideFrom(s: SimState, me: Side, rng: Rng): SimState {
  const deal = (st: VState, handToo: boolean): VState => {
    const down = st.life.filter((c) => !c.up)
    // Ordem fixa antes de embaralhar: o resultado não depende de onde as cartas escondidas estão de verdade.
    const pool = shuffleWith([...st.deck, ...down, ...(handToo ? st.hand : [])].map(({ uid, id }) => ({ uid, id })).sort(byCard), rng)
    let i = 0
    const life = st.life.map((c) => (c.up ? c : pool[i++]))
    const hand = handToo ? st.hand.map(() => pool[i++]) : st.hand
    return { ...st, life, hand, deck: pool.slice(i) }
  }
  const p: [VState, VState] = [s.p[0], s.p[1]]
  p[me] = deal(p[me], false)
  p[other(me)] = deal(p[other(me)], true)
  return { ...s, p }
}

/** Quanto vale o fim da simulação para `me`: 1 = ganhou, 0 = perdeu. */
function score(sim: Sim, me: Side): number {
  if (sim.winner != null) return sim.winner === me ? 1 : 0
  return 0.5
}

/**
 * Compara as opções por eliminação: todas jogam as mesmas partidas embaralhadas; a cada rodada sai a metade pior.
 * A opção 0 é a do robô de regras fixas e só perde o lugar para uma claramente melhor.
 */
function best<T>(x: Cards, root: SimState, me: Side, options: T[], start: (sim: Sim, o: T) => void, o: SearchOpts): T {
  if (options.length <= 1) return options[0]
  const t0 = performance.now()
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31)
  const maxSims = o.sims ?? Infinity
  const rounds = Math.ceil(Math.log2(options.length))
  const res: number[][] = options.map(() => [])
  let alive = options.map((_, i) => i)
  let used = 0
  const mean = (i: number) => res[i].reduce((a, b) => a + b, 0) / Math.max(1, res[i].length)
  const left = () => used < maxSims && performance.now() - t0 < o.ms
  for (let r = 0; r < rounds && alive.length > 1; r++) {
    const share = (r + 1) / rounds
    // Cada rodada gasta a mesma parte do tempo, com cada vez menos opções.
    while (used < maxSims * share && performance.now() - t0 < o.ms * share) {
      const k = res[alive[0]].length
      const world = hideFrom(root, me, seeded(seed + k * 7919))
      for (const i of alive) {
        const sim = new Sim(x, world, seeded(seed + k * 104729 + 1))
        start(sim, options[i])
        sim.play()
        res[i].push(score(sim, me))
        used++
      }
    }
    if (r < rounds - 1) alive = alive.sort((a, b) => mean(b) - mean(a)).slice(0, Math.ceil(alive.length / 2))
    // A jogada das regras fixas fica até o fim, para comparar.
    if (!alive.includes(0)) alive.push(0)
    if (!left()) break
  }
  const top = [...alive].sort((a, b) => mean(b) - mean(a))[0]
  if (top === 0) return options[0]
  // Diferença nas mesmas partidas: precisa passar do ruído.
  const n = Math.min(res[top].length, res[0].length)
  let sum = 0
  let sq = 0
  for (let i = 0; i < n; i++) {
    const d = res[top][i] - res[0][i]
    sum += d
    sq += d * d
  }
  const avg = sum / Math.max(1, n)
  const err = Math.sqrt(Math.max(0, sq / Math.max(1, n) - avg * avg) / Math.max(1, n))
  return avg > err * 0.5 ? options[top] : options[0]
}

const keyOf = (mv: BotMove) =>
  mv.kind === 'play' ? `p${mv.c.uid}` : mv.kind === 'activate' ? `a${mv.c.uid}` : mv.kind === 'don' ? `d${mv.plan.map((p) => p.uid + p.n).join()}` : mv.kind === 'attack' ? `x${mv.a.uid}>${mv.t.uid}` : 'end'

/** Todas as jogadas que valem a pena testar agora. A primeira é a do robô de regras fixas. */
export function candidates(sim: Sim): BotMove[] {
  const { byId, effects } = sim.x
  const B = sim.active
  const me = sim.cont(B)
  const opp = sim.cont(other(B))
  const card = (c: VCard) => byId.get(c.id)
  const base = sim.baseMove()
  const out: BotMove[] = [base]
  const seen = new Set([keyOf(base)])
  const add = (mv: BotMove, k = keyOf(mv)) => {
    if (seen.has(k)) return
    seen.add(k)
    out.push(mv)
  }
  // Jogar cada carta diferente da mão.
  const ids = new Set(base.kind === 'play' ? [base.c.id] : [])
  for (const c of me.hand) {
    const cd = card(c)
    if (!cd || ids.has(c.id)) continue
    const cost = playCost(cd, me, byId, effects)
    if (cost > me.donActive) continue
    ids.add(c.id)
    if (cd.category === 'Character' && me.chars.length < MAX_CHARS) add({ kind: 'play', c, cost, zone: 'chars' })
    else if (cd.category === 'Stage' && !me.stage) add({ kind: 'play', c, cost, zone: 'stage' })
    else if (cd.category === 'Event' && parseEffect(effects.get(c.id)).some((g) => g.timing === 'main' && g.actions.length)) add({ kind: 'play', c, cost, zone: 'trash' })
  }
  // Ativar efeitos do campo.
  for (const c of [me.leader, me.stage, ...me.chars]) {
    if (!c || sim.tried.has(`act:${c.uid}`)) continue
    const ok = parseEffect(effects.get(c.id)).some(
      (g) =>
        (g.timing === 'activateMain' || g.timing === 'main') &&
        g.actions.length > 0 &&
        (!g.don || (c.don ?? 0) >= g.don) &&
        !(c.opt === sim.turn && /\[Once Per Turn\]/.test(g.text)) &&
        !g.actions.some((a) => a.kind === 'donMinus' || a.kind === 'trashSelf' || (a.kind === 'restSelf' && c.rested)),
    )
    if (ok) add({ kind: 'activate', c })
  }
  if (sim.turn > 2) {
    const attackers = [me.leader, ...me.chars].filter((c): c is VCard => !!c && botCanAttack(c, c === me.leader, { byId, effects, turn: sim.turn, tried: sim.tried }))
    const taunt = opp.chars.find((c) => c.ck?.includes('Provocar'))
    for (const a of attackers) {
      const ap = powerOf(a, card(a), true)
      const eff = effects.get(a.id)
      const active = hasKw(a, eff, 'Ataca ativos')
      const charsOnly = a !== me.leader && a.playedTurn === sim.turn && !hasKw(a, eff, 'Rush')
      const targets = taunt ? [taunt] : [...(opp.leader && !charsOnly ? [opp.leader] : []), ...opp.chars.filter((c) => c.rested || active)]
      let need = 0
      for (const t of targets) {
        const tp = powerOf(t, card(t), false)
        if (ap >= tp) add({ kind: 'attack', a, t, target: t === opp.leader ? 'leader' : 'char' })
        const k = Math.ceil((tp - ap) / 1000)
        if (k > 0 && k <= me.donActive) {
          add({ kind: 'don', plan: [{ uid: a.uid, n: k }] })
          if (!need || k < need) need = k
        }
      }
      // Mais DON!! no atacante, para o oponente gastar mais counter.
      for (const extra of [1, 2, 4]) if (need + extra <= me.donActive) add({ kind: 'don', plan: [{ uid: a.uid, n: need + extra }] })
    }
  }
  add({ kind: 'end' })
  return out
}

/** Jogada do turno escolhida por simulação. */
export function searchMove(x: Cards, s: SimState, o: SearchOpts): BotMove {
  const sim = new Sim(x, s, seeded(1))
  return best(x, s, s.active, candidates(sim), (g, mv) => g.apply(mv), o)
}

/** Defesas que valem a pena testar: nada, cada bloqueador, e os menores conjuntos de counters que seguram. */
export function defenses(sim: Sim): Defense[] {
  const base = sim.baseDefense()
  const out: Defense[] = [base]
  const d = sim.defenseInfo()
  if (!d.target) return out
  const seen = new Set([JSON.stringify([base.blocker, [...base.use].sort()])])
  const add = (v: Defense) => {
    const k = JSON.stringify([v.blocker, [...v.use].sort()])
    if (!seen.has(k)) out.push(v)
    seen.add(k)
  }
  add({ blocker: null, use: [] })
  const cs = [...d.cards, ...d.events.filter((e) => !d.cards.some((c) => c.uid === e.uid))].slice(0, 10)
  for (const def of [null, ...d.blockers]) {
    add({ blocker: def?.uid ?? null, use: [] })
    const need = d.power - (def ?? d.target).power + 1
    if (need <= 0) continue
    const sets: { use: string[]; sum: number; cost: number }[] = []
    for (let mask = 1; mask < 1 << cs.length; mask++) {
      const pick = cs.filter((_, i) => mask & (1 << i))
      const sum = pick.reduce((t, c) => t + c.value, 0)
      const cost = pick.reduce((t, c) => t + c.cost, 0)
      if (sum < need || cost > d.s.donActive) continue
      // Só conjuntos sem carta sobrando.
      if (pick.some((c) => sum - c.value >= need)) continue
      sets.push({ use: pick.map((c) => c.uid), sum, cost })
    }
    sets.sort((a, b) => a.use.length - b.use.length || a.sum - b.sum || a.cost - b.cost)
    for (const v of sets.slice(0, def ? 1 : 4)) add({ blocker: def?.uid ?? null, use: v.use })
  }
  return out
}

/** Defesa escolhida por simulação. */
export function searchDefense(x: Cards, s: SimState, o: SearchOpts): Defense {
  if (!s.battle) return { blocker: null, use: [] }
  const sim = new Sim(x, s, seeded(1))
  return best(x, s, s.battle.defender, defenses(sim), (g, v) => g.defend(v), o)
}
