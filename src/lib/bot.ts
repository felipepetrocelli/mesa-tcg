/** Robô da Prática solo: decide a próxima jogada do turno dele (jogar cartas, ativar efeitos, dar DON!!, atacar, passar). */
import type { Card } from './cards'
import { parseEffect, type Segment } from './effects'
import { hasKw, hasTag, MAX_CHARS, powerOf } from './rules'
import type { VCard, VState } from './virtual'

export type BotMove = { kind: 'play'; c: VCard; cost: number; zone: 'chars' | 'stage' | 'trash' } | { kind: 'activate'; c: VCard } | { kind: 'don'; plan: { uid: string; n: number }[] } | { kind: 'attack'; a: VCard; t: VCard; target: 'leader' | 'char' } | { kind: 'end' }

type Ctx = {
  byId: Map<string, Card>
  effects: Map<string, string | null>
  turn: number
  tried: Set<string>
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

export function botMove(me: VState, opp: VState, x: Ctx): BotMove {
  const card = (c: VCard) => x.byId.get(c.id)
  // 1) Jogar cartas da mão: a mais cara que cabe nos DON!! ativos (Personagem, Estágio, evento [Main]).
  const playable = me.hand
    .map((c) => {
      const cd = card(c)
      if (!cd || x.tried.has(`play:${c.uid}`)) return null
      const cost = cd.cost ?? 0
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
    .sort((a, b) => b.cost - a.cost || b.pri - a.pri)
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
      .filter((c) => c !== me.leader)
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
    const chars = opp.chars.filter((c) => (c.rested || hitsActive) && powerOf(c, card(c), false) <= ap).sort((p, q) => (card(q)?.cost ?? 0) - (card(p)?.cost ?? 0))
    const bigChar = chars.find((c) => (card(c)?.cost ?? 0) >= 5)
    if (oppLeader && !onlyChars && ap >= lp && !(bigChar && opp.life.length > 2)) return { kind: 'attack', a, t: oppLeader, target: 'leader' }
    if (chars[0]) return { kind: 'attack', a, t: chars[0], target: 'char' }
    x.tried.add(`atk:${a.uid}`)
  }

  // 5) Efeitos de ativar que descansam a carta (depois dos ataques).
  for (const c of [me.leader, me.stage, ...me.chars]) if (c && !x.tried.has(`act2:${c.uid}`) && activatable(c, x, true).length) return { kind: 'activate', c }

  return { kind: 'end' }
}

/** Defesa do robô: bloqueador e o mínimo de counters para não tomar dano quando vale a pena. */
export function botDefense(o: { atk: number; doubleAttack: boolean; targetIsLeader: boolean; life: number; target: { uid: string; power: number; cost: number }; blockers: { uid: string; power: number; cost: number }[]; counters: { uid: string; value: number; cost: number }[]; don: number }): {
  blocker: string | null
  use: string[]
} {
  let defender = o.target
  let blocker: string | null = null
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
  const worth = defender === o.target ? (o.targetIsLeader ? o.life <= 2 || (o.doubleAttack && o.life <= 3) : o.target.cost >= 4) : true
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
