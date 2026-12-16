/** Robô da Prática solo: decide a próxima jogada do turno dele (jogar cartas, ativar efeitos, dar DON!!, atacar, passar). */
import type { Card } from './cards'
import { parseEffect, type Segment } from './effects'
import { hasKw, hasTag, MAX_CHARS, powerOf } from './rules'
import type { VCard, VState } from './virtual'
import { playCost } from './contFx'

export type BotMove = { kind: 'play'; c: VCard; cost: number; zone: 'chars' | 'stage' | 'trash' } | { kind: 'activate'; c: VCard } | { kind: 'don'; plan: { uid: string; n: number }[] } | { kind: 'attack'; a: VCard; t: VCard; target: 'leader' | 'char' } | { kind: 'end' }

/** Nível do robô: fácil (joga reto, só defende para não perder), normal, difícil (guarda bloqueadores, defende mais, derruba ameaças). */
export type BotLevel = 'easy' | 'normal' | 'hard'
export const BOT_LEVEL_NAME: Record<BotLevel, string> = { easy: 'Fácil', normal: 'Normal', hard: 'Difícil' }

type Ctx = {
  byId: Map<string, Card>
  effects: Map<string, string | null>
  turn: number
  tried: Set<string>
  level?: BotLevel
  /** Experimental: escolher a melhor combinação de cartas fora do lethal. */
  planAll?: boolean
}

/** Mão inicial ruim? (poucos Personagens baratos para os primeiros turnos). */
export function botWantsMulligan(s: VState, byId: Map<string, Card>, level: BotLevel = 'normal'): boolean {
  if (level === 'easy' || s.mulliganUsed) return false
  const early = s.hand.filter((c) => {
    const cd = byId.get(c.id)
    return cd?.category === 'Character' && (cd.cost ?? 0) <= 4
  }).length
  return early < 2
}

const ACT_TIMINGS = ['activateMain', 'main'] as const
/** Efeito de campo que o robô pode ativar agora ([Activate: Main], [Main] de Estágio). */
function activatable(c: VCard, x: Ctx, withRest: boolean): Segment[] {
  return parseEffect(x.effects.get(c.id)).filter(
    (g) =>
      (ACT_TIMINGS as readonly string[]).includes(g.timing) &&
      g.actions.length > 0 &&
      (!g.don || (c.don ?? 0) >= g.don) &&
      !(c.opt === x.turn && /\[Once Per Turn\]/.test(g.text)) &&
      !g.actions.some((a) => a.kind === 'donMinus' || a.kind === 'trashSelf') &&
      g.actions.some((a) => a.kind === 'restSelf') === withRest &&
      !(withRest && c.rested),
  )
}

/** Pode atacar agora? (mesmas regras da tela de ações). */
export function botCanAttack(c: VCard, isLeader: boolean, x: Ctx): boolean {
  if (x.turn <= 2 || c.rested || hasTag(c, 'Não ataca')) return false
  if (!isLeader && c.playedTurn === x.turn && !hasKw(c, x.effects.get(c.id), 'Rush', 'Rush: Character')) return false
  return true
}

type Play = { c: VCard; cost: number; zone: 'chars' | 'stage' | 'trash'; pri: number }

/**
 * Difícil: planeja o turno inteiro antes de jogar.
 * 1) Se dá para ganhar atacando (ataques que alcançam o Líder ≥ vidas + bloqueadores + 1), guarda os DON!! para os ataques.
 * 2) Senão, escolhe o melhor conjunto de cartas que cabe nos DON!! (todas as combinações), deixando DON!! para o Líder alcançar o do oponente.
 */
