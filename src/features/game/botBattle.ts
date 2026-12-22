/**
 * Regras fixas do robô para os efeitos que mudam uma batalha: [On Your Opponent's Attack], mudar o alvo,
 * descartar para ganhar poder e trocar poder base. Um lugar só para a janela de efeitos (EffectQueue) e o motor (sim).
 * A conta é sempre a mesma: quanto eu perco se o ataque passar, com e sem o efeito, contra o que ele custa.
 * O robô difícil parte daqui e testa as outras escolhas por simulação (botSearch).
 */
import { fieldMatches } from './conditions'
import { checkCond, type ContCtx2 } from './contFx'
import { matchesFilter, type Action, type Segment } from './effects'
import { handCounter } from './handCounter'
import { cantAttack, hasKw, powerOf } from './rules'
import { canTarget, noKoInBattle, type FxSource } from './targets'
import type { VCard, VState } from './virtual'

/** A batalha aberta, vista por quem usa o efeito. `defending`: sou eu quem está sendo atacado. */
export type BotBattle = { atk: string; target: string; doubleAttack: boolean; defending: boolean }
type Retarget = Extract<Action, { kind: 'retarget' | 'redirect' }>
type Swap = Extract<Action, { kind: 'swapBase' }>

const LOSE = 100
/** Quanto custa gastar uma carta da mão ou devolver um DON!!, na mesma medida da perda. */
const CARD = 1.1
const DON = 0.8

const base = (c: VCard, x: ContCtx2) => x.byId.get(c.id)?.power ?? 0
const worth = (c: VCard, x: ContCtx2) => 0.7 + (x.byId.get(c.id)?.cost ?? 0) * 0.6
const field = (s: VState) => [s.leader, ...s.chars].filter((c): c is VCard => !!c)
const oppField = (x: ContCtx2) => [x.opp?.leader, ...(x.opp?.chars ?? [])].filter((c): c is VCard => !!c)
const find = (l: VCard[], uid: string) => l.find((c) => c.uid === uid)

/** Quanto eu perco se o ataque acertar esta carta com estes poderes (0 = o ataque não passa). */
function loss(t: VCard, atkP: number, defP: number, b: BotBattle, x: ContCtx2): number {
  const lead = t.uid === x.s.leader?.uid
  const lethal = lead && x.s.life.length <= (b.doubleAttack ? 1 : 0)
  if (atkP < defP) return 0
  // Para não perder a partida valem também os counters da mão: basta chegar perto.
  if (lethal) return atkP - defP < counters(x) ? LOSE / 2 + (atkP - defP) / 2000 : LOSE
  if (lead) return (x.s.life.length <= 2 ? 2.6 : 1.5) * (b.doubleAttack ? 2 : 1)
  const atk = find(oppField(x), b.atk)
  return noKoInBattle(t, atk && x.byId.get(atk.id), x.effects) ? 0 : worth(t, x)
}
const counters = (x: ContCtx2) => x.s.hand.reduce((t, c) => t + handCounter(c, x.s, x.byId, x.effects), 0)

/** Cartas que podem virar o novo alvo do ataque. */
export function retargetCands(a: Retarget, x: ContCtx2, self: string): VCard[] {
  if (a.kind === 'redirect') return x.s.chars.filter((c) => x.byId.get(c.id)?.name === a.name && base(c, x) >= a.minBase)
  if (a.sel === 'this Character') return x.s.chars.filter((c) => c.uid === self)
  return field(x.s).filter((c) => (/Leader/.test(a.sel) || c.uid !== x.s.leader?.uid) && fieldMatches(c, a.sel, x, true, self) === true)
}

/** Pares que valem a pena trocar de poder base, do melhor para o pior. `gain` = poder que a troca põe onde ele ajuda. */
export function swapPairs(a: Swap, x: ContCtx2, b: BotBattle | null): { uids: string[]; gain: number }[] {
  const out: { uids: string[]; gain: number }[] = []
  if (a.leader) {
    // Líder com 1 Personagem, no ataque do oponente: o poder precisa ir para quem está sendo atacado.
    const L = x.s.leader
    if (L) for (const c of x.s.chars) out.push({ uids: [c.uid], gain: (base(c, x) - base(L, x)) * (b?.target === L.uid ? 1 : b?.target === c.uid ? -1 : 0) })
    return out.sort((p, q) => q.gain - p.gain)
  }
  const l = swapCands(a, x)
  const mine = !a.opp
  /** Minhas: quem ainda ataca neste turno. Do oponente: quem já dá para atacar, porque está descansado. */
  const front = (c: VCard) => (mine ? !c.rested && !cantAttack(c) && (c.playedTurn == null || c.playedTurn !== x.turn || hasKw(c, x.effects.get(c.id), 'Rush', 'Rush: Character')) : !!c.rested)
  for (const [i, p] of l.entries())
    for (const q of l.slice(i + 1)) {
      const d = base(q, x) - base(p, x)
      // Minhas: o poder maior vai para quem ataca. Do oponente: o menor vai para quem eu ataco.
      const gain = (Number(front(p)) - Number(front(q))) * (mine ? d : -d)
      out.push({ uids: [p.uid, q.uid], gain })
    }
  return out.sort((p, q) => q.gain - p.gain)
}
export function swapCands(a: Swap, x: ContCtx2): VCard[] {
  if (a.opp) return (x.opp?.chars ?? []).filter((c) => base(c, x) <= (a.maxBase ?? Infinity))
  return x.s.chars.filter((c) => !a.filter || (!!x.byId.get(c.id) && matchesFilter(x.byId.get(c.id)!, false, a.filter)))
}

