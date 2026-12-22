/**
 * Efeitos contínuos: frases que valem o tempo todo (sem [On Play], [When Attacking]…), com condições
 * como [DON!! x1], [Your Turn], "If your Leader has the {X} type", "If you have 2 or less Life cards".
 * Lê o texto, confere as condições no tabuleiro e devolve poder, custo e palavras-chave extras de cada carta.
 */
import type { Card } from '../decks/cards'
import { matchesFilter, NEGATED } from './effects'
import type { VCard, VState } from './virtual'

/** O que o tabuleiro do oponente mostra (quantidades e cartas em campo). */
export type OppView = { life: number; hand: number; don: number; chars: VCard[]; leader?: VCard | null }

export type ContCtx2 = {
  s: VState
  opp: OppView | null
  myTurn: boolean
  byId: Map<string, Card>
  effects: Map<string, string | null>
  /** Custo extra contínuo já calculado das minhas cartas (uid → +custo), da 1ª passada. */
  costMap?: Map<string, number>
}

/** "+N cost" fixo da própria carta (ex.: Ripley "This Character gains +12 cost"), sem condições. */
function staticSelfCost(id: string, effects: Map<string, string | null>): number {
  let t = 0
  for (const r of contRules(effects.get(id))) if (!r.don && !r.turn && !r.conds.length) for (const e of r.effs) if (e.who === 'self') t += e.cost ?? 0
  return t
}

/** Custo atual de uma carta em campo: base + mudanças temporárias + efeitos contínuos. */
export function costNow(v: VCard, c: Pick<ContCtx2, 'byId' | 'effects' | 'costMap' | 's'>): number {
  const base = c.byId.get(v.id)?.cost ?? 0
  const mine = c.s.chars.some((x) => x.uid === v.uid) || c.s.leader?.uid === v.uid
  const cont = mine && c.costMap ? (c.costMap.get(v.uid) ?? 0) : (v.cc ?? staticSelfCost(v.id, c.effects))
  return Math.max(0, base + (v.cm ?? 0) + cont)
}

/** Resultado para uma carta: bônus de poder, de custo e palavras-chave ganhas. */
export type ContOut = { power: number; cost: number; kw: string[] }

