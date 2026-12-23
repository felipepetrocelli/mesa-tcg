/**
 * Dica do treino: o que o robô difícil faria no lugar do jogador, e por quê.
 * A escolha é a mesma busca do robô (botSearch.ts), com a mesma regra de não espiar. Depois, partidas novas comparam a
 * jogada escolhida com a segunda melhor e com não fazer nada: daí saem a chance de vitória e os motivos.
 * Os textos saem prontos e em português; o inglês é traduzido na tela.
 */
import type { BotMove } from './bot'
import { candidates, defenses, effectOptions, hideFrom, rankOptions, startMove, startTrigger, type SearchOpts } from './botSearch'
import { actionLabel, parseEffect } from './effects'
import { hasKw, powerOf } from './rules'
import { other, seeded, Sim, type Cards, type Defense, type FxAsk, type FxChoice, type FxPoint, type Known, type Side, type SimState, type TrigPoint } from './sim'
import { noKoInBattle } from './targets'
import type { VCard } from './virtual'

export type TipAsk = { kind: 'move' } | { kind: 'defense' } | { kind: 'effect'; pt: FxPoint; ask: FxAsk } | { kind: 'trigger'; pt: TrigPoint }
export type Tip = {
  /** O que fazer, numa frase. */
  text: string
  /** Por quê: do mais importante para o menos. */
  why: string[]
  /** Chance de vitória nas partidas simuladas (0 a 1): a jogada da dica primeiro, depois as outras comparadas. */
  odds: { text: string; win: number }[]
  /** As outras opções dão quase no mesmo. */
  close: boolean
  /** Cartas para destacar na mesa. */
  uids: string[]
  /** Escolha dentro de um efeito (a janela segue para a próxima parte quando é "não use"). */
  choice?: FxChoice
}

/** Médias das partidas simuladas de uma opção. As contas de vida, mão e campo são até o próximo turno de quem pediu. */
type Stat = { win: number; now: number; oppLife: number; oppHand: number; oppField: number; life: number; hand: number; field: number }
const FIELDS = ['win', 'now', 'oppLife', 'oppHand', 'oppField', 'life', 'hand', 'field'] as const

/** Joga cada opção nas mesmas partidas embaralhadas. */
function measure<T>(x: Cards, root: SimState, me: Side, options: T[], start: (g: Sim, o: T) => void, o: SearchOpts, known?: Known) {
  const t0 = performance.now()
  const seed = o.seed ?? Math.floor(Math.random() * 2 ** 31)
  const foe = other(me)
  const sum: Stat[] = options.map(() => ({ win: 0, now: 0, oppLife: 0, oppHand: 0, oppField: 0, life: 0, hand: 0, field: 0 }))
  const wins: number[][] = options.map(() => [])
  let n = 0
  // Pelo menos algumas partidas, mesmo num aparelho lento.
  while (n < Math.min(12, (o.sims ?? Infinity) / options.length) || (n * options.length < (o.sims ?? Infinity) && performance.now() - t0 < o.ms)) {
    const world = hideFrom(root, me, seeded(seed + n * 7919), known)
    options.forEach((opt, i) => {
      const g = new Sim(x, world, seeded(seed + n * 104729 + 1))
      start(g, opt)
      const S = sum[i]
      g.play(root.turn + 1)
      if (g.winner === me && g.turn === root.turn) S.now++
      g.play(root.turn + (root.active === me ? 2 : 1))
      S.oppLife += g.p[foe].life.length
      S.oppHand += g.p[foe].hand.length
      S.oppField += g.p[foe].chars.length
      S.life += g.p[me].life.length
      S.hand += g.p[me].hand.length
      S.field += g.p[me].chars.length
      g.play()
      const w = g.winner == null ? 0.5 : g.winner === me ? 1 : 0
      S.win += w
      wins[i].push(w)
    })
    n++
  }
  for (const S of sum) for (const k of FIELDS) S[k] /= n
  /** A opção j é claramente melhor que a i? (diferença nas mesmas partidas acima do ruído) */
  const beats = (j: number, i: number) => {
    const d = wins[j].map((w, k) => w - wins[i][k])
    const avg = d.reduce((a, b) => a + b, 0) / n
    const sd = Math.sqrt(d.reduce((a, b) => a + (b - avg) ** 2, 0) / n)
    return avg > 0 && avg > (2 * sd) / Math.sqrt(n)
  }
  return { stat: sum, beats }
}

