/**
 * Resolvedor do desafio do dia: existe uma sequência que vence NESTE turno contra qualquer defesa?
 * Diferente do robô difícil (que sorteia o que não vê), aqui tudo está à mostra e a resposta é exata:
 * basta uma jogada boa do atacante, mas ela precisa resistir a todas as defesas.
 * Linhas que dependem da ordem do deck (comprar, olhar o topo, embaralhar) não valem como solução.
 */
import { playCost } from './contFx'
import { botCanAttack, type BotMove } from './bot'
import { effectOptions, searchDefense, searchEffect, searchTrigger } from './botSearch'
import { parseEffect } from './effects'
import { attackBan, hasKw, MAX_CHARS, playBan, powerOf } from './rules'
import { other, seeded, Sim, type Cards, type Defense, type FxAsk, type FxChoice, type FxPoint, type Side, type SimState, type TrigPoint } from './sim'
import type { VCard, VState } from './virtual'

/** Uma jogada do atacante: dar DON!! (se houver) e fazer `mv`. */
export type Step = { don?: { uid: string; n: number }; mv: Exclude<BotMove, { kind: 'end' }> }
type Choice = FxChoice | boolean

/** Passou do limite de tempo ou de posições: não dá para afirmar nada. */
export class TooBig extends Error {}
/** A defesa mexeu em algo escondido (comprou do deck…) ou tem escolhas demais: a posição não serve de desafio. */
export class Unclear extends Error {}
/** O efeito chegou numa escolha ainda não respondida. */
class Need extends Error {
  side: Side
  options: Choice[]
  complete: boolean
  constructor(side: Side, options: Choice[], complete: boolean) {
    super('escolha')
    this.side = side
    this.options = options
    this.complete = complete
  }
}

export type Limits = { nodes?: number; ms?: number; /** Recusa posições em que a defesa depende de algo escondido (usado ao criar desafios). */ strict?: boolean }

const startsWith = (now: VCard[], old: VCard[]) => now.length >= old.length && old.every((c, i) => now[i].uid === c.uid)

export class Lethal {
  nodes = 0
  private x: Cards
  private me: Side
  private o: Limits
  private t0 = performance.now()
  private memo = new Map<string, boolean>()

  constructor(x: Cards, me: Side, o: Limits = {}) {
    this.x = x
    this.me = me
    this.o = o
  }

  private tick() {
    this.nodes++
    if (this.nodes > (this.o.nodes ?? Infinity) || performance.now() - this.t0 > (this.o.ms ?? Infinity)) throw new TooBig()
  }

  /** O atacante vence a partir daqui, seja qual for a defesa? */
  wins(s: SimState): boolean {
    if (s.winner != null) return s.winner === this.me
    if (s.active !== this.me) return false
    const k = keyOf(s)
    const hit = this.memo.get(k)
    if (hit != null) return hit
    this.tick()
    // Enquanto calcula, voltar à mesma posição não conta como progresso.
    this.memo.set(k, false)
    const r = s.battle ? this.defenses(s).every((d) => this.holds(s, d)) : this.steps(s).some((st) => this.stepWins(s, st))
    this.memo.set(k, r)
    return r
  }
  stepWins(s: SimState, st: Step) {
    return this.play(s, (g) => applyStep(g, st), [], true)
  }
  /** O ataque continua vencendo mesmo com esta defesa? */
  holds(s: SimState, d: Defense) {
    return this.play(s, (g) => g.defend(d))
  }