const TIMING = /^\[(On Play|When Attacking|On K\.O\.|Activate: ?Main|Main|Counter|Trigger|End of Your Turn|On Your Opponent's Attack|On Block)\]/

/** Frases contínuas do texto (fora dos blocos de momento). */
export function contSentences(effect: string | null | undefined): string[] {
  if (!effect) return []
  const text = effect.replace(/\([^)]*\)/g, '')
  const sents = text.split(/(?<=\.)\s+(?=\[|[A-Z])/)
  const out: string[] = []
  let timed = false
  for (const raw of sents) {
    const s = raw.trim()
    if (!s) continue
    // Tira os prefixos de condição para ver se começa um bloco de momento.
    const rest = s.replace(/^(\[(?:DON!! x\d+|Your Turn|Opponent's Turn|Once Per Turn)\]\s*)+/, '')
    if (TIMING.test(rest)) timed = true
    else if (rest !== s || !timed) {
      timed = false
      out.push(s)
    }
  }
  return out
}

const n = (x: string) => Number(x)

/** Confere uma condição ("your Leader has the {X} type", "you have 2 or less Life cards"…). null = não entendi. */
export function checkCond(cond: string, me: VCard, card: Card | undefined, c: ContCtx2): boolean | null {
  const { s, opp, byId } = c
  const leader = s.leader ? byId.get(s.leader.id) : undefined
  const count = (arr: VCard[], f: (x: Card) => boolean) => arr.filter((v) => {
    const cd = byId.get(v.id)
    return !!cd && f(cd)
  }).length
  const donField = s.donActive + s.donRested + [s.leader, ...s.chars].reduce((t, v) => t + (v?.don ?? 0), 0)
  let m: RegExpExecArray | null
  const t = cond.trim()
  if ((m = /^your Leader has the \{([^}]+)\} type$/.exec(t))) return !!leader?.types.some((x) => x === m![1] || x.includes(m![1]))
  if ((m = /^your Leader's type includes "([^"]+)"$/.exec(t))) return !!leader?.types.some((x) => x.includes(m![1]))
  if ((m = /^your Leader is \[([^\]]+)\]$/.exec(t))) return leader?.name === m[1]
  if ((m = /^your Leader has the <([A-Za-z]+)> attribute$/.exec(t))) return !!leader?.attributes?.includes(m[1])
  if (/^your Leader is multicolored$/.test(t)) return (leader?.colors.length ?? 0) > 1
  if ((m = /^you have (\d+) or (less|more) Life cards?$/.exec(t))) return m[2] === 'less' ? s.life.length <= n(m[1]) : s.life.length >= n(m[1])
  if ((m = /^you have (\d+) Life cards?$/.exec(t))) return s.life.length === n(m[1])
  if ((m = /^your opponent has (\d+) or (less|more) Life cards?$/.exec(t))) return opp ? (m[2] === 'less' ? opp.life <= n(m[1]) : opp.life >= n(m[1])) : null
  if (/^you have less Life cards than your opponent$/.test(t)) return opp ? s.life.length < opp.life : null
  if ((m = /^you have (\d+) or (less|more) cards in your hand$/.exec(t))) return m[2] === 'less' ? s.hand.length <= n(m[1]) : s.hand.length >= n(m[1])
  if ((m = /^your opponent has (\d+) or (less|more) cards in their hand$/.exec(t))) return opp ? (m[2] === 'less' ? opp.hand <= n(m[1]) : opp.hand >= n(m[1])) : null
  if ((m = /^you have (\d+) or more cards in your trash$/.exec(t))) return s.trash.length >= n(m[1])
  if ((m = /^you have (\d+) or more Events in your trash$/.exec(t))) return count(s.trash, (x) => x.category === 'Event') >= n(m[1])
  if ((m = /^you have (\d+) or (less|more) DON!! cards on your field$/.exec(t))) return m[2] === 'less' ? donField <= n(m[1]) : donField >= n(m[1])
  if ((m = /^your opponent has (\d+) or (less|more) DON!! cards on their field$/.exec(t))) return opp ? (m[2] === 'less' ? opp.don <= n(m[1]) : opp.don >= n(m[1])) : null
  if (/^the number of DON!! cards on your field is equal to or less than the number on your opponent's field$/.test(t)) return opp ? donField <= opp.don : null
  if ((m = /^you have a total of (\d+) or more given DON!! cards$/.exec(t))) return [s.leader, ...s.chars].reduce((a, v) => a + (v?.don ?? 0), 0) >= n(m[1])
  if ((m = /^you have (\d+) or (less|more) Characters$/.exec(t))) return m[2] === 'less' ? s.chars.length <= n(m[1]) : s.chars.length >= n(m[1])
  if ((m = /^you have (\d+) or more rested Characters$/.exec(t))) return s.chars.filter((x) => x.rested).length >= n(m[1])
  if ((m = /^you have (\d+) or more Characters with a base cost of (\d+) or more$/.exec(t))) return count(s.chars, (x) => (x.cost ?? 0) >= n(m![2])) >= n(m[1])
  if ((m = /^you have (\d+) or more Characters with a cost of (\d+) or more$/.exec(t))) return s.chars.filter((v) => costNow(v, c) >= n(m![2])).length >= n(m[1])
  if ((m = /^you have a Character with a cost of (\d+) or more$/.exec(t))) return s.chars.some((v) => costNow(v, c) >= n(m![1]))
  if ((m = /^there is a Character with a cost of (\d+) or more$/.exec(t))) {
    const all = [...s.chars, ...(opp?.chars ?? [])]
    return all.some((v) => costNow(v, c) >= n(m![1]))
  }
  if ((m = /^there is a Character with a cost of 0$/.exec(t))) return [...s.chars, ...(opp?.chars ?? [])].some((v) => costNow(v, c) <= 0)
  if ((m = /^your opponent has a Character with (\d+) (?:base )?power or more$/.exec(t))) return opp ? opp.chars.some((v) => (byId.get(v.id)?.power ?? 0) >= n(m![1])) : null
  if ((m = /^you have (?:a |an )?((?:\[[^\]]+\]|\{[^}]+\} type)(?: or (?:\[[^\]]+\]|\{[^}]+\} type))*) Characters?(?: other than \[[^\]]+\])?$/.exec(t))) {
    const filt = m[1] + (/other than \[[^\]]+\]/.exec(t)?.[0] ?? '')
    return s.chars.some((v) => v.uid !== me.uid && !!byId.get(v.id) && matchesFilter(byId.get(v.id)!, false, filt))
  }
  if ((m = /^you have (\d+) or more rested (cards|DON!! cards|Characters)$/.exec(t))) {
    const rc = s.donRested + (m[2] === 'DON!! cards' ? 0 : [s.leader, s.stage, ...s.chars].filter((v) => v?.rested).length)
    return (m[2] === 'Characters' ? s.chars.filter((v) => v.rested).length : m[2] === 'DON!! cards' ? s.donRested : rc) >= n(m[1])
  }
  if ((m = /^you have a rested \[([^\]]+)\]$/.exec(t))) return [s.leader, ...s.chars].some((v) => v?.rested && byId.get(v.id)?.name === m![1])
  if (/^the number of your Life cards is equal to or less than the number of your opponent's Life cards$/.test(t)) return opp ? s.life.length <= opp.life : null
  if ((m = /^you have a Character with (\d+) (?:base )?power or more( other than this Character)?$/.exec(t))) return s.chars.some((v) => (!m![2] || v.uid !== me.uid) && (byId.get(v.id)?.power ?? 0) >= n(m![1]))
  if ((m = /^you only have \{([^}]+)\} type Characters$/.exec(t))) return s.chars.every((v) => byId.get(v.id)?.types.some((x) => x.includes(m![1])))
  if ((m = /^your opponent has (\d+) or more rested Characters$/.exec(t))) return opp ? opp.chars.filter((v) => v.rested).length >= n(m[1]) : null
  if ((m = /^you have (\d+) DON!! cards on your field$/.exec(t))) return donField === n(m[1])
  if ((m = /^you have (\d+) or (less|more) cards in your deck$/.exec(t))) return m[2] === 'less' ? s.deck.length <= n(m[1]) : s.deck.length >= n(m[1])
  if ((m = /^you have a \[([^\]]+)\] other than this Character$/.exec(t))) return s.chars.some((v) => v.uid !== me.uid && byId.get(v.id)?.name === m![1])
  if (/^your opponent has a Character with a cost of 0$/.test(t)) return opp ? opp.chars.some((v) => costNow(v, c) <= 0) : null
  if ((m = /^your opponent has a Character with a cost of (\d+) or more$/.exec(t))) return opp ? opp.chars.some((v) => costNow(v, c) >= n(m![1])) : null
  if ((m = /^you have (?:a |an )?((?:red|green|blue|purple|black|yellow) [^,]*?) Characters?((?: other than \[[^\]]+\])?)$/.exec(t))) {
    const filt = m[1] + m[2]
    return s.chars.some((v) => v.uid !== me.uid && !!byId.get(v.id) && matchesFilter(byId.get(v.id)!, false, filt))
  }
  if ((m = /^you have \[([^\]]+)\]$/.exec(t))) return s.chars.some((v) => byId.get(v.id)?.name === m![1])
  if ((m = /^the only Characters on your field are \{([^}]+)\} type Characters$/.exec(t))) return s.chars.every((v) => byId.get(v.id)?.types.some((x) => x.includes(m![1])))
  if ((m = /^you only have Characters with a cost of (\d+) or more$/.exec(t))) return s.chars.length > 0 && s.chars.every((v) => costNow(v, c) >= n(m![1]))
  if ((m = /^there is a Character with a cost of 0 or with a cost of (\d+) or more$/.exec(t))) return [...s.chars, ...(opp?.chars ?? [])].some((v) => costNow(v, c) <= 0 || costNow(v, c) >= n(m![1]))
  if ((m = /^your opponent has (\d+) or more Characters$/.exec(t))) return opp ? opp.chars.length >= n(m[1]) : null
  if ((m = /^you have (\d+) or more (rested )?\{([^}]+)\} type Characters$/.exec(t))) return s.chars.filter((v) => (!m![2] || v.rested) && byId.get(v.id)?.types.some((x) => x.includes(m![3]))).length >= n(m[1])
  if ((m = /^your Leader is \[([^\]]+)\] or \[([^\]]+)\]$/.exec(t))) return leader?.name === m[1] || leader?.name === m[2]
  if ((m = /^you have (?:a )?\[([^\]]+)\](?: on your field)?$/.exec(t))) return [s.leader, s.stage, ...s.chars].some((v) => v && byId.get(v.id)?.name === m![1])
  if (/^this Character is rested$/.test(t)) return !!me.rested
  if (/^this Character is active$/.test(t)) return !me.rested
  if (/^it is your opponent's turn$/.test(t)) return !c.myTurn
  if (/^it is your turn$/.test(t)) return c.myTurn
  void card
  return null
}

