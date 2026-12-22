/**
 * Motor da partida sem tela: aplica jogadas, efeitos, batalhas e trocas de turno direto no estado,
 * com as mesmas funções de regra que a Prática solo usa (virtual, effects, contFx, reactions, replace).
 * Serve para o robô difícil testar jogadas numa cópia da partida (botSearch.ts) e para medir robôs sem navegador.
 * Os dois lados são jogados por `botMove`/`botDefense`; as escolhas dentro de um efeito seguem o robô da janela
 * de efeitos (EffectQueue, modo auto). Mudou como o robô resolve um efeito lá? Mude aqui também.
 */
import type { Card } from '../decks/cards'
import { botChoosesTrash, botDefense, botMove, type BotLevel, type BotMove } from './bot'
import { checkCond, discountText, type OppView } from './contFx'
import { applyVact, detectEffects, endOfTurnPrompts, promptFor, withCont, type Prompt, type VAct } from './effectRun'
import { IMMUNE_KO, isOptional, matchesFilter, NEGATED, parseEffect, type Action, type Segment } from './effects'
import { handCounter } from './handCounter'
import { diffMine, diffOpp, reactionPrompts, type RxEvent } from './reactions'
import { applyReplace, botPicksReplace, isProtected, REMOVE_OPS, replaceOptions } from './replace'
import { costOf, hasKeyword, hasKw, MAX_CHARS, powerOf } from './rules'
import { applyMod, draw, expireTags, findField, flipLife, mapCard, moveTo, setLifeUp, startTurn, takeLife, toPublic, type Aura, type VCard, type VState } from './virtual'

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
export type FxPoint = { prompt: SidePrompt; segs: Segment[]; si: number; ai: number; done: string[]; failed: number[]; used: boolean; queue: SidePrompt[] }
/** O que falta decidir. `base` = o que o robô de regras fixas faria. */
export type FxAsk =
  | { kind: 'use'; base: boolean }
  | { kind: 'opt'; n: number }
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
    // Trocar o poder: o motor não simula, então o robô não usa.
    return a.kind !== 'swapBase'
  })
}