  /**
   * Faz a jogada tentando todas as respostas às escolhas dos efeitos: refaz do começo a cada escolha nova
   * (`tape` = respostas até aqui). Escolha minha: basta uma boa. Do oponente: todas precisam dar certo.
   * `step`: é uma jogada do turno, então precisa mudar alguma coisa (efeito ativado e não usado não conta).
   */
  private play(s: SimState, go: (g: Sim) => void, tape: Choice[] = [], step = false): boolean {
    const r = this.run(s, go, tape)
    if (!(r instanceof Need)) return (!step || r.winner != null || keyOf(r) !== keyOf(s)) && this.clean(s, r) && this.wins(r)
    if (r.side === this.me) return r.options.some((c) => this.play(s, go, [...tape, c], step))
    if (!r.complete && this.o.strict) throw new Unclear()
    return r.options.every((c) => this.play(s, go, [...tape, c], step))
  }
  private run(s: SimState, go: (g: Sim) => void, tape: Choice[]): SimState | Need {
    this.tick()
    const g = new Sim(this.x, { ...s, tried: [] }, seeded(1))
    let i = 0
    const next = (side: Side, options: () => Choice[], complete: boolean) => {
      if (i < tape.length) return tape[i++]
      throw new Need(side, options(), complete)
    }
    for (const side of [0, 1] as Side[])
      g.decider[side] = {
        effect: (_g, _pt, ask) => next(side, () => effectOptions(ask), !(ask.kind === 'pick' && ask.max > 1 && ask.cands.length > 1)) as FxChoice,
        trigger: () => next(side, () => [true, false], true) as boolean,
      }
    try {
      go(g)
    } catch (e) {
      if (e instanceof Need) return e
      throw e
    }
    return { ...g.snapshot(), tried: [] }
  }
  /** A jogada não usou nada que o jogador não vê (deck, a própria vida). */
  private clean(a: SimState, b: SimState): boolean {
    const D = other(this.me)
    if (b.winner == null && !startsWith(b.p[D].deck, a.p[D].deck)) {
      if (this.o.strict) throw new Unclear()
    }
    const old = a.p[this.me]
    const now = b.p[this.me]
    return startsWith(now.deck, old.deck) && !old.life.some((c) => now.hand.some((h) => h.uid === c.uid))
  }

  /** Tudo o que o atacante pode fazer agora. */
  steps(s: SimState): Step[] {
    const { byId, effects } = this.x
    const g = new Sim(this.x, { ...s, tried: [] }, seeded(1))
    const me = g.cont(this.me)
    const opp = g.cont(other(this.me))
    const card = (c: VCard) => byId.get(c.id)
    const out: Step[] = []
    const field = [me.leader, me.stage, ...me.chars].filter((c): c is VCard => !!c)
    const ctx = { byId, effects, turn: s.turn, tried: new Set<string>() }
    // Atacar, com cada quantidade de DON!! que alcança o alvo.
    const taunt = opp.chars.find((c) => c.ck?.includes('Provocar'))
    for (const a of [...me.chars, ...(me.leader ? [me.leader] : [])]) {
      if (!botCanAttack(a, a === me.leader, ctx)) continue
      const eff = effects.get(a.id)
      const ap = powerOf(a, card(a), true)
      const active = hasKw(a, eff, 'Ataca ativos')
      const charsOnly = a !== me.leader && a.playedTurn === s.turn && !hasKw(a, eff, 'Rush')
      const targets = taunt ? [taunt] : [...(opp.leader && !charsOnly ? [opp.leader] : []), ...opp.chars.filter((c) => c.rested || active)]
      for (const t of targets) {
        const target = t === opp.leader ? 'leader' : 'char'
        if (attackBan(me, a, target, card(t))) continue
        const need = Math.max(0, Math.ceil((powerOf(t, card(t), false) - ap) / 1000))
        // Contra Personagem, DON!! a mais não muda nada que ajude a vencer neste turno.
        const top = target === 'leader' ? me.donActive : Math.min(need, me.donActive)
        for (let k = need; k <= top; k++) out.push({ ...(k ? { don: { uid: a.uid, n: k } } : {}), mv: { kind: 'attack', a, t, target } })
      }
    }
    for (const c of field) {
      const segs = parseEffect(effects.get(c.id)).filter((x) => (x.timing === 'activateMain' || x.timing === 'main') && x.actions.length > 0)
      const text = effects.get(c.id) ?? ''
      const dons = [...text.matchAll(/\[DON!! x(\d)\]/g)].map((m) => Number(m[1]) - (c.don ?? 0)).filter((n) => n > 0 && n <= me.donActive)
      const can = segs.filter((x) => !(c.opt === s.turn && /\[Once Per Turn\]/.test(x.text)) && !x.actions.some((a) => (a.kind === 'donMinus' && me.donActive + me.donRested < a.n) || (a.kind === 'restSelf' && c.rested)))
      for (const n of [0, ...new Set(dons)]) if (can.some((x) => (x.don ?? 0) <= (c.don ?? 0) + n)) out.push({ ...(n ? { don: { uid: c.uid, n } } : {}), mv: { kind: 'activate', c } })
      // Só dar DON!!: liga efeitos contínuos "[DON!! x1] …" sem precisar atacar com a carta.
      for (const n of new Set(dons)) out.push({ mv: { kind: 'don', plan: [{ uid: c.uid, n }] } })
    }
    const ids = new Set<string>()
    for (const c of me.hand) {
      const cd = card(c)
      if (!cd || ids.has(c.id)) continue
      ids.add(c.id)
      const cost = playCost(cd, me, byId, effects)
      if (cost > me.donActive || playBan(me, cd)) continue
      if (cd.category === 'Character' && me.chars.length < MAX_CHARS) out.push({ mv: { kind: 'play', c, cost, zone: 'chars' } })
      else if (cd.category === 'Stage') out.push({ mv: { kind: 'play', c, cost, zone: 'stage' } })
      else if (cd.category === 'Event' && parseEffect(effects.get(c.id)).some((x) => x.timing === 'main' && x.actions.length)) out.push({ mv: { kind: 'play', c, cost, zone: 'trash' } })
    }
    return out
  }