function planTurn(me: VState, opp: VState, x: Ctx, plays: Play[]): Set<string> {
  const card = (c: VCard) => x.byId.get(c.id)
  const oppLeader = opp.leader
  const lp = oppLeader ? powerOf(oppLeader, card(oppLeader), false) : Infinity
  const attackers = [me.leader, ...me.chars].filter((c): c is VCard => !!c && botCanAttack(c, c === me.leader, x))
  const blockers = opp.chars.filter((c) => !c.rested && hasKw(c, x.effects.get(c.id), 'Blocker')).length
  // Quantos atacantes alcançam o Líder com os DON!! que tenho.
  let don = me.donActive
  const gaps = attackers.map((c) => Math.max(0, Math.ceil((lp - powerOf(c, card(c), true)) / 1000))).sort((a, b) => a - b)
  let reach = 0
  for (const g of gaps) {
    if (g > don) break
    don -= g
    reach++
  }
  const dmg = (c: VCard) => (hasKw(c, x.effects.get(c.id), 'Double Attack') ? 2 : 1)
  const lethal = x.turn > 2 && attackers.length > 0 && reach >= opp.life.length + 1 + blockers && reach * Math.max(1, ...attackers.map(dmg)) >= opp.life.length + 1
  if (lethal) return new Set(plays.filter((p) => p.cost === 0).map((p) => p.c.uid))
  // Sem vitória à vista: joga como o normal (testado: escolher combinações perdia mais).
  if (!x.planAll) return new Set(plays.map((p) => p.c.uid))
  // Reserva: DON!! para o Líder alcançar o Líder do oponente (até 2).
  const leaderGap = me.leader && x.turn > 2 && botCanAttack(me.leader, true, x) ? Math.max(0, Math.ceil((lp - powerOf(me.leader, card(me.leader), true)) / 1000)) : 0
  const reserve = leaderGap <= 2 ? leaderGap : 0
  const budget = Math.max(0, me.donActive - reserve)
  const value = (p: Play) => {
    const cd = card(p.c)
    if (!cd) return 0
    const segs = parseEffect(x.effects.get(p.c.id))
    const onPlay = segs.some((g) => (g.timing === 'onPlay' || g.timing === 'main') && g.actions.length)
    const removal = segs.some((g) => g.actions.some((a) => a.kind === 'target' && a.who !== 'mine' && ['ko', 'bottom', 'bounce', 'trash', 'rest'].includes(a.op)))
    let v = p.cost * 1000 + (cd.power ?? 0) / 2 + (onPlay ? 1500 : 0) + (removal && opp.chars.length ? 2000 : 0)
    if (hasKw(p.c, x.effects.get(p.c.id), 'Blocker')) v += 600
    if (hasKw(p.c, x.effects.get(p.c.id), 'Rush')) v += x.turn > 2 ? 1500 : 0
    // Guardar counters altos para a defesa.
    v -= (cd.counter ?? 0) * 0.6
    if (p.zone === 'trash' && !removal) v -= 800
    return v
  }
  const slots = MAX_CHARS - me.chars.length
  let best: Play[] = []
  let bestV = 0
  const list = plays.slice(0, 12)
  for (let mask = 1; mask < 1 << list.length; mask++) {
    let cost = 0
    let chars = 0
    let stages = 0
    let v = 0
    const pick: Play[] = []
    for (let i = 0; i < list.length; i++) {
      if (!(mask & (1 << i))) continue
      const p = list[i]
      cost += p.cost
      if (p.zone === 'chars') chars++
      if (p.zone === 'stage') stages++
      v += value(p)
      pick.push(p)
    }
    if (cost > budget || chars > slots || stages > 1) continue
    if (v > bestV) {
      bestV = v
      best = pick
    }
  }
  return new Set(best.map((p) => p.c.uid))
}

