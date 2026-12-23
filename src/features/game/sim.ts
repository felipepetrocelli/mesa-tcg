/**
 * Motor da partida sem tela: aplica jogadas, efeitos, batalhas e trocas de turno direto no estado,
 * com as mesmas funções de regra que a Prática solo usa (virtual, effects, contFx, reactions, replace).
 * Serve para o robô difícil testar jogadas numa cópia da partida (botSearch.ts) e para medir robôs sem navegador.
 * Os dois lados são jogados por `botMove`/`botDefense`; as escolhas dentro de um efeito seguem o robô da janela
 * de efeitos (EffectQueue, modo auto). Mudou como o robô resolve um efeito lá? Mude aqui também.
 */
import type { Card } from '../decks/cards'
import { botChoosesTrash, botDefense, botMove, type BotLevel, type BotMove } from './bot'
import { checkCond, discountText, type ContCtx2, type OppView } from './contFx'
import { battleFirst, battlePicks, chooseOpt, retargetCands, skipBattle, swapCands, type BotBattle } from './botBattle'
import { applyVact, cheapest, detectEffects, endOfTurnPrompts, oppAttackPrompts, promptFor, trashPowerSeg, withCont, type Prompt, type VAct } from './effectRun'
import { EOT_BOTTOM, EOT_TRASH, isOptional, matchesFilter, NEGATED, parseEffect, revealedFilter, type Action, type Gain, type Segment } from './effects'
import { handCounter } from './handCounter'
import { counterEvent, extraPrompt, type CounterEvent } from './counterEvent'
import { deckOut, noPlayByFx, settle, isTurnStart, startOfTurnPrompts, turnStart } from './fieldRules'
import { attackEvents, battleEndEvents, battleEvents, blockEvents, diffMine, diffOpp, isOnce, reactionPrompts, type RxEvent } from './reactions'
import { applyReplace, botPicksReplace, REPLACE_OPS, replaceOptions, replaceVact } from './replace'
import { ATK_COST, costOf, hasKw, hasTag, MAX_CHARS, powerOf } from './rules'
import { canGiveDon, fieldMatches } from './conditions'
import { canTarget, noKoInBattle, wantsLeader, wantsStage } from './targets'
import { applyMod, discardByFx, placeUnder, draw, endBattle, expireTags, findField, flipLife, leaveField, mapCard, moveTo, noteEv, restByFx, setLifeUp, startTurn, takeLife, toPublic, type Aura, type VCard, type VState } from './virtual'

export type Side = 0 | 1
export const other = (sd: Side): Side => (sd === 0 ? 1 : 0)
export type Rng = () => number
export type Cards = { byId: Map<string, Card>; effects: Map<string, string | null> }
/** Batalha em andamento, esperando a defesa. */
export type SimBattle = { atk: string; atkId: string; power: number; doubleAttack: boolean; banish: boolean; unblockable: boolean; target: { kind: 'leader' | 'char'; uid: string }; defender: Side }
/** O que a defesa usa: bloqueador e cartas da mão (counters e eventos). */
export type Defense = { blocker: string | null; use: string[] }
export type SimState = { p: [VState, VState]; active: Side; turn: number; winner: Side | null; tried: string[]; battle: SimBattle | null }

/** Um ponto de decisão no meio de um efeito: onde ele parou e o que ainda está na fila. */
export type FxPoint = { prompt: SidePrompt; segs: Segment[]; si: number; ai: number; done: string[]; failed: number[]; used: boolean; queue: SidePrompt[]; revealed?: VCard | null; last?: Picked }
/** Cartas escolhidas por último ("that card"). */
export type Picked = { uids: string[]; side: 'mine' | 'opp' }
/** O que falta decidir. `base` = o que o robô de regras fixas faria. */
export type FxAsk =
  | { kind: 'use'; base: boolean }
  | { kind: 'opt'; n: number; base?: number }
  | { kind: 'pick'; base: string[]; cands: { uid: string; name: string; cost: number }[]; max: number; exact: boolean; total?: number; distinct?: boolean; known: Known }
export type FxChoice = { kind: 'use'; use: boolean } | { kind: 'opt'; i: number } | { kind: 'pick'; uids: string[] }
/** O que quem decide já viu do próprio deck: as cartas de cima, ou o deck inteiro (procurando nele). */
export type Known = { deckTop?: number; deckSet?: boolean }
/** Cartas de [Trigger] que saíram da vida e esperam decisão. */
export type TrigPoint = { side: Side; cards: VCard[]; queue: SidePrompt[] }
/** Quem decide dentro dos efeitos numa partida de verdade sem tela (scripts/bot-lab.ts). */
export type Decider = { effect: (sim: Sim, pt: FxPoint, ask: FxAsk) => FxChoice | null; trigger: (sim: Sim, pt: TrigPoint) => boolean }

/** O que o robô já sabe do próprio deck ao escolher cartas para esta ação. */
export const knownFor = (a: Action): Known => (a.kind === 'look' ? { deckTop: a.n } : a.kind === 'tutor' || a.kind === 'playMulti' || (a.kind === 'play' && a.from === 'deck') ? { deckSet: true } : {})
/** Tem carta para descartar, DON!! para devolver…? Sem isso a parte não pode ser usada, mesmo querendo. */
export function canPay(seg: Segment, st: VState, uid: string, fits: (c: VCard, filter?: string) => boolean): boolean {
  return seg.actions.every((a) => {
    if (a.kind === 'trashHand') return st.hand.filter((c) => fits(c, a.filter)).length >= a.n
    if (a.kind === 'donMinus') return st.donActive + st.donRested >= a.n
    if (a.kind === 'restDon') return st.donActive >= a.n
    if (a.kind === 'restSelf') return !findField(st, uid)?.rested
    if (a.kind === 'trashAllLife') return st.life.length > 0
    if (a.kind === 'revealHand') return st.hand.filter((c) => fits(c, a.filter)).length >= a.n
    if (a.kind === 'lifeFlip' && a.pay) return flipLife(st, a.up, a.all ? 'all' : (a.n ?? 1))[1] > 0
    if (a.kind === 'swapBase' && !a.opp) return st.chars.filter((c) => fits(c, a.filter)).length >= (a.leader ? 1 : 2)
    return true
  })
}

/** Pergunta "quais cartas?" para esta ação; null = não há o que escolher (mostrar cartas da mão dá no mesmo com qualquer uma). */
export function askPick(a: Action, base: string[], cands: VCard[], max: number, exact: boolean, { byId, effects }: Cards): FxAsk | null {
  if (!cands.length || a.kind === 'revealHand' || (a.kind === 'target' && a.all)) return null
  const filt = a.kind === 'look' || a.kind === 'trashHand' || a.kind === 'handToLife' ? a.filter : undefined
  const ok = (c: VCard) => !filt || (!!byId.get(c.id) && matchesFilter(byId.get(c.id)!, effects.has(`trigger:${c.id}`), filt))
  return {
    kind: 'pick',
    base,
    cands: cands.filter(ok).map((c) => ({ uid: c.uid, name: byId.get(c.id)?.name ?? c.id, cost: costOf(c, byId.get(c.id)?.cost ?? 0) })),
    max,
    exact,
    total: a.kind === 'target' || a.kind === 'play' ? a.totalCost : undefined,
    distinct: a.kind === 'playMulti',
    known: knownFor(a),
  }
}