  /** Todas as defesas que fazem diferença: cada bloqueio, cada grupo de counters que segura sem carta sobrando, ou nada. */
  defenses(s: SimState): Defense[] {
    const g = new Sim(this.x, { ...s, tried: [] }, seeded(1))
    const d = g.defenseInfo()
    if (!d.target) return [{ blocker: null, use: [] }]
    const out: Defense[] = []
    const seen = new Set<string>()
    const idOf = new Map(d.s.hand.map((c) => [c.uid, c.id]))
    const add = (v: Defense) => {
      const k = `${v.blocker}|${v.use.map((u) => idOf.get(u)).sort().join()}`
      if (!seen.has(k)) out.push(v)
      seen.add(k)
    }
    const cs = [...d.cards, ...d.events.filter((e) => !d.cards.some((c) => c.uid === e.uid))]
    if (cs.length > 12 && this.o.strict) throw new TooBig()
    for (const def of [null, ...d.blockers]) {
      const need = d.power - (def ?? d.target).power + 1
      for (let mask = 1; need > 0 && mask < 1 << Math.min(12, cs.length); mask++) {
        const pick = cs.filter((_, i) => mask & (1 << i))
        const sum = pick.reduce((t, c) => t + c.value, 0)
        if (sum < need || pick.reduce((t, c) => t + c.cost, 0) > d.s.donActive || pick.some((c) => sum - c.value >= need)) continue
        add({ blocker: def?.uid ?? null, use: pick.map((c) => c.uid) })
      }
      add({ blocker: def?.uid ?? null, use: [] })
    }
    return out
  }

  /** A jogada que vence, ou null. */
  solve(s: SimState): Step | null {
    return this.steps(s).find((st) => this.stepWins(s, st)) ?? null
  }
  /** Uma defesa que impede a vitória neste turno, ou null se todas perdem. */
  refute(s: SimState): Defense | null {
    return this.defenses(s).find((d) => !this.holds(s, d)) ?? null
  }
  /** A escolha certa no meio de um efeito, para o lado que decide; null = tanto faz. */
  choose(s: SimState, pt: FxPoint, ask: FxAsk): FxChoice | null {
    const mine = pt.prompt.side === this.me
    return effectOptions(ask).find((c) => this.after(s, pt, c) === mine) ?? null
  }
  private after(s: SimState, pt: FxPoint, first: FxChoice): boolean {
    return this.play(s, (g) => g.resume(pt, first))
  }
  /** Usar o [Trigger] que saiu da vida? null = tanto faz. */
  trigger(s: SimState, pt: TrigPoint): boolean | null {
    const mine = pt.side === this.me
    const r = [true, false].find(
      (use) =>
        this.play(s, (g) => {
          g.queue = [...pt.queue]
          g.triggers(pt.side, pt.cards, use)
          g.drain()
        }) === mine,
    )
    return r ?? null
  }
}