/** Quais cartas descartar em "trash any number … +1000 power for every card": o mínimo que decide a batalha, ou nenhuma. */
export function trashPicks(a: Extract<Action, { kind: 'trashForPower' }>, cands: VCard[], x: ContCtx2, b: BotBattle | null, self: string): string[] {
  if (!b) return []
  const atk = find(b.defending ? oppField(x) : field(x.s), b.atk)
  const t = find(b.defending ? field(x.s) : oppField(x), b.target)
  if (!atk || !t || (a.self && self !== (b.defending ? t : atk).uid)) return []
  const atkP = powerOf(atk, x.byId.get(atk.id), true)
  const defP = powerOf(t, x.byId.get(t.id), false)
  // Primeiro as cartas que não servem de counter; depois as mais baratas.
  const hc = (c: VCard) => handCounter(c, x.s, x.byId, x.effects)
  const order = [...cands].sort((p, q) => hc(p) - hc(q) || (x.byId.get(p.id)?.cost ?? 0) - (x.byId.get(q.id)?.cost ?? 0))
  const price = (l: VCard[]) => l.reduce((n, c) => n + (hc(c) ? CARD * 1.3 : CARD * 0.7), 0)
  if (!b.defending) {
    const k = Math.ceil((defP - atkP) / a.per)
    const prize = t.uid === x.opp?.leader?.uid ? (x.opp.life ? 1.5 : LOSE) : worth(t, x)
    return k > 0 && k <= order.length && price(order.slice(0, k)) < prize ? order.slice(0, k).map((c) => c.uid) : []
  }
  const now = loss(t, atkP, defP, b, x)
  let best: VCard[] = []
  let net = 0
  for (let k = 1; k <= order.length; k++) {
    const l = order.slice(0, k)
    const g = now - loss(t, atkP, defP + k * a.per, b, x) - price(l)
    if (g > net) {
      net = g
      best = l
    }
  }
  return best.map((c) => c.uid)
}

/** O robô pula esta parte? null = não é uma das partes daqui (vale a regra geral). Quem chama já viu se dá para pagar. */
export function skipBattle(seg: Segment, x: ContCtx2, b: BotBattle | null, src: FxSource): boolean | null {
  const swap = seg.actions.find((a) => a.kind === 'swapBase')
  if (seg.actions.some((a) => a.kind === 'trashForPower')) return false
  if (seg.timing === 'oppAttack' || seg.actions.some((a) => a.kind === 'retarget' || a.kind === 'redirect')) return !b?.defending || defenseValue(seg, x, b, src).score <= 0
  // O evento que troca o poder de 2 do oponente já foi pago: usa sempre.
  if (swap?.kind === 'swapBase') return !swap.opp && !((swapPairs(swap, x, b)[0]?.gain ?? 0) > 0)
  return null
}
/** Melhor opção de um "Choose one" na defesa (fora dela, a primeira). */
export const chooseOpt = (a: Extract<Action, { kind: 'choose' }>, x: ContCtx2, b: BotBattle | null, src: FxSource): number =>
  b?.defending && !a.opp ? Math.max(0, defenseValue({ timing: 'oppAttack', text: '', actions: [a] }, x, b, src).opt ?? 0) : 0
/** Cartas que as regras fixas escolhem para as ações daqui; null = regra geral. */
export function battlePicks(a: Action, cands: VCard[], x: ContCtx2, b: BotBattle | null, self: string): string[] | null {
  if (a.kind === 'retarget' || a.kind === 'redirect') return retargetPick(a, x, b, self)
  if (a.kind === 'trashForPower') return trashPicks(a, cands, x, b, self)
  if (a.kind === 'swapBase') return swapPairs(a, x, b)[0]?.uids ?? []
  return null
}