/** Sorteio com semente (mulberry32): a mesma semente repete a mesma partida. */
export function seeded(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function shuffleWith<T>(a: T[], rng: Rng): T[] {
  const r = a.slice()
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

export type SidePrompt = Prompt & { side: Side }
type Cand = { c: VCard; side: 'mine' | 'opp'; where: 'field' | 'hand' | 'trash' | 'deck' | 'life' }
type Choosing = { a: Action; cands: Cand[]; max: number; exact?: boolean; picked?: string[] }
type TargetA = Extract<Action, { kind: 'target' }>
/** Partes que rodam sozinhas quando obrigatórias (mesma lista da janela de efeitos). */
const AUTO = new Set<Action['kind']>(['draw', 'mill', 'selfPower'])
const donOf = (x: VState) => x.donActive + x.donRested + [x.leader, ...x.chars].reduce((t, c) => t + (c?.don ?? 0), 0)
/** Como um lado vê o tabuleiro do outro (condições, filtros, efeitos contínuos). */
const view = (s: VState, aura?: Aura): OppView & { aura?: Aura } => ({ life: s.life.length, hand: s.hand.length, don: donOf(s), chars: s.chars, leader: s.leader, aura })

export class Sim {
  p: [VState, VState]
  active: Side
  turn: number
  winner: Side | null
  battle: SimBattle | null
  tried: Set<string>
  x: Cards
  rng: Rng
  level: [BotLevel, BotLevel]
  queue: SidePrompt[] = []
  /** Decisão imposta à próxima escolha do efeito (é a opção que está sendo testada). */
  force: FxChoice | null = null
  decider: [Decider | null, Decider | null] = [null, null]
  private memo: { a: VState; b: VState; active: Side; v: [VState | null, VState | null] } | null = null

  constructor(x: Cards, s: SimState, rng: Rng, level: [BotLevel, BotLevel] = ['normal', 'normal']) {
    this.x = x
    this.rng = rng
    this.level = level
    this.p = [s.p[0], s.p[1]]
    this.active = s.active
    this.turn = s.turn
    this.winner = s.winner
    this.battle = s.battle
    this.tried = new Set(s.tried)
  }

  snapshot(): SimState {
    return { p: [this.p[0], this.p[1]], active: this.active, turn: this.turn, winner: this.winner, tried: [...this.tried], battle: this.battle }
  }

  /** Estado de um lado com os efeitos contínuos aplicados (poder, custo e palavras-chave do momento). */
  cont(sd: Side): VState {
    const m = this.memo
    if (!m || m.a !== this.p[0] || m.b !== this.p[1] || m.active !== this.active) this.memo = { a: this.p[0], b: this.p[1], active: this.active, v: [null, null] }
    const v = this.memo!.v
    const hit = v[sd]
    if (hit) return hit
    const { byId, effects } = this.x
    const st = this.p[sd]
    const ot = this.p[other(sd)]
    const aura = withCont(ot, effects, byId, this.active !== sd, view(st)).aura
    return (v[sd] = withCont(st, effects, byId, this.active === sd, view(ot, aura)))
  }

  private fireRx(sd: Side, events: RxEvent[], st = this.p[sd]) {
    if (!events.length) return
    for (const f of reactionPrompts(st, events, this.x.byId, this.x.effects, this.active === sd, this.turn)) this.queue.push({ ...f, side: sd })
  }
  private push(p: Prompt | null, sd: Side) {
    if (p) this.queue.push({ ...p, side: sd })
  }
  /** Troca o estado de um lado e percebe os efeitos que isso dispara. */
  private set(sd: Side, next: VState, log = '') {
    // log: 'KO' = quem saiu do campo foi nocauteado; 'usou o evento' = evento da mão (as mesmas marcas do registro da tela).
    const prev = this.p[sd]
    if (prev === next) return
    const { byId, effects } = this.x
    next = settle(prev, next, effects)
    for (const f of detectEffects(prev, next, log, byId, effects, this.active === sd)) this.queue.push({ ...f, side: sd })
    this.fireRx(sd, diffMine(prev, next), next)
    this.fireRx(other(sd), diffOpp(toPublic(prev), toPublic(next), byId))
    this.p[sd] = next
    this.checkDeck(sd)
  }
  /** Deck vazio: perde na hora (ou vence, OP03-040); o OP15-022 só perde no fim do turno (`end`). */
  private checkDeck(sd: Side, end = false) {
    if (this.winner != null) return
    const r = deckOut(this.p[sd], this.x.effects)
    if (r === 'win') this.winner = sd
    else if (r === 'lose' || (r === 'later' && end)) this.winner = other(sd)
  }

  /** Efeito de `sd` no tabuleiro do outro lado (com as substituições "instead" decididas pelo dono). */
  private onOpp(sd: Side, a: VAct) {
    const os = other(sd)
    const { byId, effects } = this.x
    let st = this.p[os]
    if (a.op === 'choose') {
      if (botChoosesTrash(st.hand.length, a.trash ?? 1)) this.onOpp(sd, { op: 'handTrash', n: a.trash })
      else this.set(sd, applyVact(this.p[sd], { op: 'draw', n: a.n }, byId).next)
      return
    }
    // Com o sorteio da simulação, para a mesma semente repetir a mesma partida.
    if (a.op === 'handShuffle') return this.set(os, { ...st, hand: [], deck: shuffleWith([...st.deck, ...st.hand], this.rng) })
    let rest = a
    if (REPLACE_OPS.includes(a.op)) {
      for (const u of a.uids ?? []) {
        const opts = replaceOptions(st, u, a.op, 'effect', this.active === os, this.turn, byId, effects, view(this.p[sd]), a.srcId)
        const pick = opts.length ? botPicksReplace(st, opts, byId) : null
        if (!pick) continue
        // Custo "rest 1 of your opponent's Characters": vale no tabuleiro de quem usou o efeito.
        const back = replaceVact(st, pick, byId)
        st = applyReplace(st, pick, this.turn, byId)
        if (back) this.set(sd, applyVact(this.p[sd], back, byId).next)
        rest = { ...rest, uids: (rest.uids ?? []).filter((x) => x !== u) }
      }
      if (!rest.uids?.length) return this.set(os, st)
    }
    this.set(os, applyVact(st, rest, byId).next, a.op === 'ko' ? 'KO' : '')
  }

  /** Resolve todos os efeitos na fila (com limite, para combinações sem fim). */
  drain() {
    for (let i = 0; this.queue.length && this.winner == null && i < 60; i++) {
      const pr = this.queue.shift()!
      new EffectRunner(this, pr).run()
    }
    this.queue = []
  }

  /** @internal usado pelo resolvedor de efeitos. */
  _set(sd: Side, next: VState, log?: string) {
    this.set(sd, next, log)
  }
  /** @internal */
  _onOpp(sd: Side, a: VAct) {
    this.onOpp(sd, a)
  }
  /** @internal A batalha aberta, como as regras fixas de batalha (botBattle.ts) a veem. */
  _battle(sd: Side): BotBattle | null {
    const b = this.battle
    return b && { atk: b.atk, target: b.target.uid, doubleAttack: b.doubleAttack, defending: b.defender === sd }
  }
  /** @internal O ataque passa a mirar esta carta do defensor. */
  _retarget(c: VCard) {
    const b = this.battle
    if (!b || b.target.uid === c.uid) return
    const kind = this.p[b.defender].leader?.uid === c.uid ? 'leader' : 'char'
    this.battle = { ...b, target: { kind, uid: c.uid } }
    if (kind === 'leader') return
    const ev = battleEvents({ uid: b.atk, id: b.atkId }, c)
    this.fireRx(b.defender, ev.def)
    this.fireRx(other(b.defender), ev.atk)
  }

  /** Faz uma jogada do turno. Ataque abre `battle` (a defesa vem em `defend`). */
  apply(mv: BotMove) {
    const B = this.active
    const raw = this.p[B]
    const { effects } = this.x
    if (mv.kind === 'play') {
      this.tried.add(`play:${mv.c.uid}`)
      let next = moveTo({ ...raw, donActive: raw.donActive - mv.cost, donRested: raw.donRested + mv.cost }, mv.c.uid, mv.zone)
      if (mv.zone !== 'trash') next = mapCard(next, mv.c.uid, (c) => ({ ...c, playedTurn: this.turn }))
      this.set(B, next, mv.zone === 'trash' ? 'usou o evento' : '')
    } else if (mv.kind === 'activate') {
      this.tried.add(`act:${mv.c.uid}`)
      if (!mv.c.rested) this.tried.add(`act2:${mv.c.uid}`)
      this.push(promptFor(mv.c, ['activateMain', 'main'], effects, this.turn), B)
    } else if (mv.kind === 'don') {
      this.tried.add('don')
      let next = raw
      for (const { uid, n } of mv.plan) {
        if (n > next.donActive || !findField(raw, uid)) continue
        next = { ...mapCard(next, uid, (x) => ({ ...x, don: (x.don ?? 0) + n })), donActive: next.donActive - n }
      }
      this.set(B, next)
    } else if (mv.kind === 'attack') {
      this.tried.add(`atk:${mv.a.uid}`)
      this.attack(B, mv.a, mv.t, mv.target)
    } else return this.passTurn()
    this.drain()
  }

  private attack(sd: Side, a: VCard, t: VCard, kind: 'leader' | 'char') {
    const { byId, effects } = this.x
    const eff = effects.get(a.id)
    this.battle = {
      atk: a.uid,
      atkId: a.id,
      power: powerOf(a, byId.get(a.id), true),
      doubleAttack: hasKw(a, eff, 'Double Attack'),
      banish: hasKw(a, eff, 'Banish'),
      unblockable: hasKw(a, eff, 'Unblockable'),
      target: { kind, uid: t.uid },
      defender: other(sd),
    }
    this.p[sd] = mapCard(this.p[sd], a.uid, (x) => ({ ...x, rested: true, ...(kind === 'char' ? { bt: this.turn } : {}) }))
    if (hasTag(a, ATK_COST)) for (const u of cheapest(this.p[sd].hand, 2, byId)) this.p[sd] = discardByFx(this.p[sd], u, 'opp')
    this.push(promptFor(a, 'whenAttacking', effects, this.turn), sd)
    const ev = attackEvents(a, t, kind)
    this.fireRx(sd, [...ev.atk, { kind: 'rested', uid: a.uid }])
    this.fireRx(other(sd), ev.def)
    for (const f of oppAttackPrompts(this.p[other(sd)], effects, this.turn)) this.queue.push({ ...f, side: other(sd) })
  }

  private battleCtx(D: Side, s: VState): ContCtx2 {
    return { s, opp: view(this.p[other(D)]), myTurn: this.active === D, byId: this.x.byId, effects: this.x.effects, turn: this.turn }
  }

  /** O que o defensor tem para usar agora: poder do ataque, bloqueadores, counters e eventos. */
  defenseInfo() {
    const b = this.battle!
    const { byId, effects } = this.x
    const s = this.cont(b.defender)
    const at = this.cont(other(b.defender))
    const attacker = [at.leader, ...at.chars].find((c) => c?.uid === b.atk) ?? null
    const eff = effects.get(b.atkId)
    const power = attacker ? powerOf(attacker, byId.get(attacker.id), true) : b.power
    const doubleAttack = b.doubleAttack || hasKw(attacker, eff, 'Double Attack')
    const banish = b.banish || hasKw(attacker, eff, 'Banish')
    const unblockable = b.unblockable || hasKw(attacker, eff, 'Unblockable')
    const noBlock = (attacker?.tags ?? []).map((t) => /^Sem \[Blocker\] (≥|≤)(\d+)( custo)?$/.exec(t.t ?? '')).filter((m): m is RegExpExecArray => !!m)
    const allowed = (c: VCard) =>
      noBlock.every((m) => {
        const v = m[3] ? costOf(c, byId.get(c.id)?.cost ?? 0) : powerOf(c, byId.get(c.id), false)
        return m[1] === '≥' ? v < Number(m[2]) : v > Number(m[2])
      })
    const info = (c: VCard) => ({ uid: c.uid, power: powerOf(c, byId.get(c.id), false), cost: byId.get(c.id)?.cost ?? 0 })
    const target = findField(s, b.target.uid)
    const blockers = unblockable ? [] : s.chars.filter((c) => !c.rested && c.uid !== b.target.uid && hasKw(c, effects.get(c.id), 'Blocker', 'Bloqueador') && allowed(c)).map(info)
    const cards = s.hand.map((c) => ({ uid: c.uid, value: handCounter(c, s, byId, effects), cost: 0 })).filter((c) => c.value > 0)
    const usable = s.hand
      .map((c) => {
        const e = counterEvent(c, byId.get(c.id), target, this.battleCtx(b.defender, s))
        return e && { ...e, uid: c.uid }
      })
      .filter((e): e is NonNullable<typeof e> => !!e && e.payTrash <= s.hand.length - 1 && e.payDon <= s.donActive + s.donRested)
    const events = usable.filter((e) => e.value > 0)
    /** Eventos [Counter] que não dão poder (mudar o alvo, K.O. …). */
    const plays = usable.filter((e) => !e.value && !!e.extra && e.cost <= s.donActive)
    return { s, power, doubleAttack, banish, target: target ? info(target) : null, targetIsLeader: s.leader?.uid === b.target.uid, blockers, cards, events, plays }
  }

  /** Defesa do robô de regras fixas para a batalha atual. */
  baseDefense(): Defense {
    const d = this.defenseInfo()
    if (!d.target) return { blocker: null, use: [] }
    return botDefense({
      atk: d.power,
      doubleAttack: d.doubleAttack,
      targetIsLeader: d.targetIsLeader,
      life: d.s.life.length,
      target: d.target,
      blockers: d.blockers,
      counters: [...d.cards, ...d.events],
      don: d.s.donActive,
      level: this.level[this.battle!.defender],
    })
  }

  /** Conclui a batalha com a defesa escolhida: counters, dano, KO, [Trigger] e reações. */
  defend(def: Defense) {
    const b = this.battle
    if (!b) return
    const { byId, effects } = this.x
    const D = b.defender
    const A = other(D)
    if (def.blocker) {
      const c = this.p[D].chars.find((x) => x.uid === def.blocker)
      if (c) {
        this.p[D] = mapCard(this.p[D], c.uid, (x) => ({ ...x, rested: true }))
        this.push(promptFor(c, 'onBlock', effects, this.turn), D)
        // O bloqueador entrou no lugar do alvo: agora é com ele que o atacante batalha.
        const ev = blockEvents({ uid: b.atk, id: b.atkId }, c)
        this.p[A] = mapCard(this.p[A], b.atk, (x) => ({ ...x, bt: this.turn }))
        this.fireRx(D, [{ kind: 'rested', side: 'mine', uid: c.uid }, ...ev.def])
        this.fireRx(A, ev.atk)
        this.drain()
        if (this.winner != null) return
      }
    }
    let targetUid = def.blocker ?? b.target.uid
    // Eventos [Counter] com mais efeito ("Then, draw 1 card", "K.O. up to 1 …"): resolvem antes do dano.
    let evPower = 0
    let evUsed = false
    for (const u of def.use) {
      const s0 = this.cont(D)
      const hc = s0.hand.find((h) => h.uid === u)
      const e = hc && counterEvent(hc, byId.get(hc.id), findField(s0, targetUid), this.battleCtx(D, s0))
      if (!e?.extra) continue
      const paid = this.payEvent(this.p[D], e, def.use)
      if (!paid) continue
      this.set(D, paid)
      evPower += e.value
      evUsed = true
      this.push(extraPrompt(e), D)
      this.drain()
      if (this.winner != null) return
      // O evento pode ter mudado o alvo do ataque (EB01-038).
      if (!def.blocker) targetUid = this.battle!.target.uid
    }
    const aimed = this.battle!.target.kind
    const finish = () => {
      this.battle = null
      this.p = [endBattle(this.p[0]), endBattle(this.p[1])]
    }
    // O atacante ou o alvo saiu de campo antes do dano: a batalha acaba sem dano.
    if (!findField(this.p[A], b.atk) || !findField(this.p[D], targetUid)) return finish()
    const d = this.defenseInfo()
    this.battle = null
    const s = d.s
    const target = findField(s, targetUid)!
    let n = s
    const isLeader = s.leader?.uid === target.uid
    const texts: string[] = []
    if (def.blocker) texts.push('bloqueou com')
    if (evUsed) texts.push('evento x (pagou')
    let defPower = powerOf(target, byId.get(target.id), false) + evPower
    for (const c of d.cards) {
      if (!def.use.includes(c.uid)) continue
      n = moveTo(n, c.uid, 'trash')
      defPower += c.value
    }
    for (const e of d.events) {
      if (!def.use.includes(e.uid) || d.cards.some((c) => c.uid === e.uid)) continue
      const paid = this.payEvent(n, e, def.use)
      if (!paid) continue
      n = paid
      defPower += e.value
      texts.push('evento x (pagou')
    }
    const hit = d.power >= defPower
    const triggers: VCard[] = []
    let defeated = false
    let battleKo = false
    if (hit && isLeader) {
      const save = s.chars.find((c) => /If you would take damage, you may trash this Character instead/.test(effects.get(c.id) ?? ''))
      if (save && n.life.length <= 2 && n.chars.some((c) => c.uid === save.uid)) n = moveTo(n, save.uid, 'trash')
      else
        for (let i = 0; i < (d.doubleAttack ? 2 : 1); i++) {
          if (!n.life.length) {
            defeated = true
            break
          }
          const top = n.life[n.life.length - 1]
          n = { ...n, life: n.life.slice(0, -1), ...(d.banish ? { trash: [...n.trash, top] } : { hand: [...n.hand, top] }) }
          if (!d.banish && effects.get(`trigger:${top.id}`)) triggers.push(top)
        }
    } else if (hit && !noKoInBattle(target, byId.get(b.atkId), effects)) {
      const opts = replaceOptions(s, target.uid, 'ko', 'battle', this.active === D, this.turn, byId, effects, view(this.p[A]), b.atkId).filter((o) => !o.costs.some((c) => c.kind === 'restOpp'))
      const ro = opts.length ? botPicksReplace(n, opts, byId) : null
      if (ro) n = applyReplace(n, ro, this.turn, byId)
      else {
        n = leaveField(n, target.uid, 'ko', 'battle', b.atkId)
        battleKo = true
        texts.push('KO')
      }
    }
    // [Trigger] só da vida que foi mesmo para a mão (ST13-003 manda a virada para cima ao deck).
    n = endBattle(settle(this.p[D], n, effects))
    this.p[A] = endBattle(this.p[A])
    if (defeated) {
      this.p[D] = n
      this.winner = A
      return
    }
    // Mesma ordem da tela: efeitos do defensor, reações dos dois, depois os [Trigger].
    const prev = this.p[D]
    // Como na tela, o dano conta pelo alvo original do ataque.
    const leaderHit = hit && aimed === 'leader'
    for (const f of detectEffects(prev, n, texts.join(' '), byId, effects, this.active === D)) this.queue.push({ ...f, side: D })
    const ends = isLeader ? { atk: [], def: [] } : battleEndEvents(findField(this.p[A], b.atk), target, !findField(n, target.uid), this.p[A].leader?.uid === b.atk)
    this.fireRx(D, [...diffMine(prev, n), ...ends.def, ...(leaderHit ? [{ kind: 'damage', side: 'mine' } as RxEvent] : [])], n)
    const ev = diffOpp(toPublic(prev), toPublic(n), byId)
    if (leaderHit) ev.push({ kind: 'damage', side: 'opp', attackerUid: b.atk })
    if (battleKo) ev.push({ kind: 'battleKo', attackerUid: b.atk })
    this.fireRx(A, [...ev, ...ends.atk])
    this.p[D] = n
    this.checkDeck(D)
    this.drain()
    this.triggers(D, triggers)
  }

  /** Cartas de [Trigger] que saíram da vida: ativa (ou guarda na mão). `first` impõe a decisão da primeira. */
  triggers(D: Side, cards: VCard[], first?: boolean) {
    const A = other(D)
    for (const [i, c] of cards.entries()) {
      const pr = promptFor(c, 'trigger', this.x.effects)
      if (!pr?.segs.some((g) => g.actions.length) || !this.p[D].hand.some((h) => h.uid === c.uid)) continue
      const use = i === 0 && first != null ? first : (this.decider[D]?.trigger(this, { side: D, cards: cards.slice(i), queue: [...this.queue] }) ?? true)
      if (!use) continue
      this.p[D] = noteEv(moveTo(this.p[D], c.uid, 'trash'), { op: 'trigger', by: 'mine', uid: c.uid, id: c.id })
      this.push(pr, D)
      this.fireRx(D, [{ kind: 'trigger', side: 'mine' }])
      this.fireRx(A, [{ kind: 'trigger', side: 'opp' }])
      this.drain()
    }
  }

  /** Paga um Evento [Counter]: DON!!, descartes (as cartas de menor counter que não vão ser usadas) e DON!! devolvidos. null = não dá. */
  private payEvent(n: VState, e: CounterEvent, use: string[]): VState | null {
    const { byId, effects } = this.x
    const hc = (c: VCard) => handCounter(c, n, byId, effects)
    const free = n.hand.filter((h) => !use.includes(h.uid)).sort((a, z) => hc(a) - hc(z))
    if (free.length < e.payTrash || e.cost > n.donActive) return null
    n = noteEv(moveTo({ ...n, donActive: n.donActive - e.cost, donRested: n.donRested + e.cost }, e.c.uid, 'trash'), { op: 'event', by: 'mine', uid: e.c.uid, id: e.c.id })
    for (const h of free.slice(0, e.payTrash)) n = moveTo(n, h.uid, 'trash')
    if (!e.payDon) return n
    const fa = Math.min(e.payDon, n.donActive)
    const fr = Math.min(e.payDon - fa, n.donRested)
    return { ...n, donActive: n.donActive - fa, donRested: n.donRested - fr, donDeck: n.donDeck + fa + fr }
  }

  passTurn(eotDone = false, sotDone = false) {
    // [End of Your Turn] do Líder, Estágio e Personagens, antes de o turno passar.
    if (!eotDone) for (const f of endOfTurnPrompts(this.p[this.active], this.x.effects, this.turn)) this.queue.push({ ...f, side: this.active })
    this.drain()
    // OP15-022: com o deck vazio, perde no fim do turno.
    this.checkDeck(this.active, true)
    this.checkDeck(other(this.active), true)
    if (this.winner != null) return
    const extra = !!this.p[this.active].extraTurn
    const next: Side = extra ? this.active : other(this.active)
    const turn = this.turn + 1
    const clear = (st: VState): VState => {
      const c = <T extends VCard | null>(v: T): T => (v && v.boost ? { ...v, boost: 0 } : v)
      const e = expireTags(st, turn)
      return { ...e, leader: c(e.leader), stage: c(e.stage), chars: e.chars.map(c) }
    }
    this.p = [clear(this.p[0]), clear(this.p[1])]
    if (extra) this.p[this.active] = { ...this.p[this.active], extraTurn: undefined }
    this.active = next
    this.turn = turn
    this.tried = new Set()
    // "at the start of your turn": antes de desvirar e comprar.
    if (!sotDone) for (const f of startOfTurnPrompts(this.cont(next), view(this.p[other(next)]), this.x.byId, this.x.effects)) this.queue.push({ ...f, side: next })
    this.drain()
    if (this.winner != null) return
    this.beginTurn()
  }

  /** Desvira, compra e recebe DON!!. */
  private beginTurn() {
    const next = this.active
    const { turn } = this
    this.p[next] = startTurn(this.p[next], { first: false, turn, ...turnStart(this.cont(next), this.cont(next).aura, this.cont(other(next)).aura, this.x.byId, this.x.effects) })
    this.checkDeck(next)
  }

  /** Continua um efeito parado numa decisão e depois a fila (e o fim do turno, se era um efeito dele). */
  resume(pt: FxPoint, choice: FxChoice) {
    this.queue = [...pt.queue]
    this.force = choice
    new EffectRunner(this, pt.prompt, pt).run()
    this.force = null
    this.drain()
    if (pt.prompt.timing === 'endOfTurn' && this.winner == null) this.passTurn(true)
    // "At the start of your turn": na tela o turno ainda é o anterior; no motor já é o novo, só falta desvirar e comprar.
    if (this.winner == null && isTurnStart(pt.prompt)) {
      if (this.active === pt.prompt.side) this.beginTurn()
      else this.passTurn(true, true)
    }
  }

  /** Próxima jogada do robô de regras fixas. */
  baseMove(): BotMove {
    const B = this.active
    return botMove(this.cont(B), this.cont(other(B)), { byId: this.x.byId, effects: this.x.effects, turn: this.turn, tried: this.tried, level: this.level[B] })
  }

  /** Um passo com os robôs de regras fixas dos dois lados. */
  step() {
    if (this.battle) this.defend(this.baseDefense())
    else this.apply(this.baseMove())
  }

  /** Joga até acabar ou até o começo do turno `untilTurn`. */
  play(untilTurn = 60, maxSteps = 1500) {
    for (let i = 0; this.winner == null && this.turn < untilTurn && i < maxSteps; i++) this.step()
  }
}

/** Resolve um efeito sozinho, na mesma ordem e com as mesmas escolhas do robô na janela de efeitos. */
class EffectRunner {
  private sim: Sim
  private pr: SidePrompt
  private sd: Side
  private segs: Segment[]
  private failed = new Set<number>()
  private done = new Set<string>()
  private used = false
  private si = 0
  private ai = 0
  private resumed = false
  constructor(sim: Sim, pr: SidePrompt, pt?: FxPoint) {
    this.sim = sim
    this.pr = pr
    this.sd = pr.side
    this.segs = [...(pt?.segs ?? pr.segs)]
    if (!pt) return
    this.failed = new Set(pt.failed)
    this.done = new Set(pt.done)
    this.used = pt.used
    this.si = pt.si
    this.ai = pt.ai
    this.revealed = pt.revealed ?? null
    if (pt.last) this.lastPicked = pt.last
    this.resumed = true
  }
  /** Decide aqui? Primeiro a opção em teste; depois quem joga de verdade; null = regras fixas. */
  private decide(ask: FxAsk): FxChoice | null {
    const { sim } = this
    if (sim.force) {
      const f = sim.force
      sim.force = null
      return f.kind === ask.kind ? f : null
    }
    const d = sim.decider[this.sd]
    if (!d) return null
    return d.effect(sim, { prompt: this.pr, segs: [...this.segs], si: this.si, ai: this.ai, done: [...this.done], failed: [...this.failed], used: this.used, queue: [...sim.queue], revealed: this.revealed, last: this.lastPicked }, ask)
  }
  private get s() {
    return this.sim.cont(this.sd)
  }
  private set(n: VState, log?: string) {
    this.sim._set(this.sd, n, log)
  }
  private card(id: string) {
    return this.sim.x.byId.get(id)
  }
  private fits(c: VCard, filter: string | undefined) {
    const cd = this.card(c.id)
    return !filter || (!!cd && matchesFilter(cd, this.sim.x.effects.has(`trigger:${c.id}`), filter))
  }

  run() {
    const { pr, sim } = this
    if (!this.resumed)
      pr.segs.forEach((seg, si) => {
        if (isOptional(seg) || !seg.actions.length || !seg.actions.every((a) => AUTO.has(a.kind) && !(a.kind === 'selfPower' && a.asOppLeader))) return
        seg.actions.forEach((a, ai) => {
          this.act(a, si)
          this.done.add(`${si}:${ai}`)
        })
        this.used = true
      })
    for (; this.si < this.segs.length && this.si < 12; this.si++, this.ai = 0) {
      const { si } = this
      const seg = this.segs[si]
      if (this.failed.has(si) || !seg.actions.length || seg.actions.every((_, ai) => this.done.has(`${si}:${ai}`))) continue
      if (this.ai === 0 && !this.uses(seg)) continue
      for (; this.ai < seg.actions.length; this.ai++) {
        if (this.failed.has(si) || sim.winner != null) break
        if (this.actCond(seg.actions[this.ai]) === false) continue
        this.act(seg.actions[this.ai], si)
        this.done.add(`${si}:${this.ai}`)
        if (!this.failed.has(si)) this.used = true
      }
    }
    if (this.used && pr.segs.some((g) => isOnce(g.text))) sim.p[this.sd] = mapCard(sim.p[this.sd], pr.uid, (c) => ({ ...c, opt: sim.turn }))
  }

  /** Usa esta parte? Obrigatória: a regra fixa. Opcional: quem decide pode mudar, se a condição vale e o custo dá. */
  private uses(seg: Segment): boolean {
    const base = !this.skip(seg)
    if (!this.sim.force && !this.sim.decider[this.sd]) return base
    // Retomando numa escolha (alvo ou opção) da 1ª ação: o "usar" já foi decidido.
    if (this.sim.force && this.sim.force.kind !== 'use') return true
    if (!(isOptional(seg) || seg.actions.some((a) => a.kind === 'swapBase')) || this.condFalse(seg) || !canPay(seg, this.s, this.pr.uid, (c, f) => this.fits(c, f))) return base
    const c = this.decide({ kind: 'use', base })
    return c?.kind === 'use' ? c.use : base
  }

  private skip(seg: Segment): boolean {
    const st = this.s
    if (seg.text.startsWith(EOT_TRASH) || seg.text.startsWith(EOT_BOTTOM) || seg.actions.some((a) => a.kind === 'donMatch')) return false
    // Efeitos que mudam a batalha: conta o que se perde com e sem eles. Partes criadas no caminho (opção escolhida) já foram decididas.
    if (this.si < this.pr.segs.length && !this.condFalse(seg) && canPay(seg, st, this.pr.uid, (c, f) => this.fits(c, f))) {
      const v = skipBattle(seg, this.ctx(), this.sim._battle(this.sd), { uid: this.pr.uid, id: this.pr.id })
      if (v != null) return v
    }
    if (seg.actions.some((a) => a.kind === 'donMinus' || a.kind === 'trashSelf' || a.kind === 'selfBounce')) return true
    if (seg.actions.some((a) => a.kind === 'swapBase' || a.kind === 'revealHand' || a.kind === 'lifeFlip') && !canPay(seg, st, this.pr.uid, (c, f) => this.fits(c, f))) return true
    const th = seg.actions.find((a) => a.kind === 'trashHand')
    if (th && th.kind === 'trashHand' && (st.hand.length <= th.n || st.hand.filter((c) => this.fits(c, th.filter)).length < th.n)) return true
    if (seg.actions.some((a) => a.kind === 'restSelf') && findField(st, this.pr.uid)?.rested) return true
    if (this.condFalse(seg)) return true
    const op = this.sim.cont(other(this.sd))
    return seg.actions.some((a) => a.kind === 'trashAllLife') && (st.life.length > 2 || op.chars.length < st.chars.length + 2)
  }

  /** A condição "If …" da parte não vale agora? */
  private condFalse(seg: Segment): boolean {
    const st = this.s
    const m = /(?:^|: |\] )If ((?:\[[^\]]*\]|[^,.[])+),/.exec(seg.text)
    if (!m) return false
    const me = findField(st, this.pr.uid) ?? { uid: this.pr.uid, id: this.pr.id }
    return checkCond(m[1], me, this.card(this.pr.id), { ...this.ctx(), s: st }) === false
  }

  /** Tabuleiros como as condições e os filtros veem agora (mesmo contexto da janela de efeitos). */
  private ctx(): ContCtx2 {
    const { byId, effects } = this.sim.x
    return { s: this.s, opp: view(this.sim.cont(other(this.sd))), myTurn: this.sim.active === this.sd, byId, effects, turn: this.sim.turn }
  }
  /** Carta em campo combina com a descrição ("{Navy} type Character with a cost of 4 or less")? */
  private okField(c: VCard, filter: string): boolean {
    return fieldMatches(c, filter, this.ctx(), true, this.pr.uid) === true
  }
  private okTarget(a: TargetA, c: VCard, mine: boolean): boolean {
    return canTarget(a, c, mine, { uid: this.pr.uid, id: this.pr.id }, this.ctx())
  }
  /** Carta revelada do topo ("If the revealed card …") e cartas escolhidas por último ("that card"). */
  private revealed: VCard | null = null
  private lastPicked: Picked = { uids: [], side: 'mine' }
  /** Condição de uma ação: false = não usa. */
  private actCond(a: Action): boolean | null {
    if (!a.cond) return null
    if (/^(?:the revealed card|that card)\b/.test(a.cond) && revealedFilter(a.cond) != null) {
      const cd = this.revealed && this.card(this.revealed.id)
      return !!cd && matchesFilter(cd, this.sim.x.effects.has(`trigger:${this.revealed!.id}`), revealedFilter(a.cond)!)
    }
    return checkCond(a.cond, findField(this.s, this.pr.uid) ?? { uid: this.pr.uid, id: this.pr.id }, this.card(this.pr.id), this.ctx())
  }
  /** "+N de poder para cada carta". */
  private withGain(n: VState, g: Gain | undefined, k: number, battle?: true): VState {
    if (!g || !k) return n
    const v = g.value * Math.floor(k / (g.every ?? 1))
    const u = g.who === 'self' ? this.pr.uid : n.leader?.uid
    return v && u ? applyMod(n, u, { kind: 'power', value: v, battle }) : n
  }

  /** Cartas escolhidas: a opção em teste, quem decide, ou as regras fixas. */
  private pick(ch: Choosing): Cand[] {
    const base = this.basePick(ch)
    if (!this.sim.force && !this.sim.decider[this.sd]) return base
    const ask = askPick(ch.a, base.map((x) => x.c.uid), ch.cands.map((x) => x.c), ch.max, !!ch.exact, this.sim.x)
    const c = ask && this.decide(ask)
    return c?.kind === 'pick' ? ch.cands.filter((x) => c.uids.includes(x.c.uid)) : base
  }

  /** Escolha das regras fixas (igual a autoPick da janela de efeitos). */
  private basePick(ch: Choosing): Cand[] {
    const a = ch.a
    const st = this.s
    const fixed = battlePicks(a, ch.cands.map((x) => x.c), this.ctx(), this.sim._battle(this.sd), this.pr.uid)
    if (fixed) return ch.cands.filter((x) => fixed.includes(x.c.uid))
    const cost = (x: Cand) => this.card(x.c.id)?.cost ?? 0
    const pw = (x: Cand) => powerOf(x.c, this.card(x.c.id), false)
    const hi = (l: Cand[]) => [...l].sort((x, y) => cost(y) - cost(x) || pw(y) - pw(x))
    const lo = (l: Cand[]) => [...l].sort((x, y) => cost(x) - cost(y))
    let order: Cand[]
    if (a.kind === 'target') {
      if (a.all) return ch.cands
      const good = a.op === 'active' || (a.op === 'power' && (a.value ?? 0) > 0 && !a.zero) || (a.op === 'cost' && (a.value ?? 0) > 0)
      const opp = ch.cands.filter((x) => x.side === 'opp')
      const mine = ch.cands.filter((x) => x.side === 'mine')
      if (good) {
        const first = this.pr.timing === 'whenAttacking' ? this.pr.uid : st.leader?.uid
        order = [...mine.filter((x) => x.c.uid === first), ...hi(mine.filter((x) => x.c.uid !== first))]
      } else order = opp.length ? hi(opp) : lo(mine)
      order = battleFirst(a, order, this.sim._battle(this.sd))
    } else if (a.kind === 'trashHand' || a.kind === 'handToLife') order = lo(ch.cands.filter((x) => this.fits(x.c, a.filter)))
    else if (a.kind === 'trimHand' || a.kind === 'handToDeck' || a.kind === 'trashToDeck' || a.kind === 'revealHand') order = lo(ch.cands)
    else if (a.kind === 'look') order = a.to === 'trash' ? lo(ch.cands) : hi(ch.cands.filter((x) => this.fits(x.c, a.filter)))
    else if (a.kind === 'giveDon') order = [...ch.cands.filter((x) => x.c.uid === st.leader?.uid), ...hi(ch.cands.filter((x) => x.c.uid !== st.leader?.uid))]
    else order = hi(ch.cands)
    const total = a.kind === 'target' || a.kind === 'play' ? a.totalCost : undefined
    const out: Cand[] = []
    const names = new Set<string>()
    let sum = 0
    for (const x of order) {
      if (out.length >= ch.max) break
      if (a.kind === 'playMulti') {
        const nm = this.card(x.c.id)?.name ?? x.c.id
        if (names.has(nm)) continue
        names.add(nm)
      }
      const c = costOf(x.c, cost(x))
      if (total != null && sum + c > total) continue
      sum += c
      out.push(x)
    }
    return out
  }

  /** Campo cheio: manda para o lixo os Personagens mais fracos (não os que acabaram de entrar). */
  private field(st: VState, placed: string[]) {
    // Anota quem jogou a carta ("plays a Character using a Character's effect").
    for (const u of placed) {
      const c = findField(st, u)
      if (c) st = noteEv(st, { op: 'play', by: 'mine', uid: u, id: c.id, src: this.pr.id })
    }
    const need = st.chars.length - MAX_CHARS
    if (need > 0) {
      const weak = st.chars.filter((c) => !placed.includes(c.uid)).sort((x, y) => (this.card(x.id)?.cost ?? 0) - (this.card(y.id)?.cost ?? 0) || powerOf(x, this.card(x.id), true) - powerOf(y, this.card(y.id), true))
      for (const c of weak.slice(0, need)) st = moveTo(st, c.uid, 'trash')
    }
    this.set(st)
  }

  private act(a: Action, si: number): void {
    const sim = this.sim
    const st = this.s
    const op = sim.cont(other(this.sd))
    const { effects } = sim.x
    const turn = sim.turn
    const self = this.pr.uid
    const fail = () => void this.failed.add(si)
    const own = (l: VCard[], where: Cand['where']): Cand[] => l.map((c) => ({ c, side: 'mine', where }))
    const opp = (a2: VAct) => sim._onOpp(this.sd, a2)
    /** Escolhe; null = não dá para cumprir a quantidade exata. */
    const choose = (cands: Cand[], max: number, exact?: boolean): VCard[] | null => {
      const got = this.pick({ a, cands, max, exact })
      if (exact && got.length !== Math.min(max, cands.length)) {
        fail()
        return null
      }
      return got.map((x) => x.c)
    }
    const shuf = (n: VState): VState => ({ ...n, deck: shuffleWith(n.deck, sim.rng) })
    const enter = (n: VState, c: VCard, rested?: boolean) => mapCard(moveTo(n, c.uid, this.card(c.id)?.category === 'Stage' ? 'stage' : 'chars'), c.uid, (v) => ({ ...v, playedTurn: turn, rested: rested || undefined }))
    const all = (n: VState, l: VCard[], zone: Parameters<typeof moveTo>[2]) => l.reduce((m, c) => moveTo(m, c.uid, zone), n)

    switch (a.kind) {
      case 'choose': {
        const base = chooseOpt(a, this.ctx(), sim._battle(this.sd), { uid: self, id: this.pr.id })
        const c = this.decide({ kind: 'opt', n: a.opts.length, base })
        const o = a.opts[c?.kind === 'opt' ? c.i : base]
        this.segs.push({ timing: this.pr.timing, text: o.label, actions: o.actions, src: { uid: self, id: this.pr.id } })
        return
      }
      case 'discountNext':
        if (st.leader) this.set(applyMod(st, st.leader.uid, { kind: 'label', text: discountText(a.filter, a.minCost, a.n), fx: turn - 1 }))
        return
      case 'moveDon': {
        const donors = [st.leader, st.stage, ...st.chars].filter((c): c is VCard => !!c && (c.don ?? 0) > 0)
        if (!donors.length || !st.chars.length) return fail()
        const to = choose(own(st.chars.filter((c) => !a.filter || this.okField(c, a.filter)), 'field'), 1, true)?.[0]
        if (!to) return
        let left = a.n
        let n = st
        for (const d of donors.filter((c) => c.uid !== to.uid).sort((x, y) => (x === st.leader ? -1 : 0) - (y === st.leader ? -1 : 0) || (y.don ?? 0) - (x.don ?? 0))) {
          const k = Math.min(left, d.don ?? 0)
          n = mapCard(mapCard(n, d.uid, (c) => ({ ...c, don: (c.don ?? 0) - k })), to.uid, (c) => ({ ...c, don: (c.don ?? 0) + k }))
          left -= k
        }
        return this.set(n)
      }
      case 'revealPlay': {
        const top = st.deck[0]
        const cd = top && this.card(top.id)
        if (!top) return fail()
        if (!cd || cd.category !== 'Character' || (cd.cost ?? 0) > a.maxCost || !matchesFilter(cd, false, a.filter)) return
        let n = enter(st, top)
        if (a.rush) n = applyMod(n, top.uid, { kind: 'label', text: 'Rush', fx: turn - 1 })
        return this.field(n, [top.uid])
      }
      case 'setBaseAll': {
        let n = st
        for (const c of [st.leader, ...st.chars]) {
          const cd = c && this.card(c.id)
          if (c && cd && matchesFilter(cd, false, a.filter)) n = applyMod(n, c.uid, { kind: 'power', value: a.value - (cd.power ?? 0) })
        }
        return this.set(n)
      }
      case 'trashLifePick':
        return this.set(all(st, st.life.filter((c) => c.up), 'trash'))
      case 'handReshuffle': {
        const deck = a.bottom ? [...st.deck, ...st.hand] : shuffleWith([...st.deck, ...st.hand], sim.rng)
        return this.set(draw({ ...st, hand: [], deck }, st.hand.length))
      }
      case 'trimHand': {
        const k = st.hand.length - a.to
        if (k <= 0) return
        return this.set(all(st, choose(own(st.hand, 'hand'), k, true) ?? [], 'trash'))
      }
      case 'activateEvent':
      case 'triggerFromHand': {
        const ev = a.kind === 'activateEvent'
        const segsOf = (c: VCard) => (ev ? parseEffect(effects.get(c.id)).filter((g) => g.timing === 'main') : parseEffect(null, effects.get(`trigger:${c.id}`)).filter((g) => g.timing === 'trigger'))
        const ok = (c: VCard) => (ev ? this.card(c.id)?.category === 'Event' : !!effects.get(`trigger:${c.id}`)) && this.fits(c, a.filter) && segsOf(c).length > 0
        const fromTrash = a.kind === 'activateEvent' && a.from === 'trash'
        const c = choose(own((fromTrash ? st.trash : st.hand).filter(ok), fromTrash ? 'trash' : 'hand'), 1)?.[0]
        if (!c) return ev ? undefined : fail()
        this.segs.push(...segsOf(c).map((g) => ({ ...g, src: { uid: c.uid, id: c.id } })))
        if (ev && !fromTrash) this.set(moveTo(st, c.uid, 'trash'))
        return
      }
      case 'mainEffect':
        this.segs.push(...parseEffect(effects.get(this.pr.id)).filter((g) => g.timing === 'main').map((g) => ({ ...g, src: { uid: self, id: this.pr.id } })))
        return
      case 'lifeLook':
        if (!st.life.length && !a.either) return fail()
        if (a.all && a.toDeck && st.life.length) this.set({ ...st, life: st.life.slice(0, -1), deck: [st.life[st.life.length - 1], ...st.deck] })
        return
      case 'tutor': {
        const got = choose(own(st.deck.filter((c) => !!this.card(c.id) && this.fits(c, a.filter)), 'deck'), 1) ?? []
        return this.set(shuf(all(st, got, 'hand')))
      }
      case 'draw': {
        if (hasTag(st.leader, 'Não compra por efeito neste turno')) return fail()
        const k = a.to != null ? Math.max(0, a.to - st.hand.length) : a.n
        return k ? this.set(noteEv(draw(st, k), { op: 'draw', by: 'mine', uid: self, id: this.pr.id })) : undefined
      }
      case 'drawPer': {
        const k = st.chars.filter((c) => this.okField(c, a.filter)).length
        if (!k) return
        let n = noteEv(draw(st, k), { op: 'draw', by: 'mine', uid: self, id: this.pr.id })
        if (a.trash) for (const c of choose(own(n.hand, 'hand'), k, true) ?? []) n = discardByFx(n, c.uid, 'mine', this.pr.id)
        return this.set(n)
      }
      case 'revealTop': {
        const top = st.deck[0]
        if (!top) return fail()
        this.revealed = top
        if (a.place === 'bottom') this.set({ ...st, deck: [...st.deck.slice(1), top] })
        return
      }
      case 'topToBottom': {
        const top = st.deck[0]
        return top ? this.set({ ...st, deck: [...st.deck.slice(1), top] }) : undefined
      }
      case 'selfCost':
        return this.set(applyMod(st, self, { kind: 'cost', value: a.value, fx: turn + (a.long ? 1 : 0) }))
      case 'retarget':
      case 'redirect': {
        if (!sim._battle(this.sd)?.defending) return fail()
        const cands = retargetCands(a, this.ctx(), self)
        const c = cands.length ? choose(own(cands, 'field'), 1, true)?.[0] : null
        return c ? sim._retarget(c) : fail()
      }
      case 'revealHand': {
        const cands = st.hand.filter((c) => this.fits(c, a.filter))
        if (cands.length < a.n) return fail()
        const got = choose(own(cands, 'hand'), a.n, true)
        // Fica embaixo da carta que a próxima ação compra: depois da compra, está no topo.
        if (a.top && got) this.set(placeUnder(st, got[0]))
        return
      }
      case 'trashForPower': {
        const got = choose(own(st.hand.filter((c) => this.fits(c, a.filter)), 'hand'), st.hand.length) ?? []
        if (!got.length) return
        this.segs.push(trashPowerSeg(a, got.length, this.pr.timing, { uid: self, id: this.pr.id }))
        return this.set(got.reduce((m, c) => discardByFx(m, c.uid, 'mine', this.pr.id), st))
      }
      case 'swapBase': {
        const cands = swapCands(a, this.ctx())
        if (cands.length < (a.leader ? 1 : 2)) return fail()
        const got = choose(cands.map((c) => ({ c, side: a.opp ? 'opp' : 'mine', where: 'field' })), a.leader ? 1 : 2, true)
        const [x, y] = a.leader && st.leader ? [st.leader, ...(got ?? [])] : (got ?? [])
        if (!x || !y) return
        const d = (this.card(y.id)?.power ?? 0) - (this.card(x.id)?.power ?? 0)
        if (a.opp) return opp({ op: 'power', uids: [x.uid, y.uid], values: [d, -d], turn, srcId: this.pr.id })
        return this.set(applyMod(applyMod(st, x.uid, { kind: 'power', value: d, battle: a.battle }), y.uid, { kind: 'power', value: -d, battle: a.battle }))
      }
      case 'trashToLife': {
        const got = choose([...own(st.trash.filter((c) => this.fits(c, a.filter)), 'trash'), ...(a.hand ? own(st.hand.filter((c) => this.fits(c, a.filter)), 'hand') : [])], a.n) ?? []
        let n = st
        for (const c of got) n = a.up ? setLifeUp(moveTo(n, c.uid, 'life'), c.uid, true) : moveTo(n, c.uid, 'life')
        return this.set(n)
      }
      case 'ungiveDon': {
        let left = a.n
        let n = st
        for (const c of [st.leader, st.stage, ...st.chars]) {
          const k = Math.min(left, c?.don ?? 0)
          if (!c || !k) continue
          n = mapCard(n, c.uid, (x) => ({ ...x, don: (x.don ?? 0) - k }))
          left -= k
        }
        if (left) return fail()
        return this.set({ ...n, donRested: n.donRested + a.n })
      }
      case 'lifeTrash': {
        const k = a.to != null ? Math.max(0, st.life.length - a.to) : a.n
        if (a.to == null && st.life.length < a.n) return fail()
        return this.set({ ...st, life: st.life.slice(0, st.life.length - k), trash: [...st.trash, ...st.life.slice(st.life.length - k)] })
      }
      case 'selfKo':
        return this.set(leaveField(st, self, 'ko', 'mine', this.pr.id), 'KO')
      case 'selfBottom':
        return this.set(leaveField(st, self, 'bottom', 'mine', this.pr.id))
      case 'powerByLife': {
        const top = st.life[st.life.length - 1]
        if (!top) return fail()
        return this.set(applyMod(st, self, { kind: 'power', value: (this.card(top.id)?.cost ?? 0) * a.per }))
      }
      case 'lifePlay': {
        const top = st.life[st.life.length - 1]
        const cd = top && this.card(top.id)
        if (!top) return fail()
        if (!cd || cd.category !== 'Character' || !this.fits(top, a.filter)) return
        return this.field(mapCard(moveTo(st, top.uid, 'chars'), top.uid, (c) => ({ ...c, playedTurn: turn })), [top.uid])
      }
      case 'winGame':
        sim.winner = this.sd
        return
      case 'leaderLabel':
        return st.leader ? this.set(applyMod(st, st.leader.uid, { kind: 'label', text: a.label, fx: turn - 1 })) : undefined
      case 'oppDraw':
        return opp({ op: 'draw', n: a.n, srcId: this.pr.id })
      case 'lifeFromDeck':
        return this.set({ ...st, deck: st.deck.slice(a.n), life: [...st.life, ...st.deck.slice(0, a.n)] })
      case 'donActive': {
        if (this.card(this.pr.id)?.category === 'Character' && hasTag(st.leader, 'Personagens não ativam DON!! neste turno')) return fail()
        const k = Math.min(a.n, st.donRested)
        return this.set({ ...st, donActive: st.donActive + k, donRested: st.donRested - k })
      }
      case 'donAdd': {
        if (!st.donDeck) return fail()
        const rested = a.rested || /as rested/i.test(this.pr.segs.map((x) => x.text).join(' '))
        const k = Math.min(a.n ?? 1, st.donDeck)
        return this.set({ ...st, donDeck: st.donDeck - k, donActive: st.donActive + (rested ? 0 : k), donRested: st.donRested + (rested ? k : 0) })
      }
      case 'mill':
        return this.set({ ...st, deck: st.deck.slice(a.n), trash: [...st.trash, ...st.deck.slice(0, a.n)] })
      case 'leaderBase':
        if (!st.leader) return fail()
        return this.set(applyMod(st, st.leader.uid, { kind: 'power', value: a.value - (this.card(st.leader.id)?.power ?? 0), battle: a.battle, until: a.long ? turn + 1 : undefined }))
      case 'selfPower': {
        const base = this.card(this.pr.id)?.power ?? 0
        const v = a.asOppLeader && op.leader ? powerOf(op.leader, this.card(op.leader.id), sim.active !== this.sd) - base : a.base ? a.value - base : a.value
        return this.set(applyMod(st, self, { kind: 'power', value: v, battle: a.battle, until: a.long ? turn + 1 : undefined }))
      }
      case 'selfLabel':
        return this.set(applyMod(st, self, { kind: 'label', text: a.label, battle: a.battle, fx: turn }))
      case 'selfBounce':
        return this.set(moveTo(st, self, 'hand'))
      case 'oppDon':
        return opp({ op: a.op === 'rest' ? 'restDon' : 'returnDon', n: a.n })
      case 'restSelf':
        return this.set(mapCard(st, self, (c) => ({ ...c, rested: true })))
      case 'trashSelf':
        return this.set(this.pr.timing === 'endOfTurn' ? leaveField(st, self, 'trash', 'mine', this.pr.id) : moveTo(st, self, 'trash'))
      case 'handToDeck':
        return this.set(all(st, choose(own(st.hand, 'hand'), a.n, true) ?? [], a.where === 'top' ? 'deckTop' : 'deckBottom'))
      case 'donMatch': {
        let k = Math.max(0, donOf(st) - donOf(op))
        let n2 = st
        // Primeiro os DON!! da área de custo; depois os dados às cartas.
        const r = Math.min(k, n2.donRested)
        const ac = Math.min(k - r, n2.donActive)
        n2 = { ...n2, donRested: n2.donRested - r, donActive: n2.donActive - ac, donDeck: n2.donDeck + r + ac }
        k -= r + ac
        for (const c of [n2.leader, ...n2.chars]) {
          const g = Math.min(k, c?.don ?? 0)
          if (c && g) n2 = { ...mapCard(n2, c.uid, (v) => ({ ...v, don: (v.don ?? 0) - g })), donDeck: n2.donDeck + g }
          k -= g
        }
        return this.set(n2)
      }
      case 'donMinus': {
        const fa = Math.min(a.n, st.donActive)
        const fr = Math.min(a.n - fa, st.donRested)
        if (fa + fr < a.n) return fail()
        return this.set({ ...st, donActive: st.donActive - fa, donRested: st.donRested - fr, donDeck: st.donDeck + a.n })
      }
      case 'restDon':
        if (st.donActive < a.n) return fail()
        return this.set({ ...st, donActive: st.donActive - a.n, donRested: st.donRested + a.n })
      case 'playSelf': {
        const u = this.segs[si].src?.uid ?? self
        return this.field(mapCard(moveTo(st, u, 'chars'), u, (c) => ({ ...c, playedTurn: turn })), [u])
      }
      case 'copyPower': {
        const pool = a.leader ? [op.leader, ...op.chars].filter((v): v is VCard => !!v && !!v.rested) : op.chars
        const c = choose(pool.map((v) => ({ c: v, side: 'opp', where: 'field' })), 1)?.[0]
        if (c) this.set(applyMod(st, self, { kind: 'power', value: powerOf(c, this.card(c.id), sim.active !== this.sd) - (this.card(this.pr.id)?.power ?? 0) }))
        return
      }
      case 'bottomAllMine':
        return this.set(all(st, st.chars.filter((c) => c.uid !== self), 'deckBottom'))
      case 'extraTurn':
        return this.set({ ...st, extraTurn: true })
      case 'negOppOnPlay':
        return opp({ op: 'negOnPlay', until: turn + 1, turn })
      case 'selfBottomUnless':
        if (st.chars.filter((c) => costOf(c, this.card(c.id)?.cost ?? 0) >= a.minCost).length < a.n) this.set(moveTo(st, self, 'deckBottom'))
        return
      case 'trashAllLife':
        if (!st.life.length) return fail()
        return this.set({ ...st, life: [], trash: [...st.trash, ...st.life] })
      case 'trashAllChars':
        if (op.chars.length) opp({ op: 'trash', uids: op.chars.map((c) => c.uid) })
        return this.set(all(this.s, st.chars, 'trash'))
      case 'playMulti': {
        const ok = (c: VCard) => this.card(c.id)?.category === 'Character' && matchesFilter(this.card(c.id)!, false, a.filter)
        const got = choose([...own(st.deck.filter(ok), 'deck'), ...own(st.trash.filter(ok), 'trash')], a.n) ?? []
        return this.field(shuf(got.reduce((n, c) => enter(n, c), st)), got.map((c) => c.uid))
      }
      case 'oppChoice':
        return opp({ op: 'choose', n: a.draw, trash: a.trash })
      case 'trashToDeck': {
        const pool = st.trash.filter((c) => this.fits(c, a.filter))
        if (!a.upTo && pool.length < a.n) return fail()
        const got = choose(own(pool, 'trash'), Math.min(a.n, pool.length), !a.upTo) ?? []
        let n = all(st, got, 'deckBottom')
        if (a.shuffle) n = shuf(n)
        return this.set(this.withGain(n, a.gain, got.length, a.battle))
      }
      case 'restAllOpp':
        return opp({ op: 'restAll' })
      case 'oppLifeTrash':
        return opp({ op: 'lifeTrash' })
      case 'oppLifeToHand':
        return opp({ op: 'lifeToHand' })
      case 'setActive': {
        const u = a.who === 'leader' ? st.leader?.uid : self
        return u ? this.set(mapCard(st, u, (c) => ({ ...c, rested: false }))) : undefined
      }
      case 'lifeToHand': {
        let n = st
        for (let i = 0; i < a.n; i++) n = takeLife(n)
        return this.set(n)
      }
      case 'powerAll': {
        const base = /(\d+) base power or less/.exec(a.filter)
        let n = st
        for (const c of a.leader && st.leader ? [st.leader, ...st.chars] : st.chars) {
          const cd = this.card(c.id)
          if (!cd || (base && (cd.power ?? 0) > Number(base[1]))) continue
          if (/\{[^}]+\} type|type including/.test(a.filter) && !matchesFilter(cd, false, a.filter)) continue
          n = applyMod(n, c.uid, { kind: 'power', value: a.value, battle: a.battle, until: a.long ? turn + 1 : undefined })
        }
        return this.set(n)
      }
      case 'handToLife': {
        let n = st
        for (const c of choose(own(st.hand, 'hand'), a.n) ?? []) n = a.up ? setLifeUp(moveTo(n, c.uid, 'life'), c.uid, true) : moveTo(n, c.uid, 'life')
        return this.set(n)
      }
      case 'oppGiveDon': {
        if (!(a.rested ? op.donRested : op.donActive + op.donRested)) return
        const c = choose(op.chars.map((v) => ({ c: v, side: 'opp', where: 'field' })), 1)?.[0]
        return c ? opp({ op: 'giveDon', uids: [c.uid], n: a.n, rested: a.rested }) : undefined
      }
      case 'lifeFlip': {
        const [n, k] = flipLife(st, a.up, a.all ? 'all' : (a.n ?? 1))
        return a.pay && !k ? fail() : this.set(n)
      }
      case 'oppTrashHand':
        return opp({ op: 'handTrash', n: a.n })
      case 'fromTrash':
        return this.set(all(st, choose(own(st.trash.filter((c) => this.fits(c, a.filter)), 'trash'), a.n) ?? [], 'hand'))
      case 'trashHand': {
        if (!a.upTo && st.hand.filter((c) => this.fits(c, a.filter)).length < a.n) return fail()
        const got = choose(own(st.hand, 'hand'), a.n, !a.upTo) ?? []
        let n = got.reduce((m, c) => discardByFx(m, c.uid, 'mine', this.pr.id), st)
        if (a.mill && got.length) n = { ...n, deck: n.deck.slice(got.length), trash: [...n.trash, ...n.deck.slice(0, got.length)] }
        return this.set(n)
      }
      case 'revealIf': {
        const top = st.deck[0]
        if (!top) return fail()
        return this.card(top.id) && this.fits(top, a.filter) ? this.set(draw(st, a.draw)) : undefined
      }
      case 'look': {
        const seen = st.deck.slice(0, a.n)
        const got = choose(own(seen, 'deck'), a.take) ?? []
        let n = st
        for (const c of got) n = a.to === 'play' ? enter(n, c, /rested/.test(a.filter)) : moveTo(n, c.uid, a.to === 'trash' ? 'trash' : 'hand')
        const rest = seen.filter((c) => !got.includes(c)).map((c) => ({ uid: c.uid, id: c.id }))
        const keep = n.deck.slice(rest.length)
        n = a.rest === 'trash' ? { ...n, deck: keep, trash: [...n.trash, ...rest] } : { ...n, deck: [...keep, ...rest] }
        return this.field(n, a.to === 'play' ? got.map((c) => c.uid) : [])
      }
      case 'giveDon': {
        if (!st.donRested) return fail()
        const per = a.each ? (a.per ?? 1) : a.n
        let n = st
        for (const c of choose(own([...(st.leader ? [st.leader] : []), ...st.chars].filter((v) => canGiveDon(a.to, v, v.uid === st.leader?.uid, this.ctx(), self)), 'field'), a.each ? Math.min(a.n, st.donRested) : 1) ?? []) {
          const k = Math.min(per, n.donRested)
          if (k) n = { ...mapCard(n, c.uid, (v) => ({ ...v, don: (v.don ?? 0) + k })), donRested: n.donRested - k }
        }
        return this.set(n)
      }
      case 'play': {
        const pool = a.from === 'hand' ? st.hand : a.from === 'deck' ? st.deck : st.trash
        const cands = pool.filter((c) => {
          const cd = this.card(c.id)
          return !!cd && (cd.category === 'Character' || cd.category === 'Stage') && (a.maxCost == null || (cd.cost ?? 0) <= a.maxCost) && this.fits(c, a.filter) && !(a.from === 'hand' && noPlayByFx(c.id, effects))
        })
        const got = choose(own(cands, a.from), a.n) ?? []
        let n = got.reduce((m, c) => enter(m, c, a.rested), st)
        if (a.from === 'deck') n = shuf(n)
        return this.field(n, got.map((c) => c.uid))
      }
      case 'target':
        return this.target(a, st, op) ? undefined : fail()
      case 'oppAsk':
        // Pedidos sem `do` (mostrar cartas, adivinhar o custo): só aviso.
        return a.do ? opp({ ...a.do, srcId: this.pr.id }) : undefined
      case 'note':
        return
      default:
        // Ação nova em effects.ts: o TypeScript reclama aqui até ela ganhar um caso.
        a satisfies never
    }
  }

  /** false = era um custo e não deu para pagar (o efeito depois de ":" não acontece). */
  private target(a: TargetA, st: VState, op: VState): boolean {
    const turn = this.sim.turn
    let got: Cand[]
    if (a.same) {
      // "that card", "It": a mesma carta escolhida antes.
      const lp = this.lastPicked
      const v = lp.uids.map((u) => (lp.side === 'mine' ? findField(st, u) : findField(op, u))).find((x): x is VCard => !!x)
      if (!v || (a.sel && !this.okTarget(a, v, lp.side === 'mine'))) return true
      got = [{ c: v, side: lp.side, where: 'field' }]
    } else {
      const sel = a.sel
      const mineF = [...((wantsLeader(a, sel) || (!sel && a.op === 'power')) && st.leader ? [st.leader] : []), ...(wantsStage(sel) && st.stage ? [st.stage] : []), ...st.chars]
      const mine: Cand[] = (a.who === 'mine' ? mineF : a.who === 'any' ? [...(wantsStage(sel) && st.stage ? [st.stage] : []), ...st.chars] : []).filter((c) => this.okTarget(a, c, true)).map((c) => ({ c, side: 'mine', where: 'field' }))
      const opps: Cand[] = a.who === 'mine' ? [] : [...(wantsLeader(a, sel) && op.leader ? [op.leader] : []), ...(wantsStage(sel) && op.stage ? [op.stage] : []), ...op.chars].filter((c) => this.okTarget(a, c, false)).map((c) => ({ c, side: 'opp', where: 'field' }))
      const cands = [...opps, ...mine]
      got = this.pick({ a, cands, max: a.all ? cands.length : a.n, exact: a.exact })
      if (a.pay && a.exact && !a.all && got.length < a.n) return false
      if (a.exact && got.length !== Math.min(a.n, cands.length)) return true
    }
    if (got.length) this.lastPicked = { uids: got.map((x) => x.c.uid), side: got[0].side }
    const myTurn = this.sim.active === this.sd
    const oppP = got.filter((x) => x.side === 'opp').map((x) => x.c)
    if (oppP.length) {
      const o = a.op === 'active' ? 'rest' : a.op
      if (a.zero) for (const c of oppP) this.sim._onOpp(this.sd, { op: 'power', uids: [c.uid], value: -powerOf(c, this.card(c.id), !myTurn), turn, srcId: this.pr.id })
      else this.sim._onOpp(this.sd, { op: o, uids: oppP.map((c) => c.uid), value: a.value, label: a.label, battle: a.battle, turn, until: turn + (a.long ? 1 : 0), srcId: this.pr.id, ...(a.op === 'toLife' && a.up ? { up: true } : {}) })
    }
    const mineP = got.filter((x) => x.side === 'mine').map((x) => x.c)
    let n = this.s
    for (const c of mineP) {
      const u = c.uid
      if (a.op === 'power') n = applyMod(n, u, { kind: 'power', value: a.zero ? -powerOf(c, this.card(c.id), myTurn) : a.value, battle: a.battle, until: a.long ? turn + 1 : undefined })
      else if (a.op === 'cost') n = applyMod(n, u, { kind: 'cost', value: a.value, fx: turn + (a.long ? 1 : 0) })
      else if (a.op === 'label') n = applyMod(n, u, { kind: 'label', text: a.label, battle: a.battle, fx: a.label === NEGATED ? turn - 1 : turn })
      else if (a.op === 'toLife') n = a.up ? setLifeUp(leaveField(n, u, 'toLife', 'mine', this.pr.id), u, true) : leaveField(n, u, 'toLife', 'mine', this.pr.id)
      else if (a.op === 'rest') n = restByFx(n, u, 'mine', this.pr.id)
      else if (a.op === 'active') n = mapCard(n, u, (v) => ({ ...v, rested: false }))
      else if (a.op === 'ko' || a.op === 'bounce' || a.op === 'bottom' || a.op === 'trash') n = leaveField(n, u, a.op, 'mine', this.pr.id)
    }
    n = this.withGain(n, a.gain, got.length, a.battle)
    if (n !== this.s) this.set(n, a.op === 'ko' && mineP.length ? 'KO' : undefined)
    return true
  }
}