export function applyStep(g: Sim, st: Step) {
  if (st.don) g.apply({ kind: 'don', plan: [st.don] })
  const mv = st.mv
  // A carta mudou ao receber DON!!: usa a versão de agora (poder, palavras-chave).
  const now = (c: VCard, v: VState) => [v.leader, v.stage, ...v.chars].find((x) => x?.uid === c.uid) ?? c
  if (mv.kind === 'attack') g.apply({ ...mv, a: now(mv.a, g.cont(g.active)), t: now(mv.t, g.cont(other(g.active))) })
  else if (mv.kind === 'activate') g.apply({ ...mv, c: now(mv.c, g.cont(g.active)) })
  else g.apply(mv)
}

/** Posição sem o que não muda o resultado (registro, ordem da mão). */
function keyOf(s: SimState): string {
  const c = (v: VCard | null) => (v ? [v.uid, v.rested ? 1 : 0, v.don || 0, v.boost || 0, v.bb || 0, v.lb || 0, v.cm || 0, v.opt ?? '', v.ropt ?? '', v.bt ?? '', v.playedTurn ?? '', v.cnt ?? '', v.tags?.map((t) => t.t).join('/') ?? ''].join(',') : '-')
  const ids = (l: VCard[]) => l.map((v) => v.id).sort().join()
  const side = (v: VState) => [c(v.leader), c(v.stage), v.chars.map(c).join(';'), v.life.map((l) => l.id + (l.up ? '^' : '')).join(), ids(v.hand), ids(v.trash), v.donActive, v.donRested, v.donDeck, v.discardTurn ?? '', v.noOnPlay ?? ''].join('|')
  return `${side(s.p[0])}#${side(s.p[1])}#${s.battle ? JSON.stringify(s.battle) : ''}`
}

export type PuzzleAsk = { kind: 'move' } | { kind: 'defense' } | { kind: 'effect'; pt: FxPoint; ask: FxAsk } | { kind: 'trigger'; pt: TrigPoint }
/** Responde pela tela do desafio (o jogador é o lado 0). Posição grande demais: decide por simulação, como o robô difícil. */
export function puzzleThink(x: Cards, s0: SimState, q: PuzzleAsk, ms: number) {
  const s = { ...s0, tried: [] }
  const L = new Lethal(x, 0, { ms: ms * 0.7 })
  const o = { ms: ms * 0.2 }
  try {
    if (q.kind === 'move') return { step: L.solve(s) }
    // Quando toda defesa perde, o robô se defende do jeito normal.
    if (q.kind === 'defense') return L.refute(s) ?? new Sim(x, s, seeded(1)).baseDefense()
    if (q.kind === 'effect') return L.choose(s, q.pt, q.ask)
    return L.trigger(s, q.pt)
  } catch (e) {
    if (!(e instanceof TooBig)) throw e
    if (q.kind === 'move') return null
    if (q.kind === 'defense') return searchDefense(x, s, o)
    if (q.kind === 'effect') return searchEffect(x, s, q.pt, q.ask, o)
    return searchTrigger(x, s, q.pt, o)
  }
}

/** A dica, em palavras. */
export function stepText(st: Step, name: (c: VCard) => string, leader: string | undefined): string {
  const who = (c: VCard) => (c.uid === leader ? 'seu Líder' : name(c))
  const give = (n: number, u: string) => `dê ${n} DON!! para ${u}`
  const { mv } = st
  if (mv.kind === 'don') return `Agora ${give(mv.plan[0].n, mv.plan[0].uid === leader ? 'seu Líder' : 'a carta que ganha efeito com DON!!')}.`
  if (mv.kind === 'play') return `Agora jogue ${name(mv.c)}.`
  const c = mv.kind === 'attack' ? mv.a : mv.c
  const act = mv.kind === 'attack' ? `ataque ${mv.target === 'leader' ? 'o Líder' : name(mv.t)}` : 'ative o efeito'
  return st.don ? `Agora ${give(st.don.n, who(c))} e ${act} com ${c.uid === leader ? 'ele' : 'essa carta'}.`.replace('ative o efeito com ele', 'ative o efeito dele').replace('ative o efeito com essa carta', 'ative o efeito dela') : mv.kind === 'attack' ? `Agora ${act} com ${who(c)}, sem dar mais DON!!.` : `Agora ative o efeito de ${who(c)}.`
}