export function botMove(me: VState, opp: VState, x: Ctx): BotMove {
  const card = (c: VCard) => x.byId.get(c.id)
  const level = x.level ?? 'normal'
  // Guarda os counters bons: entre jogadas parecidas, prefere baixar a carta com counter menor.
  const score = (p: { c: VCard; cost: number; pri: number }) => p.cost * 1000 + p.pri - (level === 'easy' ? 0 : (card(p.c)?.counter ?? 0) / 2)
  // 1) Jogar cartas da mão: a mais cara que cabe nos DON!! ativos (Personagem, Estágio, evento [Main]).
  const playable = me.hand
    .map((c) => {
      const cd = card(c)
      if (!cd || x.tried.has(`play:${c.uid}`)) return null
      const cost = playCost(cd, me, x.byId, x.effects)
      if (cost > me.donActive) return null
      if (cd.category === 'Character') return me.chars.length < MAX_CHARS ? { c, cost, zone: 'chars' as const, pri: 2 } : null
      if (cd.category === 'Stage') return me.stage ? null : { c, cost, zone: 'stage' as const, pri: 1 }
      if (cd.category === 'Event') {
        const main = parseEffect(x.effects.get(c.id)).find((g) => g.timing === 'main' && g.actions.length)
        // Evento que só tem [Counter] fica guardado para a defesa.
        return main ? { c, cost, zone: 'trash' as const, pri: 0 } : null
      }
      return null
    })
    .filter((p): p is NonNullable<typeof p> => !!p)
    .sort((a, b) => score(b) - score(a))
  if (level === 'hard' && playable.length) {
    const plan = planTurn(me, opp, x, playable)
    for (let i = playable.length - 1; i >= 0; i--) if (!plan.has(playable[i].c.uid)) playable.splice(i, 1)
  }
  if (playable[0])
    return {
      kind: 'play',
      c: playable[0].c,
      cost: playable[0].cost,
      zone: playable[0].zone,
    }

  // 2) Efeitos de ativar que não descansam a carta (antes de atacar).
  for (const c of [me.leader, me.stage, ...me.chars]) if (c && !x.tried.has(`act:${c.uid}`) && activatable(c, x, false).length) return { kind: 'activate', c }

  const attackers = [me.leader, ...me.chars].filter((c): c is VCard => !!c && botCanAttack(c, c === me.leader, x))
  const oppLeader = opp.leader
  const lp = oppLeader ? powerOf(oppLeader, card(oppLeader), false) : Infinity
  // 3) DON!! ativos que sobraram: primeiro nos Personagens a que falta pouco para alcançar o Líder do oponente, o resto no Líder.
  if (me.donActive > 0 && x.turn > 2 && attackers.length && !x.tried.has('don')) {
    let left = me.donActive
    const plan: { uid: string; n: number }[] = []
    const need = attackers
      .filter((c) => c !== me.leader && level !== 'easy')
      .map((c) => ({ c, k: Math.max(0, Math.ceil((lp - powerOf(c, card(c), true)) / 1000)) }))
      .filter((v) => v.k > 0)
      .sort((p, q) => p.k - q.k)
    for (const v of need) {
      if (v.k > left) continue
      plan.push({ uid: v.c.uid, n: v.k })
      left -= v.k
    }
    if (left > 0) plan.push({ uid: (attackers.find((c) => c === me.leader) ?? attackers[0]).uid, n: left })
    return { kind: 'don', plan }
  }

  // 4) Ataques: personagens primeiro, Líder por último.
  const order = [...attackers].sort((a, b) => (a === me.leader ? 1 : 0) - (b === me.leader ? 1 : 0) || powerOf(a, card(a), true) - powerOf(b, card(b), true))
  for (const a of order) {
    if (x.tried.has(`atk:${a.uid}`)) continue
    const ap = powerOf(a, card(a), true)
    const onlyChars = a !== me.leader && a.playedTurn === x.turn && !hasKw(a, x.effects.get(a.id), 'Rush') && hasKw(a, x.effects.get(a.id), 'Rush: Character')
    const hitsActive = hasKw(a, x.effects.get(a.id), 'Ataca ativos')
    // Provocação (Captain John): só dá para atacar essa carta.
    const taunt = opp.chars.find((c) => c.ck?.includes('Provocar'))
    if (taunt) {
      if (powerOf(taunt, card(taunt), false) <= ap) return { kind: 'attack', a, t: taunt, target: 'char' }
      x.tried.add(`atk:${a.uid}`)
      continue
    }
    const chars = opp.chars.filter((c) => (c.rested || hitsActive) && powerOf(c, card(c), false) <= ap).sort((p, q) => (card(q)?.cost ?? 0) - (card(p)?.cost ?? 0))
    const lethal = opp.life.length === 0
    // Difícil: um [Blocker] fica em casa para defender, a não ser que o ataque possa ganhar o jogo.
    if (level === 'hard' && a !== me.leader && !lethal && hasKw(a, x.effects.get(a.id), 'Blocker') && me.chars.filter((c) => !c.rested && hasKw(c, x.effects.get(c.id), 'Blocker')).length <= 1) {
      x.tried.add(`atk:${a.uid}`)
      continue
    }
    // Ameaça: Personagem caro ou forte do oponente, descansado, que dá para derrubar.
    const threat = level === 'easy' ? undefined : chars.find((c) => (card(c)?.cost ?? 0) >= (level === 'hard' ? 4 : 5) || powerOf(c, card(c), false) >= 6000)
    if (oppLeader && !onlyChars && ap >= lp && (lethal || !(threat && opp.life.length > 2))) return { kind: 'attack', a, t: oppLeader, target: 'leader' }
    if (level !== 'easy' && chars[0]) return { kind: 'attack', a, t: threat ?? chars[0], target: 'char' }
    x.tried.add(`atk:${a.uid}`)
  }

  // 5) Efeitos de ativar que descansam a carta (depois dos ataques).
  for (const c of [me.leader, me.stage, ...me.chars]) if (c && !x.tried.has(`act2:${c.uid}`) && activatable(c, x, true).length) return { kind: 'activate', c }

  return { kind: 'end' }
}