type Plan<T> = { me: Side; options: T[]; start: (g: Sim, o: T) => void; known?: Known; /** "Não fazer nada": sempre entra na comparação. */ idle?: T; /** Nome da opção na lista de chances. */ name: (o: T) => string; /** Complemento de "comparado a …". */ idleText: string }

function compare<T>(x: Cards, s: SimState, p: Plan<T>, o: SearchOpts) {
  const part = (k: number): SearchOpts => ({ ...o, ms: o.ms * k, sims: o.sims && Math.ceil(o.sims * k) })
  const order = rankOptions(x, s, p.me, p.options, p.start, part(0.45), p.known)
  // Opções diferentes com o mesmo nome (duas cópias da mesma carta) contam como uma.
  const list: T[] = []
  for (const q of [...order.slice(0, 2), ...(p.idle !== undefined ? [p.idle] : [])]) if (!list.some((l) => p.name(l) === p.name(q))) list.push(q)
  const { stat, beats } = measure(x, s, p.me, list, p.start, { ...part(0.55), seed: o.seed != null ? o.seed + 77 : undefined }, p.known)
  // Medindo de novo, com mais partidas, a segunda foi melhor: troca. Não fazer nada só ganha se for claramente melhor.
  const isIdle = (i: number) => p.idle !== undefined && p.name(list[i]) === p.name(p.idle)
  let top = 0
  for (let i = 1; i < list.length; i++) if (isIdle(i) ? beats(i, top) : stat[i].win > stat[top].win && !(isIdle(top) && !beats(i, top))) top = i
  const rest = list.map((_, i) => i).filter((i) => i !== top).sort((a, b) => stat[b].win - stat[a].win)
  const idle = list.findIndex((_, i) => isIdle(i))
  return {
    pick: list[top],
    odds: [top, ...rest].map((i) => ({ text: p.name(list[i]), win: stat[i].win })),
    close: rest.length > 0 && rest.some((i) => !beats(top, i) && stat[top].win - stat[i].win < 0.1),
    why: idle >= 0 && idle !== top ? gains(stat[top], stat[idle], p.idleText) : stat[top].now >= 0.5 ? [nowText(stat[top].now)] : [],
  }
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const nowText = (v: number) => `Em ${pct(v)} das partidas simuladas, você vence ainda neste turno.`
const num = (v: number) => v.toFixed(1).replace('.0', '').replace('.', ',')
const units = (v: number, one: string, many: string) => `${num(v)} ${v < 1.95 ? one : many}`

/** O que a jogada muda até o próximo turno, em relação a não fazer nada. Só o que pesa (no máximo 2). */
function gains(a: Stat, b: Stat, than: string): string[] {
  if (a.now >= 0.5) return [nowText(a.now)]
  const l: [number, number, string][] = [
    [b.oppLife - a.oppLife, 1.2, `o oponente fica com ${units(b.oppLife - a.oppLife, 'vida', 'vidas')} a menos`],
    [a.life - b.life, 1.2, `você fica com ${units(a.life - b.life, 'vida', 'vidas')} a mais`],
    [b.oppField - a.oppField, 1.1, `o oponente fica com ${units(b.oppField - a.oppField, 'Personagem', 'Personagens')} a menos`],
    [a.field - b.field, 1.1, `você fica com ${units(a.field - b.field, 'Personagem', 'Personagens')} a mais`],
    [b.oppHand - a.oppHand, 0.7, `o oponente fica com ${units(b.oppHand - a.oppHand, 'carta', 'cartas')} a menos na mão`],
    [a.hand - b.hand, 0.7, `você fica com ${units(a.hand - b.hand, 'carta', 'cartas')} a mais na mão`],
  ]
  const top = l
    .filter(([d]) => d >= 0.3)
    .sort((p, q) => q[0] * q[1] - p[0] * p[1])
    .slice(0, 2)
    .map(([, , t]) => t)
  return top.length ? [`Até o seu próximo turno, em média, comparado a ${than}: ${top.join('; ')}.`] : []
}

/** Quanto de counter falta para `def` segurar `atk` (empate é do atacante). */
const toHold = (atk: number, def: number) => (Math.floor((atk - def) / 1000) + 1) * 1000

export function advise(x: Cards, s: SimState, q: TipAsk, o: SearchOpts): Tip {
  if (q.kind === 'move') return moveTip(x, s, o)
  if (q.kind === 'defense') return defenseTip(x, s, o)
  if (q.kind === 'trigger') return triggerTip(x, s, q.pt, o)
  return effectTip(x, s, q.pt, q.ask, o)
}

function moveTip(x: Cards, s: SimState, o: SearchOpts): Tip {
  const { byId, effects } = x
  const sim = new Sim(x, s, seeded(1))
  const me = sim.cont(s.active)
  const opp = sim.cont(other(s.active))
  const nm = (c: VCard) => (c.uid === me.leader?.uid ? 'o seu Líder' : (byId.get(c.id)?.name ?? c.id))
  const at = (u: string) => [me.leader, ...me.chars].find((c) => c?.uid === u)
  const label = (mv: BotMove): string => {
    if (mv.kind === 'end') return 'Passar o turno agora'
    if (mv.kind === 'play') return `Jogar ${nm(mv.c)}`
    if (mv.kind === 'activate') return `Ativar o efeito ${mv.c.uid === me.leader?.uid ? 'do seu Líder' : `de ${nm(mv.c)}`}`
    if (mv.kind === 'attack') return `Atacar ${mv.target === 'leader' ? 'o Líder' : nm(mv.t)} com ${nm(mv.a)}`
    return `Dar DON!!: ${mv.plan.map((p) => `${p.n} para ${at(p.uid) ? nm(at(p.uid)!) : '?'}`).join(', ')}`
  }
  const end: BotMove = { kind: 'end' }
  const r = compare(x, s, { me: s.active, options: candidates(sim), start: startMove, idle: end, name: label, idleText: 'passar o turno agora' }, o)
  const mv = r.pick
  const why: string[] = []
  const uids: string[] = []
  const lp = opp.leader ? powerOf(opp.leader, byId.get(opp.leader.id), false) : 0
  if (mv.kind === 'attack') {
    uids.push(mv.a.uid, mv.t.uid)
    const eff = effects.get(mv.a.id)
    const ap = powerOf(mv.a, byId.get(mv.a.id), true)
    const tp = powerOf(mv.t, byId.get(mv.t.id), false)
    const hold = `Ataque de ${ap} contra ${tp}: para segurar, o oponente precisa ${hasKw(mv.a, eff, 'Unblockable') ? '' : 'bloquear ou '}gastar ${toHold(ap, tp)} de counter.`
    if (mv.target === 'leader') {
      why.push(hold)
      if (!opp.life.length) why.unshift('O oponente está sem vidas: se este ataque passar, você vence.')
      else why.push(hasKw(mv.a, eff, 'Double Attack') ? 'Se passar, ele perde 2 vidas.' : 'Se passar, ele perde 1 vida.')
    } else {
      why.push(hold)
      if (!noKoInBattle(mv.t, byId.get(mv.a.id), effects)) why.push(`Se passar, nocauteia ${nm(mv.t)}.`)
    }
  } else if (mv.kind === 'don') {
    for (const p of mv.plan) {
      const c = at(p.uid)
      if (!c) continue
      uids.push(c.uid)
      const before = powerOf(c, byId.get(c.id), true)
      const after = before + p.n * 1000
      const who = c.uid === me.leader?.uid ? 'Seu Líder' : nm(c)
      if (parseEffect(effects.get(c.id)).some((g) => g.don && (c.don ?? 0) < g.don && (c.don ?? 0) + p.n >= g.don)) why.push(`${who} liga o efeito que pede DON!!.`)
      // O alvo pode ser um Personagem: diz só o que é certo.
      why.push(before < lp && after >= lp ? `${who} vai a ${after} de poder e alcança o Líder do oponente (${lp}).` : after >= lp ? `${who} vai a ${after} de poder: para segurar o ataque no Líder, o oponente precisa gastar ${toHold(after, lp)} de counter.` : `${who} vai a ${after} de poder.`)
    }
  } else if (mv.kind === 'play') {
    uids.push(mv.c.uid)
    const eff = effects.get(mv.c.id)
    if (mv.zone === 'chars' && hasKw(mv.c, eff, 'Blocker')) why.push('Tem [Blocker]: já ajuda a segurar os ataques do próximo turno do oponente.')
    if (mv.zone === 'chars' && hasKw(mv.c, eff, 'Rush')) why.push('Tem [Rush]: pode atacar neste turno.')
    if (mv.zone !== 'trash' && parseEffect(eff).some((g) => g.timing === 'onPlay' && g.actions.length)) why.push('O efeito [On Play] dela acontece agora.')
    if (mv.cost) why.push(`Usa ${mv.cost} dos seus ${me.donActive} DON!! ativos.`)
  } else if (mv.kind === 'activate') {
    uids.push(mv.c.uid)
    const seg = parseEffect(effects.get(mv.c.id)).find((g) => (g.timing === 'activateMain' || g.timing === 'main') && g.actions.length)
    if (seg) why.push(`O efeito faz: ${seg.actions.map(actionLabel).join('; ')}.`)
  } else {
    why.push('Nenhuma outra jogada aumentou a sua chance de vitória.')
    if (me.donActive && me.hand.some((c) => /\[Counter\]/.test(effects.get(c.id) ?? '') && byId.get(c.id)?.category === 'Event')) why.push('Os DON!! ativos que sobrarem pagam seus eventos [Counter] na defesa.')
    if (me.chars.some((c) => !c.rested && hasKw(c, effects.get(c.id), 'Blocker'))) why.push('Quem tem [Blocker] e não atacou fica de pé para defender.')
  }
  return { text: `${label(mv)}.`, why: [...r.why.filter((t) => t.startsWith('Em ')), ...why, ...r.why.filter((t) => !t.startsWith('Em '))], odds: r.odds, close: r.close, uids }
}

function defenseTip(x: Cards, s: SimState, o: SearchOpts): Tip {
  const { byId } = x
  const sim = new Sim(x, s, seeded(1))
  const D = s.battle!.defender
  const d = sim.defenseInfo()
  const nm = (u: string) => {
    const c = [...d.s.hand, ...d.s.chars].find((h) => h.uid === u)
    return c ? (byId.get(c.id)?.name ?? c.id) : '?'
  }
  const none: Defense = { blocker: null, use: [] }
  const label = (v: Defense) => {
    const use = v.use.map(nm).join(' + ')
    if (v.blocker) return `Bloquear com ${nm(v.blocker)}${use ? ` e usar ${use}` : ''}`
    return use ? `Usar ${use} da mão` : 'Deixar o ataque passar'
  }
  const holds = !!d.target && d.target.power > d.power
  const r = compare(x, s, { me: D, options: defenses(sim), start: (g, v) => g.defend(v), idle: none, name: label, idleText: 'deixar passar' }, o)
  const v = r.pick
  const why: string[] = []
  const lost = d.doubleAttack ? 2 : 1
  const life = d.s.life.length
  if (d.target && holds && !v.blocker && !v.use.length) why.push(`${d.target.power} de defesa contra ${d.power}: o ataque não passa sozinho.`)
  else if (d.target && !v.blocker && !v.use.length) {
    const need = toHold(d.power, d.target.power)
    why.push(d.targetIsLeader ? (life >= lost ? `Segurar custaria ${need} de counter, e você ainda fica com ${life - lost} ${life - lost === 1 ? 'vida' : 'vidas'}.` : `Segurar custaria ${need} de counter.`) : `Segurar custaria ${need} de counter.`)
    if (d.targetIsLeader && !d.banish && life >= lost) why.push(lost === 1 ? 'A vida perdida vira uma carta na sua mão.' : 'As vidas perdidas viram cartas na sua mão.')
  } else {
    if (d.targetIsLeader && life < lost) why.push('Se o ataque passar, você perde a partida.')
    const value = [...d.cards, ...d.events].filter((c, i, l) => v.use.includes(c.uid) && l.findIndex((q) => q.uid === c.uid) === i).reduce((t, c) => t + c.value, 0)
    const def = v.blocker ? d.blockers.find((b) => b.uid === v.blocker) : d.target
    if (def && value) why.push(`+${value} de counter: ${def.power + value} de defesa contra ${d.power}.`)
    else if (def && v.blocker) why.push(def.power > d.power ? `${nm(v.blocker)} tem ${def.power} de poder contra ${d.power} e continua em campo.` : `${nm(v.blocker)} recebe o ataque no lugar ${d.targetIsLeader ? 'do Líder' : 'do alvo'}.`)
  }
  return { text: `${label(v)}.`, why: [...why, ...r.why], odds: r.odds, close: r.close, uids: [...(v.blocker ? [v.blocker] : []), ...v.use] }
}

function triggerTip(x: Cards, s: SimState, pt: TrigPoint, o: SearchOpts): Tip {
  const c = pt.cards[0]
  const name = x.byId.get(c.id)?.name ?? c.id
  const label = (use: boolean) => (use ? 'Ativar o [Trigger]' : 'Guardar a carta na mão')
  const r = compare(x, s, { me: pt.side, options: [true, false], start: startTrigger(pt), name: label, idle: false, idleText: 'guardar a carta' }, o)
  const cd = x.byId.get(c.id)
  const why = r.pick ? r.why : [cd?.counter ? `${name} vale mais na mão: tem +${cd.counter} de counter.` : `${name} vale mais na mão do que o efeito.`]
  return { text: `${label(r.pick)}.`, why, odds: r.odds, close: r.close, uids: [] }
}

function effectTip(x: Cards, s: SimState, pt: FxPoint, ask: FxAsk, o: SearchOpts): Tip {
  const seg = pt.segs[pt.si]
  const what = seg?.actions.map(actionLabel).join('; ') ?? ''
  const label = (c: FxChoice): string => {
    if (c.kind === 'use') return c.use ? `Usar: ${what}` : 'Não usar esta parte'
    if (c.kind === 'opt') {
      const a = seg?.actions[pt.ai]
      const opt = a?.kind === 'choose' ? a.opts[c.i] : null
      return `Opção ${c.i + 1}${opt ? `: ${opt.actions.length ? opt.actions.map(actionLabel).join('; ') : opt.label}` : ''}`
    }
    const names = c.uids.map((u) => (ask.kind === 'pick' ? ask.cands.find((q) => q.uid === u)?.name : null) ?? '?')
    return names.length ? `Escolher ${names.join(' + ')}` : 'Não escolher nenhuma'
  }
  const options = effectOptions(ask)
  const idle = options.find((c) => (c.kind === 'use' && !c.use) || (c.kind === 'pick' && !c.uids.length))
  const r = compare<FxChoice>(x, s, { me: pt.prompt.side, options, start: (g, c) => g.resume(pt, c), known: ask.kind === 'pick' ? ask.known : undefined, name: label, idle, idleText: 'não usar' }, o)
  return { text: `${label(r.pick)}.`, why: r.why, odds: r.odds, close: r.close, uids: r.pick.kind === 'pick' ? r.pick.uids : [], choice: r.pick }
}