/** Pergunta "quais cartas?" para esta ação; null = o motor não simula essa escolha (ou não há o que escolher). */
export function askPick(a: Action, base: string[], cands: VCard[], max: number, exact: boolean, { byId, effects }: Cards): FxAsk | null {
  if (!cands.length || a.kind === 'swapBase' || a.kind === 'trashForPower' || (a.kind === 'target' && a.all)) return null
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
    const view = (s: VState, aura?: Aura): OppView & { aura?: Aura } => ({ life: s.life.length, hand: s.hand.length, don: donOf(s), chars: s.chars, leader: s.leader, aura })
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
    for (const f of detectEffects(prev, next, log, byId, effects, this.active === sd)) this.queue.push({ ...f, side: sd })
    this.fireRx(sd, diffMine(prev, next, byId, log), next)
    this.fireRx(other(sd), diffOpp(toPublic(prev), toPublic(next), byId))
    this.p[sd] = next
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
    let rest = a
    if (REMOVE_OPS.includes(a.op)) {
      for (const u of a.uids ?? []) {
        const opts = replaceOptions(st, u, a.op, 'effect', this.active === os, this.turn, byId, effects)
        const pick = opts.length ? botPicksReplace(st, opts) : null
        if (!pick) continue
        st = applyReplace(st, pick, this.turn)
        rest = { ...rest, uids: (rest.uids ?? []).filter((x) => x !== u) }
      }
      if (!rest.uids?.length) return this.set(os, st)
    }
    this.set(os, applyVact(st, rest, byId).next, a.op === 'ko' ? 'KO' : '')
  }

  /** Resolve todos os efeitos na fila (com limite, para combinações sem fim). */
  drain() {
    for (let i = 0; this.queue.length && i < 60; i++) {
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
    this.p[sd] = mapCard(this.p[sd], a.uid, (x) => ({ ...x, rested: true }))
    this.push(promptFor(a, 'whenAttacking', effects, this.turn), sd)
    this.fireRx(sd, [{ kind: 'attack', uid: a.uid, targetLeader: kind === 'leader' }, { kind: 'rested', uid: a.uid }])
    if (kind === 'leader') this.fireRx(other(sd), [{ kind: 'attacked', uid: t.uid }])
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
    const events = s.hand
      .filter((c) => byId.get(c.id)?.category === 'Event')
      .map((c) => {
        const seg = parseEffect(effects.get(c.id)).find((g) => g.timing === 'counter')
        if (!seg) return null
        const pw = seg.actions.find((a) => a.kind === 'target' && a.op === 'power' && a.who === 'mine')
        const head = seg.text.split(':')[0]
        const num = (re: RegExp) => Number(re.exec(head)?.[1] ?? 0)
        return {
          uid: c.uid,
          cost: (byId.get(c.id)?.cost ?? 0) + num(/rest (\d+) of your DON!!/i),
          value: pw && pw.kind === 'target' ? (pw.value ?? 0) : 0,
          payTrash: num(/trash (\d+) cards? from your hand/i),
          payDon: num(/DON!! [−-](\d+)/),
        }
      })
      .filter((e): e is NonNullable<typeof e> => !!e && e.value > 0 && e.payTrash <= s.hand.length - 1 && e.payDon <= s.donActive + s.donRested)
    return { s, power, doubleAttack, banish, target: target ? info(target) : null, targetIsLeader: s.leader?.uid === b.target.uid, blockers, cards, events }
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
        this.push(promptFor(c, 'onBlock', effects, this.turn), D)
        this.drain()
      }
    }
    const d = this.defenseInfo()
    this.battle = null
    const s = d.s
    const target = findField(s, def.blocker ?? b.target.uid)
    if (!target) return
    let n = s
    const isLeader = s.leader?.uid === target.uid
    const texts: string[] = []
    if (def.blocker) {
      n = mapCard(n, def.blocker, (c) => ({ ...c, rested: true }))
      texts.push('bloqueou com')
    }
    let defPower = powerOf(target, byId.get(target.id), false)
    for (const c of d.cards) {
      if (!def.use.includes(c.uid)) continue
      n = moveTo(n, c.uid, 'trash')
      defPower += c.value
    }
    const free = s.hand.filter((h) => !def.use.includes(h.uid)).sort((a, z) => handCounter(a, s, byId, effects) - handCounter(z, s, byId, effects))
    for (const e of d.events) {
      if (!def.use.includes(e.uid) || free.length < e.payTrash || e.cost > n.donActive || d.cards.some((c) => c.uid === e.uid)) continue
      n = moveTo({ ...n, donActive: n.donActive - e.cost, donRested: n.donRested + e.cost }, e.uid, 'trash')
      for (const h of free.splice(0, e.payTrash)) n = moveTo(n, h.uid, 'trash')
      if (e.payDon) {
        const fa = Math.min(e.payDon, n.donActive)
        const fr = Math.min(e.payDon - fa, n.donRested)
        n = { ...n, donActive: n.donActive - fa, donRested: n.donRested - fr, donDeck: n.donDeck + fa + fr }
      }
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
    } else if (hit && !hasKw(target, effects.get(target.id), 'Não é KO em batalha')) {
      const opts = replaceOptions(s, target.uid, 'ko', 'battle', false, -1, byId, effects)
      const ro = opts.length ? botPicksReplace(n, opts) : null
      if (ro) n = applyReplace(n, ro, -1)
      else {
        n = moveTo(n, target.uid, 'trash')
        battleKo = true
        texts.push('KO')
      }
    }
    if (defeated) {
      this.p[D] = n
      this.winner = A
      return
    }
    // Mesma ordem da tela: efeitos do defensor, reações dos dois, depois os [Trigger].
    const prev = this.p[D]
    // Como na tela, o dano conta pelo alvo original do ataque.
    const leaderHit = hit && b.target.kind === 'leader'
    for (const f of detectEffects(prev, n, texts.join(' '), byId, effects, this.active === D)) this.queue.push({ ...f, side: D })
    this.fireRx(D, [...diffMine(prev, n, byId, texts.join(' ')), ...(leaderHit ? [{ kind: 'damage', side: 'mine' } as RxEvent] : [])], n)
    const ev = diffOpp(toPublic(prev), toPublic(n), byId)
    if (leaderHit) ev.push({ kind: 'damage', side: 'opp', attackerUid: b.atk })
    if (def.blocker) ev.push({ kind: 'blocker', side: 'opp' })
    if (battleKo) ev.push({ kind: 'battleKo', attackerUid: b.atk })
    this.fireRx(A, ev)
    this.p[D] = n
    this.drain()
    this.triggers(D, triggers)
  }

  /** Cartas de [Trigger] que saíram da vida: ativa (ou guarda na mão). `first` impõe a decisão da primeira. */
  triggers(D: Side, cards: VCard[], first?: boolean) {
    for (const [i, c] of cards.entries()) {
      const pr = promptFor(c, 'trigger', this.x.effects)
      if (!pr?.segs.some((g) => g.actions.length) || !this.p[D].hand.some((h) => h.uid === c.uid)) continue
      const use = i === 0 && first != null ? first : (this.decider[D]?.trigger(this, { side: D, cards: cards.slice(i), queue: [...this.queue] }) ?? true)
      if (!use) continue
      this.p[D] = moveTo(this.p[D], c.uid, 'trash')
      this.push(pr, D)
      this.fireRx(D, [{ kind: 'trigger' }])
      this.drain()
    }
  }

  passTurn(eotDone = false) {
    // [End of Your Turn] do Líder, Estágio e Personagens, antes de o turno passar.
    if (!eotDone) for (const f of endOfTurnPrompts(this.p[this.active], this.x.effects, this.turn)) this.queue.push({ ...f, side: this.active })
    this.drain()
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
    if (!this.p[next].deck.length) {
      this.winner = this.active
      return
    }
    this.p[next] = startTurn(this.p[next], { first: false, turn })
    this.active = next
    this.turn = turn
    this.tried = new Set()
  }

  /** Continua um efeito parado numa decisão e depois a fila (e o fim do turno, se era um efeito dele). */
  resume(pt: FxPoint, choice: FxChoice) {
    this.queue = [...pt.queue]
    this.force = choice
    new EffectRunner(this, pt.prompt, pt).run()
    this.force = null
    this.drain()
    if (pt.prompt.timing === 'endOfTurn' && this.winner == null) this.passTurn(true)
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
    return d.effect(sim, { prompt: this.pr, segs: [...this.segs], si: this.si, ai: this.ai, done: [...this.done], failed: [...this.failed], used: this.used, queue: [...sim.queue] }, ask)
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
        this.act(seg.actions[this.ai], si)
        this.done.add(`${si}:${this.ai}`)
        if (!this.failed.has(si)) this.used = true
      }
    }
    if (this.used && pr.segs.some((g) => /\[Once Per Turn\]/.test(g.text))) sim.p[this.sd] = mapCard(sim.p[this.sd], pr.uid, (c) => ({ ...c, opt: sim.turn }))
  }

  /** Usa esta parte? Obrigatória: a regra fixa. Opcional: quem decide pode mudar, se a condição vale e o custo dá. */
  private uses(seg: Segment): boolean {
    const base = !this.skip(seg)
    if (!this.sim.force && !this.sim.decider[this.sd]) return base
    // Retomando numa escolha (alvo ou opção) da 1ª ação: o "usar" já foi decidido.
    if (this.sim.force && this.sim.force.kind !== 'use') return true
    if (!isOptional(seg) || this.condFalse(seg) || !canPay(seg, this.s, this.pr.uid, (c, f) => this.fits(c, f))) return base
    const c = this.decide({ kind: 'use', base })
    return c?.kind === 'use' ? c.use : base
  }

  private skip(seg: Segment): boolean {
    const st = this.s
    if (seg.actions.some((a) => a.kind === 'donMinus' || a.kind === 'trashSelf' || a.kind === 'selfBounce' || a.kind === 'swapBase')) return true
    const th = seg.actions.find((a) => a.kind === 'trashHand')
    if (th && th.kind === 'trashHand' && (st.hand.length <= th.n || st.hand.filter((c) => this.fits(c, th.filter)).length < th.n)) return true
    if (seg.actions.some((a) => a.kind === 'restSelf') && findField(st, this.pr.uid)?.rested) return true
    if (this.condFalse(seg)) return true
    const op = this.sim.p[other(this.sd)]
    return seg.actions.some((a) => a.kind === 'trashAllLife') && (st.life.length > 2 || op.chars.length < st.chars.length + 2)
  }

  /** A condição "If …" da parte não vale agora? */
  private condFalse(seg: Segment): boolean {
    const st = this.s
    const { byId, effects } = this.sim.x
    const op = this.sim.p[other(this.sd)]
    const m = /(?:^|: |\] )If ((?:\[[^\]]*\]|[^,.[])+),/.exec(seg.text)
    if (!m) return false
    const me = findField(st, this.pr.uid) ?? { uid: this.pr.uid, id: this.pr.id }
    const opp = { life: op.life.length, hand: op.hand.length, don: op.donActive + op.donRested, chars: op.chars, leader: op.leader }
    return checkCond(m[1], me, byId.get(this.pr.id), { s: st, opp, myTurn: this.sim.active === this.sd, byId, effects }) === false
  }

  private okTarget(a: TargetA, c: VCard, mine: boolean): boolean {
    const { effects } = this.sim.x
    const cd = this.card(c.id)
    const ownersTurn = (this.sim.active === this.sd) === mine
    if (a.maxCost != null && costOf(c, cd?.cost ?? 0) > a.maxCost) return false
    if (a.maxPower != null && powerOf(c, cd, ownersTurn) > a.maxPower) return false
    if (a.maxBase != null && (cd?.power ?? 0) > a.maxBase) return false
    if (a.rested && !c.rested) return false
    if (a.minDon && (c.don ?? 0) < a.minDon) return false
    if (a.costEqDon && costOf(c, cd?.cost ?? 0) !== (c.don ?? 0)) return false
    if (a.noEffect && (effects.get(c.id) ?? '').trim()) return false
    if (!mine) {
      const ob = this.sim.p[other(this.sd)]
      if (isProtected(effects.get(c.id), a.op, ob.trash.length, donOf(ob) + (ob.stage?.don ?? 0))) return false
      if (a.op === 'ko' && c.tags?.some((t) => t.t === IMMUNE_KO)) return false
    }
    if (a.filter && cd && cd.category !== 'Leader') {
      if (/\[Blocker\]/.test(a.filter) && !hasKeyword(effects.get(c.id), 'Blocker')) return false
      if (/\{|\[(?!Blocker)|"|\b(red|green|blue|purple|black|yellow)\b|other than/i.test(a.filter) && !matchesFilter(cd, false, a.filter.replace(/\[Blocker\]/g, ''))) return false
    }
    if (a.filter && cd && cd.category === 'Leader' && /\{[^}]+\} type/.test(a.filter) && !matchesFilter(cd, false, a.filter)) return false
    return true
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
    } else if (a.kind === 'trashHand' || a.kind === 'handToLife') order = lo(ch.cands.filter((x) => this.fits(x.c, a.filter)))
    else if (a.kind === 'trimHand' || a.kind === 'handToDeck' || a.kind === 'trashToDeck') order = lo(ch.cands)
    else if (a.kind === 'look') order = hi(ch.cands.filter((x) => this.fits(x.c, a.filter)))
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
    const op = sim.p[other(this.sd)]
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
        const c = this.decide({ kind: 'opt', n: a.opts.length })
        const o = a.opts[c?.kind === 'opt' ? c.i : 0]
        this.segs.push({ timing: this.pr.timing, text: o.label, actions: o.actions, src: { uid: self, id: this.pr.id } })
        return
      }
      case 'discountNext':
        if (st.leader) this.set(applyMod(st, st.leader.uid, { kind: 'label', text: discountText(a.filter, a.minCost, a.n), fx: turn - 1 }))
        return
      case 'moveDon': {
        const donors = [st.leader, st.stage, ...st.chars].filter((c): c is VCard => !!c && (c.don ?? 0) > 0)
        if (!donors.length || !st.chars.length) return fail()
        const to = choose(own(st.chars, 'field'), 1, true)?.[0]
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
        const c = choose(own(st.hand.filter(ok), 'hand'), 1)?.[0]
        if (!c) return ev ? undefined : fail()
        this.segs.push(...segsOf(c).map((g) => ({ ...g, src: { uid: c.uid, id: c.id } })))
        if (ev) this.set(moveTo(st, c.uid, 'trash'))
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
      case 'draw':
        return this.set(draw(st, a.n))
      case 'lifeFromDeck':
        return this.set({ ...st, deck: st.deck.slice(a.n), life: [...st.life, ...st.deck.slice(0, a.n)] })
      case 'donActive': {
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
        return this.set(applyMod(st, st.leader.uid, { kind: 'power', value: a.value - (this.card(st.leader.id)?.power ?? 0), until: a.long ? turn + 1 : undefined }))
      case 'selfPower': {
        const v = a.asOppLeader && op.leader ? powerOf(op.leader, this.card(op.leader.id), sim.active !== this.sd) - (this.card(this.pr.id)?.power ?? 0) : a.value
        return this.set(applyMod(st, self, { kind: 'power', value: v, until: a.long ? turn + 1 : undefined }))
      }
      case 'selfLabel':
        return this.set(applyMod(st, self, { kind: 'label', text: a.label, fx: turn }))
      case 'selfBounce':
        return this.set(moveTo(st, self, 'hand'))
      case 'oppDon':
        return opp({ op: a.op === 'rest' ? 'restDon' : 'returnDon', n: a.n })
      case 'restSelf':
        return this.set(mapCard(st, self, (c) => ({ ...c, rested: true })))
      case 'trashSelf':
        return this.set(moveTo(st, self, 'trash'))
      case 'handToDeck':
        return this.set(all(st, choose(own(st.hand, 'hand'), a.n, true) ?? [], a.where === 'top' ? 'deckTop' : 'deckBottom'))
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
        const c = choose(op.chars.map((v) => ({ c: v, side: 'opp', where: 'field' })), 1)?.[0]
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
      case 'trashToDeck':
        if (st.trash.length < a.n) return fail()
        return this.set(all(st, choose(own(st.trash, 'trash'), a.n, true) ?? [], 'deckBottom'))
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
          n = applyMod(n, c.uid, { kind: 'power', value: a.value })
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
      case 'lifeFlip':
        return this.set(flipLife(st, a.up, a.all ? 'all' : (a.n ?? 1))[0])
      case 'redirect':
        return fail()
      case 'oppTrashHand':
        return opp({ op: 'handTrash', n: a.n })
      case 'fromTrash':
        return this.set(all(st, choose(own(st.trash.filter((c) => this.fits(c, a.filter)), 'trash'), a.n) ?? [], 'hand'))
      case 'trashHand':
        if (st.hand.filter((c) => this.fits(c, a.filter)).length < a.n) return fail()
        return this.set(all(st, choose(own(st.hand, 'hand'), a.n, true) ?? [], 'trash'))
      case 'revealIf': {
        const top = st.deck[0]
        if (!top) return fail()
        return this.card(top.id) && this.fits(top, a.filter) ? this.set(draw(st, a.draw)) : undefined
      }
      case 'look': {
        const seen = st.deck.slice(0, a.n)
        const got = choose(own(seen, 'deck'), a.take) ?? []
        let n = st
        for (const c of got) n = a.to === 'play' ? enter(n, c, /rested/.test(a.filter)) : moveTo(n, c.uid, 'hand')
        const rest = seen.filter((c) => !got.includes(c)).map((c) => ({ uid: c.uid, id: c.id }))
        const keep = n.deck.slice(rest.length)
        n = a.rest === 'trash' ? { ...n, deck: keep, trash: [...n.trash, ...rest] } : { ...n, deck: [...keep, ...rest] }
        return this.field(n, a.to === 'play' ? got.map((c) => c.uid) : [])
      }
      case 'giveDon': {
        if (!st.donRested) return fail()
        const per = a.each ? (a.per ?? 1) : a.n
        let n = st
        for (const c of choose(own([...(st.leader ? [st.leader] : []), ...st.chars], 'field'), a.each ? Math.min(a.n, st.donRested) : 1) ?? []) {
          const k = Math.min(per, n.donRested)
          if (k) n = { ...mapCard(n, c.uid, (v) => ({ ...v, don: (v.don ?? 0) + k })), donRested: n.donRested - k }
        }
        return this.set(n)
      }
      case 'play': {
        const pool = a.from === 'hand' ? st.hand : a.from === 'deck' ? st.deck : st.trash
        const cands = pool.filter((c) => {
          const cd = this.card(c.id)
          return !!cd && (cd.category === 'Character' || cd.category === 'Stage') && (a.maxCost == null || (cd.cost ?? 0) <= a.maxCost) && this.fits(c, a.filter)
        })
        const got = choose(own(cands, a.from), a.n) ?? []
        let n = got.reduce((m, c) => enter(m, c, a.rested), st)
        if (a.from === 'deck') n = shuf(n)
        return this.field(n, got.map((c) => c.uid))
      }
      case 'target':
        return this.target(a, st, op)
      // Avisos e pedidos em texto, descarte por poder e troca de poder: o robô não usa.
      case 'note':
      case 'oppAsk':
      case 'trashForPower':
      case 'swapBase':
        return
      default:
        // Ação nova em effects.ts: o TypeScript reclama aqui até ela ganhar um caso.
        a satisfies never
    }
  }

  private target(a: TargetA, st: VState, op: VState) {
    const turn = this.sim.turn
    const mineF = [...((a.leader || a.op === 'power') && st.leader ? [st.leader] : []), ...st.chars]
    const mine: Cand[] = (a.who === 'mine' ? mineF : a.who === 'any' ? st.chars : []).filter((c) => this.okTarget(a, c, true)).map((c) => ({ c, side: 'mine', where: 'field' }))
    const opps: Cand[] = a.who === 'mine' ? [] : [...(a.leader && op.leader ? [op.leader] : []), ...op.chars].filter((c) => this.okTarget(a, c, false)).map((c) => ({ c, side: 'opp', where: 'field' }))
    const cands = [...opps, ...mine]
    const got = this.pick({ a, cands, max: a.all ? cands.length : a.n })
    const myTurn = this.sim.active === this.sd
    const oppP = got.filter((x) => x.side === 'opp').map((x) => x.c)
    if (oppP.length) {
      const o = a.op === 'active' ? 'rest' : a.op
      if (a.zero) for (const c of oppP) this.sim._onOpp(this.sd, { op: 'power', uids: [c.uid], value: -powerOf(c, this.card(c.id), !myTurn), turn })
      else this.sim._onOpp(this.sd, { op: o, uids: oppP.map((c) => c.uid), value: a.value, label: a.label, turn, until: turn + (a.long ? 1 : 0), ...(a.op === 'toLife' && a.up ? { up: true } : {}) })
    }
    const mineP = got.filter((x) => x.side === 'mine').map((x) => x.c)
    if (!mineP.length) return
    let n = this.s
    for (const c of mineP) {
      const u = c.uid
      if (a.op === 'power') n = applyMod(n, u, { kind: 'power', value: a.zero ? -powerOf(c, this.card(c.id), myTurn) : a.value, until: a.long ? turn + 1 : undefined })
      else if (a.op === 'cost') n = applyMod(n, u, { kind: 'cost', value: a.value, fx: turn + (a.long ? 1 : 0) })
      else if (a.op === 'label') n = applyMod(n, u, { kind: 'label', text: a.label, fx: a.label === NEGATED ? turn - 1 : turn })
      else if (a.op === 'toLife') n = a.up ? setLifeUp(moveTo(n, u, 'life'), u, true) : moveTo(n, u, 'life')
      else if (a.op === 'active' || a.op === 'rest') n = mapCard(n, u, (v) => ({ ...v, rested: a.op === 'rest' }))
      else n = moveTo(n, u, a.op === 'bounce' ? 'hand' : a.op === 'bottom' ? 'deckBottom' : 'trash')
    }
    this.set(n, a.op === 'ko' ? 'KO' : undefined)
  }
}