type Eff = { who: 'self' | 'leader' | 'team' | 'allChars' | 'opp'; power?: number; cost?: number; kw?: string[]; filter?: string }

/** Lê o efeito da frase. null = não entendi. */
function parseEff(t: string): Eff[] | null {
  let m: RegExpExecArray | null
  const kwOf = (x: string) => [...x.matchAll(/\[([^\]]+)\]/g)].map((k) => k[1])
  const out: Eff[] = []
  // "this Character gains [Rush] and +1000 power" / "+2 cost" / "[Blocker]"
  if ((m = /^this (Character|Leader|card) gains? ((?:\[[^\]]+\](?:,? (?:and |or )?)?)*)(?:and )?(?:\+(\d+) (power|cost))?(?: and \+(\d+) (power|cost))?/.exec(t))) {
    const e: Eff = { who: 'self', kw: kwOf(m[2] ?? '') }
    if (m[3]) e[m[4] as 'power' | 'cost'] = n(m[3])
    if (m[5]) e[m[6] as 'power' | 'cost'] = n(m[5])
    if (e.kw!.length || e.power || e.cost) out.push(e)
  } else if ((m = /^give this (?:Character|Leader) [−-](\d+) power/.exec(t))) out.push({ who: 'self', power: -n(m[1]) })
  else if ((m = /^((?:\[(?:Blocker|Rush|Double Attack|Banish|Unblockable|Rush: Character)\]\s*)+)\.?$/.exec(t))) out.push({ who: 'self', kw: kwOf(m[1]) })
  else if (/^this Character cannot be K\.O\.'d in battle\.?$/.test(t)) out.push({ who: 'self', kw: ['Não é KO em batalha'] })
  else if (/^your opponent cannot attack any card other than the Character \[[^\]]+\]/.test(t)) out.push({ who: 'self', kw: ['Provocar'] })
  else if (/^this Character can (?:also )?attack (?:your opponent's )?active Characters/.test(t)) out.push({ who: 'self', kw: ['Ataca ativos'] })
  else if (/^this Character can attack Characters on the turn in which it is played/.test(t)) out.push({ who: 'self', kw: ['Rush: Character'] })
  else if ((m = /^your Leader and all of your Characters gain \+(\d+) power/.exec(t))) out.push({ who: 'team', power: n(m[1]) })
  else if ((m = /^your Leader gains \+(\d+) power/.exec(t))) out.push({ who: 'leader', power: n(m[1]) })
  else if ((m = /^all of your ((?:\[[^\]]*\]|[^.[])*?)Characters? gain \+(\d+) (power|cost)/.exec(t))) out.push({ who: 'allChars', [m[3]]: n(m[2]), filter: m[1] })
  else if ((m = /^give all of your opponent's Characters [−-](\d+) (power|cost)/.exec(t))) out.push({ who: 'opp', [m[2]]: -n(m[1]) })
  return out.length ? out : null
}

/** Uma regra contínua já lida: condições + efeito. */
type Rule = { don: number; turn: 'mine' | 'opp' | null; conds: string[]; effs: Eff[] }

const cache = new Map<string, Rule[]>()
export function contRules(effect: string | null | undefined): Rule[] {
  if (!effect) return []
  const hit = cache.get(effect)
  if (hit) return hit
  const rules: Rule[] = []
  for (const s of contSentences(effect)) {
    let t = s
    let don = 0
    let turn: Rule['turn'] = null
    for (;;) {
      const m = /^\[(DON!! x(\d+)|Your Turn|Opponent's Turn|Once Per Turn)\]\s*/.exec(t)
      if (!m) break
      if (m[2]) don = n(m[2])
      else if (m[1] === 'Your Turn') turn = 'mine'
      else if (m[1] === "Opponent's Turn") turn = 'opp'
      t = t.slice(m[0].length)
    }
    let conds: string[] = []
    const ifm = /^If (.+?), (.+)$/.exec(t)
    if (ifm) {
      conds = ifm[1].split(/ and (?=you |your |there |the |this |it )/)
      t = ifm[2]
    } else if (/^if it is your opponent's turn, /i.test(t)) {
      turn = 'opp'
      t = t.replace(/^if it is your opponent's turn, /i, '')
    }
    t = t.charAt(0).toLowerCase() + t.slice(1)
    const effs = parseEff(t)
    // "[Blocker]" sozinho é a palavra-chave impressa (hasKeyword já vê); só guarda se tiver condição.
    const bare = /^(\[[^\]]+\]\s*)+\.?$/.test(t)
    if (effs && !(bare && !don && !turn && !conds.length)) rules.push({ don, turn, conds, effs })
  }
  cache.set(effect, rules)
  return rules
}

/** Calcula os efeitos contínuos de todas as cartas do meu campo. Chave: uid da carta. */
export function computeCont(c: ContCtx2): { mine: Map<string, ContOut>; oppPower: number; oppCost: number } {
  // Duas passadas: a 1ª acha os custos extras (ex.: Ripley +12), a 2ª confere condições "custo 12 ou mais" com eles.
  if (!c.costMap) {
    const first = computeCont({ ...c, costMap: new Map() })
    const costMap = new Map([...first.mine].map(([uid, o]) => [uid, o.cost]))
    return computeCont({ ...c, costMap })
  }
  const { s, byId, effects } = c
  const field = [s.leader, s.stage, ...s.chars].filter(Boolean) as VCard[]
  const mine = new Map<string, ContOut>()
  const get = (uid: string) => {
    let o = mine.get(uid)
    if (!o) mine.set(uid, (o = { power: 0, cost: 0, kw: [] }))
    return o
  }
  let oppPower = 0
  let oppCost = 0
  for (const src of field) {
    // Efeito negado (P-100, OP10-098): a carta não dá efeitos contínuos neste turno.
    if (src.tags?.some((t) => t.t === NEGATED)) continue
    const card = byId.get(src.id)
    for (const r of contRules(effects.get(src.id))) {
      if (r.don && (src.don ?? 0) < r.don) continue
      if (r.turn === 'mine' && !c.myTurn) continue
      if (r.turn === 'opp' && c.myTurn) continue
      if (!r.conds.every((x) => checkCond(x, src, card, c) === true)) continue
      for (const e of r.effs) {
        const apply = (uid: string) => {
          const o = get(uid)
          o.power += e.power ?? 0
          o.cost += e.cost ?? 0
          for (const k of e.kw ?? []) if (!o.kw.includes(k)) o.kw.push(k)
        }
        if (e.who === 'self') apply(src.uid)
        else if (e.who === 'leader' && s.leader) apply(s.leader.uid)
        else if (e.who === 'team') [s.leader, ...s.chars].forEach((v) => v && apply(v.uid))
        else if (e.who === 'allChars') {
          for (const v of s.chars) {
            const cd = byId.get(v.id)
            if (!e.filter?.trim() || (cd && matchesFilter(cd, false, e.filter))) apply(v.uid)
          }
        } else if (e.who === 'opp') {
          oppPower += e.power ?? 0
          oppCost += e.cost ?? 0
        }
      }
    }
  }
  return { mine, oppPower, oppCost }
}

/** Custo para jogar da mão, com reduções de cartas em campo ("the cost of playing {X} type Character cards … will be reduced by 1"). */
/** Etiqueta de desconto da próxima carta jogada da mão (OP02-025). */
export const discountText = (filter: string, minCost: number, n: number) => `Próxima ${filter} custo ${minCost}+ da mão: −${n}`
const DISCOUNT = /^Próxima (.+) custo (\d+)\+ da mão: −(\d+)$/
/** Desconto de etiqueta que vale para esta carta: a carta com a etiqueta e o valor. */
export function tagDiscount(cd: Card, s: VState): { uid: string; text: string; n: number } | null {
  for (const src of [s.leader, s.stage, ...s.chars]) {
    for (const t of src?.tags ?? []) {
      const m = t.t ? DISCOUNT.exec(t.t) : null
      if (m && src && cd.category === 'Character' && (cd.cost ?? 0) >= Number(m[2]) && matchesFilter(cd, false, m[1])) return { uid: src.uid, text: t.t!, n: Number(m[3]) }
    }
  }
  return null
}

export function playCost(cd: Card, s: VState, byId: Map<string, Card>, effects: Map<string, string | null>): number {
  let cost = cd.cost ?? 0
  for (const src of [s.leader, s.stage, ...s.chars]) {
    const t = src && effects.get(src.id)
    if (!t || !t.includes('the cost of playing')) continue
    const m = /(?:If (.+?), )?the cost of playing ((?:\{[^}]+\}(?: or )?)+) type Character cards with a cost of (\d+) or more from your hand will be reduced by (\d+)/.exec(t)
    if (!m || cd.category !== 'Character' || cost < Number(m[3])) continue
    const types = [...m[2].matchAll(/\{([^}]+)\}/g)].map((x) => x[1])
    if (!cd.types.some((t) => types.includes(t))) continue
    if (m[1] && checkCond(m[1], src, byId.get(src.id), { s, opp: null, myTurn: true, byId, effects }) !== true) continue
    cost = Math.max(0, cost - Number(m[4]))
  }
  const td = tagDiscount(cd, s)
  if (td) cost = Math.max(0, cost - td.n)
  return cost
}