/** Defesa do robô: bloqueador e o mínimo de counters para não tomar dano quando vale a pena. */
export function botDefense(o: { atk: number; doubleAttack: boolean; targetIsLeader: boolean; life: number; target: { uid: string; power: number; cost: number }; blockers: { uid: string; power: number; cost: number }[]; counters: { uid: string; value: number; cost: number }[]; don: number; level?: BotLevel }): {
  blocker: string | null
  use: string[]
} {
  const level = o.level ?? 'normal'
  let defender = o.target
  let blocker: string | null = null
  // Fácil: só defende quando o ataque ganharia o jogo.
  if (level === 'easy' && !(o.targetIsLeader && o.life <= (o.doubleAttack ? 1 : 0))) return { blocker: null, use: [] }
  const strong = [...o.blockers].filter((b) => b.power > o.atk).sort((a, b) => a.cost - b.cost)[0]
  const desperate = o.targetIsLeader && o.life <= (o.doubleAttack ? 1 : 0)
  if (strong && (o.targetIsLeader || o.target.cost >= strong.cost)) {
    blocker = strong.uid
    defender = strong
  } else if (o.blockers.length && (desperate || (o.targetIsLeader && o.life <= 1))) {
    const cheap = [...o.blockers].sort((a, b) => a.cost - b.cost)[0]
    // Bloqueador que vai cair: só para salvar a partida, sem gastar counters nele.
    return { blocker: cheap.uid, use: [] }
  }
  if (defender.power > o.atk) return { blocker, use: [] }
  const lifeLine = level === 'hard' ? 3 : 2
  const worth = defender === o.target ? (o.targetIsLeader ? o.life <= lifeLine || (o.doubleAttack && o.life <= lifeLine + 1) : o.target.cost >= (level === 'hard' ? 3 : 4)) : true
  if (!worth) return { blocker, use: [] }
  const need = o.atk - defender.power + 1
  // Menor conjunto de counters (menos cartas, depois menos poder gasto) que segura o ataque.
  const cs = o.counters.slice(0, 12)
  let best: { set: string[]; n: number; sum: number } | null = null
  for (let mask = 1; mask < 1 << cs.length; mask++) {
    let sum = 0
    let don = 0
    const set: string[] = []
    for (let i = 0; i < cs.length; i++)
      if (mask & (1 << i)) {
        sum += cs[i].value
        don += cs[i].cost
        set.push(cs[i].uid)
      }
    if (sum < need || don > o.don) continue
    if (!best || set.length < best.n || (set.length === best.n && sum < best.sum)) best = { set, n: set.length, sum }
  }
  return { blocker, use: best?.set ?? [] }
}

/** Velocidade do robô: "mesa.botFast" = 1 deixa as pausas bem curtas (testes, assistir robô × robô rápido). */
export const botMs = (ms: number) => {
  try {
    return localStorage.getItem('mesa.botFast') === '1' ? Math.max(60, Math.round(ms / 6)) : ms
  } catch {
    return ms
  }
}