type Value = { score: number; opt?: number }
/** Vale a pena usar esta parte de um [On Your Opponent's Attack]? score > 0 = usa; opt = a melhor opção de um "Choose one". */
export function defenseValue(seg: Segment, x: ContCtx2, b: BotBattle, src: FxSource): Value {
  const atk = find(oppField(x), b.atk)
  const t = find(field(x.s), b.target)
  if (!atk || !t) return { score: -1 }
  const me = find(field(x.s), src.uid) ?? { uid: src.uid, id: src.id }
  const atkP = powerOf(atk, x.byId.get(atk.id), true)
  const defP = powerOf(t, x.byId.get(t.id), false)
  const now = loss(t, atkP, defP, b, x)
  const value = (acts: Action[]): Value => {
    let da = 0
    let dd = 0
    let score = 0
    let opt: number | undefined
    /** Perda depois de mudar o alvo. */
    let moved = Infinity
    for (const a of acts) {
      // Condição falsa: a ação não acontece, mas o custo já foi pago.
      if (a.cond && checkCond(a.cond, me, x.byId.get(src.id), x) === false) continue
      if (a.kind === 'trashHand') score -= CARD * a.n
      else if (a.kind === 'donMinus') score -= DON * a.n
      // No turno do oponente os DON!! ativos só pagam eventos [Counter].
      else if (a.kind === 'restDon') score -= 0.3 * a.n
      else if (a.kind === 'trashSelf') score -= worth(me, x)
      else if (a.kind === 'restSelf') score -= hasKw(me, x.effects.get(me.id), 'Blocker') ? 1.2 : 0.2
      else if (a.kind === 'draw' || a.kind === 'donAdd' || a.kind === 'donActive') score += a.kind === 'draw' ? CARD * a.n : 0.4
      else if (a.kind === 'oppLifeTrash' || a.kind === 'oppTrashHand' || a.kind === 'play') score += 1.5
      else if (a.kind === 'selfPower' && src.uid === t.uid) dd += a.base ? Math.max(0, a.value - base(t, x)) : a.value
      else if (a.kind === 'leaderBase' && t.uid === x.s.leader?.uid) dd += Math.max(0, a.value - base(t, x))
      else if (a.kind === 'powerAll' && (t.uid !== x.s.leader?.uid || a.leader)) dd += a.value
      else if (a.kind === 'selfLabel' && a.label === 'Blocker') score += now >= LOSE / 2 ? now : now * 0.5
      else if (a.kind === 'retarget' || a.kind === 'redirect') {
        for (const c of retargetCands(a, x, src.uid)) if (c.uid !== t.uid) moved = Math.min(moved, loss(c, atkP, powerOf(c, x.byId.get(c.id), false), b, x))
      } else if (a.kind === 'swapBase') dd += Math.max(0, swapPairs(a, x, b)[0]?.gain ?? 0)
      else if (a.kind === 'choose') {
        const l = a.opts.map((o) => value(o.actions).score)
        // Quem escolhe é o oponente: conta a opção que me ajuda menos.
        const v = a.opp ? Math.min(...l) : Math.max(...l)
        opt = l.indexOf(v)
        score += v
      } else if (a.kind === 'target') {
        if (a.op === 'power' && a.who === 'mine' && canTarget(a, t, true, src, x)) dd += a.value ?? 0
        else if (a.op === 'power' && a.who === 'opp' && canTarget(a, atk, false, src, x)) da += a.value ?? 0
        else if (a.op === 'label' && a.label === 'Blocker') score += now * 0.5
        else if (a.who === 'opp' && ['ko', 'bounce', 'bottom', 'trash', 'rest'].includes(a.op)) {
          const l = oppField(x).filter((c) => canTarget(a, c, false, src, x))
          // Tirar o próprio atacante do campo também acaba com o ataque.
          if (a.op === 'rest') score += l.length ? 1.3 : 0
          else score += l.some((c) => c.uid === atk.uid) ? now + worth(atk, x) : Math.max(0, ...l.map((c) => worth(c, x)))
        }
      }
    }
    if (da || dd) score += now - loss(t, atkP + da, defP + dd, b, x)
    if (moved < now) score += now - moved
    return { score, opt }
  }
  return value(seg.actions)
}

/** Alvo que decide a batalha: o bônus vai em quem está sendo atacado, o −poder vai no atacante. Antes dos demais na ordem do robô. */
export function battleFirst<T extends { c: VCard; side: 'mine' | 'opp' }>(a: Action, order: T[], b: BotBattle | null): T[] {
  if (!b?.defending || a.kind !== 'target' || a.op !== 'power') return order
  const first = (a.value ?? 0) > 0 && !a.zero ? order.find((c) => c.side === 'mine' && c.c.uid === b.target) : order.find((c) => c.side === 'opp' && c.c.uid === b.atk)
  return first ? [first, ...order.filter((c) => c !== first)] : order
}

/** Novo alvo que menos dói perder. */
export function retargetPick(a: Retarget, x: ContCtx2, b: BotBattle | null, self: string): string[] {
  const atk = b && find(oppField(x), b.atk)
  if (!b || !atk) return []
  const atkP = powerOf(atk, x.byId.get(atk.id), true)
  const l = retargetCands(a, x, self).map((c) => ({ c, v: loss(c, atkP, powerOf(c, x.byId.get(c.id), false), b, x) }))
  return l.sort((p, q) => p.v - q.v).slice(0, 1).map((o) => o.c.uid)
}
