/**
 * Efeitos contínuos: frases que valem o tempo todo (sem [On Play], [When Attacking]…), com condições
 * como [DON!! x1], [Your Turn], "If your Leader has the {X} type", "If you have 2 or less Life cards".
 * Lê o texto, confere as condições no tabuleiro e devolve poder, custo e palavras-chave extras de cada carta.
 */
import type { Card } from '../decks/cards'
import { checkCond, fieldMatches } from './conditions'
import { matchFilter, parseFilter } from './cardFilter'
import { IMMUNE_KO, matchesFilter, NEGATED } from './effects'
import type { VCard, VState } from './virtual'

/** O que o tabuleiro do oponente mostra (quantidades e cartas em campo). */
export type OppView = { life: number; hand: number; don: number; chars: VCard[]; leader?: VCard | null; stage?: VCard | null; donRested?: number }

export type ContCtx2 = {
  s: VState
  opp: OppView | null
  myTurn: boolean
  byId: Map<string, Card>
  effects: Map<string, string | null>
  /** Custo extra contínuo já calculado das minhas cartas (uid → +custo), da 1ª passada. */
  costMap?: Map<string, number>
  /** Número do turno (para "was played on this turn"). */
  turn?: number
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
export type ContOut = { power: number; cost: number; kw: string[]; base?: number }

const TIMING = /^\[(On Play|When Attacking|On K\.O\.|Activate: ?Main|Main|Counter|Trigger|End of Your Turn|On Your Opponent's Attack|On Block)\]/

/** Frases contínuas do texto (fora dos blocos de momento). */
/** Frase que espera um acontecimento ("When …", "This effect can be activated when …"): lida por reactions.ts. */
export const RX = /^(?:You may [^.:]*: )?(?:When |This effect can be activated when |If a Character is rested by your effect, |If this Character battles |At the end of a battle in which )|^[A-Z][^.]*? when your opponent activates /
const untag = (s: string) => s.replace(/^(\[(?:DON!! x\d+|Your Turn|Opponent's Turn|Once Per Turn)\]\s*)+/, '')

export function contSentences(effect: string | null | undefined): string[] {
  if (!effect) return []
  const text = effect.replace(/\([^)]*\)/g, '')
  const sents = text.split(/(?<=\.)\s+(?=\[|[A-Z{])|(?<=\.)(?=\[)/)
  const out: string[] = []
  let timed = false
  for (const raw of sents) {
    let s = raw.trim()
    if (!s) continue
    // "[Blocker] [Opponent's Turn] This Character gains +2000 power.": a palavra-chave impressa é uma parte, o resto é outra.
    const kw = /^((?:\[(?:Blocker|Rush|Rush: Character|Double Attack|Banish|Unblockable)\]\s*)+)(?=\S)/.exec(s)
    if (kw) {
      out.push(kw[1].trim())
      timed = false
      s = s.slice(kw[0].length)
    }
    // Tira os prefixos de condição para ver se começa um bloco de momento.
    const rest = s.replace(/^(\[(?:DON!! x\d+|Your Turn|Opponent's Turn|Once Per Turn)\]\s*)+/, '')
    if (TIMING.test(rest)) timed = true
    else if (rest !== s || !timed) {
      timed = false
      // A continuação de uma reação ("… If you do, …", "Then, …") faz parte dela.
      const prev = out.at(-1)
      if (rest === s && prev && RX.test(untag(prev)) && !RX.test(s) && !/would be .* instead/.test(s)) out[out.length - 1] = `${prev} ${s}`
      else out.push(s)
    }
  }
  return out
}

const n = (x: string) => Number(x)

export { checkCond }

/**
 * Palavras que o app mostra na carta e confere ao escolher alvo, atacar, bloquear e nocautear.
 * Vão no próprio tabuleiro (VCard.ck), então o oponente também respeita, mesmo sem ter o texto da carta.
 */
export const KW = {
  noRemoveOpp: 'Não sai por efeito do oponente',
  noKoFx: IMMUNE_KO,
  noKoFxOpp: 'Não sai por K.O. de efeito do oponente',
  noKoBattle: 'Não é KO em batalha',
  noRestFx: 'Não descansa por efeito do oponente',
  noAttack: 'Não ataca',
  noLeaderAtk: 'Não ataca o Líder no turno em que entra',
  negated: NEGATED,
} as const

/** Quem recebe: esta carta, o Líder, o time, ou as cartas do meu campo (all: dos dois) que combinam com o filtro. */
type Eff = { who: 'self' | 'leader' | 'team' | 'match' | 'opp'; noAtk?: string; noRefresh?: number; power?: number; cost?: number; base?: number; asLeader?: boolean; kw?: string[]; filter?: string }

const PROTECT: [RegExp, string][] = [
  [/^cannot be removed from the field by your opponent's effects/, KW.noRemoveOpp],
  [/^cannot be K\.O\.'d or rested by your opponent's effects/, `${KW.noKoFxOpp}|${KW.noRestFx}`],
  [/^cannot be K\.O\.'d by your opponent's effects/, KW.noKoFxOpp],
  [/^cannot be K\.O\.'d by effects(?! of)/, KW.noKoFx],
  [/^cannot be rested by your opponent's (?:Leader and Character )?effects/, KW.noRestFx],
]

/** Lê o efeito da frase. null = não entendi. */
function parseEff(t: string): Eff[] | null {
  let m: RegExpExecArray | null
  const kwOf = (x: string) => [...x.matchAll(/\[([^\]]+)\]/g)].map((k) => k[1])
  /** "gains [Rush] and +1000 power", "+2 cost". */
  const gains = (x: string): Partial<Eff> | null => {
    const g = /^gains? ((?:\[[^\]]+\](?:,? (?:and |or )?)?)*)(?:and )?(?:\+(\d+) (power|cost))?(?: and \+(\d+) (power|cost))?/.exec(x)
    if (!g) return null
    const e: Partial<Eff> = { kw: kwOf(g[1] ?? '') }
    if (g[2]) e[g[3] as 'power' | 'cost'] = n(g[2])
    if (g[4]) e[g[5] as 'power' | 'cost'] = n(g[4])
    return e.kw!.length || e.power || e.cost ? e : null
  }
  /** Tudo o que pode vir depois do sujeito, ligado por "and": proteções e ganhos. */
  const predicate = (x: string): Partial<Eff> | null => {
    let e: Partial<Eff> = {}
    let any = false
    for (const part of x.split(/ and (?=gains?|cannot)/)) {
      const g = gains(part)
      if (g) {
        e = { ...e, ...g, kw: [...(e.kw ?? []), ...(g.kw ?? [])] }
        any = true
        continue
      }
      const pr = PROTECT.find(([re]) => re.test(part))
      if (pr) {
        e.kw = [...(e.kw ?? []), ...pr[1].split('|')]
        any = true
        continue
      }
      // "cannot be K.O.'d in battle (by <Slash> attribute cards / by Leaders / by Characters without the <Special> attribute)".
      const b = /^cannot be K\.O\.'d in battle(?: by (.+?))?\.?$/.exec(part)
      if (b) {
        e.kw = [...(e.kw ?? []), b[1] ? `${KW.noKoBattle}: ${b[1]}` : KW.noKoBattle]
        any = true
        continue
      }
      const f = /^cannot be K\.O\.'d by effects of (your opponent's )?(Characters .+?)\.?$/.exec(part)
      if (f) {
        e.kw = [...(e.kw ?? []), `${KW.noKoFx}: ${f[2]}`]
        any = true
        continue
      }
      if (/^cannot attack\.?$/.test(part)) {
        e.kw = [...(e.kw ?? []), KW.noAttack]
        any = true
        continue
      }
      if (/^cannot attack a Leader on the turn in which it is played/.test(part)) {
        e.kw = [...(e.kw ?? []), KW.noLeaderAtk]
        any = true
        continue
      }
      return null
    }
    return any ? e : null
  }
  if ((m = /^((?:\[(?:Blocker|Rush|Double Attack|Banish|Unblockable|Rush: Character)\]\s*)+)\.?$/.exec(t))) return [{ who: 'self', kw: kwOf(m[1]) }]
  if ((m = /^give this (?:Character|Leader) [−-](\d+) power/.exec(t))) return [{ who: 'self', power: -n(m[1]) }]
  if (/^your opponent cannot attack any card other than the Character \[[^\]]+\]/.test(t)) return [{ who: 'self', kw: ['Provocar'] }]
  if (/^this Character can (?:also )?attack (?:your opponent's )?active Characters/.test(t)) return [{ who: 'self', kw: ['Ataca ativos'] }]
  if (/^this Character can attack Characters on the turn in which it is played/.test(t)) return [{ who: 'self', kw: ['Rush: Character'] }]
  if ((m = /^your ((?:\{[^}]+\} (?:or \{[^}]+\} )?type )Characters) can attack Characters on the turn in which they are played/.exec(t))) return [{ who: 'match', kw: ['Rush: Character'], filter: m[1] }]
  if ((m = /^give all of your opponent's Characters [−-](\d+) (power|cost)/.exec(t))) return [{ who: 'opp', [m[2]]: -n(m[1]) }]
  if ((m = /^your Leader and all of your Characters (gain .+)$/.exec(t))) {
    const g = gains(m[1])
    return g ? [{ who: 'team', ...g }] : null
  }
  if ((m = /^your Leader and all of your Characters that do not have a type including "([^"]+)" have their effects negated/.exec(t))) return [{ who: 'match', kw: [KW.negated], filter: `Leader or Character without "${m[1]}"` }]
  // Poder base.
  if (/^this Character's base power becomes the same as your Leader's base power/.test(t)) return [{ who: 'self', asLeader: true }]
  if ((m = /^all of your (\[[^\]]+\]) cards' base power and this Character's base power become (\d+)/.exec(t))) return [{ who: 'self', base: n(m[2]) }, { who: 'match', base: n(m[2]), filter: `${m[1]} other than this Character` }]
  if ((m = /^all of your (\[[^\]]+\]) cards and this Character (gain .+)$/.exec(t))) {
    const g = gains(m[2])
    return g ? [{ who: 'self', ...g }, { who: 'match', ...g, filter: `${m[1]} other than this Character` }] : null
  }
  if ((m = /^set the base power of all of your (.+?) to (\d+)/.exec(t))) return [{ who: 'match', base: n(m[2]), filter: m[1] }]
  if ((m = /^the base power of (?:all of )?your (.+?) becomes (\d+)/.exec(t))) return [{ who: 'match', base: n(m[2]), filter: m[1] }]
  if ((m = /^your ((?:\{[^}]+\} type )?Leader)'s base power becomes (\d+)/.exec(t))) return [{ who: 'match', base: n(m[2]), filter: m[1] }]
  if ((m = /^this Character's base power becomes (\d+)(?: and it gains \+(\d+) cost)?/.exec(t))) return [{ who: 'self', base: n(m[1]), ...(m[2] ? { cost: n(m[2]) } : {}) }]
  // Esta carta.
  if ((m = /^this (?:Characters?|Leader|card) (.+)$/.exec(t))) {
    const e = predicate(m[1])
    return e ? [{ who: 'self', ...e }] : null
  }
  if ((m = /^your Leader (gains? .+)$/.exec(t))) {
    const g = gains(m[1])
    return g ? [{ who: 'leader', ...g }] : null
  }
  // "all Characters … cannot attack" e "… do not become active in your and your opponent's Refresh Phases": valem nos dois lados (vão na aura).
  if ((m = /^all (Characters with a cost of [^.]+?) cannot attack\.?$/.exec(t)) && !parseFilter(m[1]).unknown) return [{ who: 'opp', noAtk: m[1] }]
  if ((m = /^all Characters with a cost of (\d+) or less do not become active in your and your opponent's Refresh Phases\.?$/.exec(t))) return [{ who: 'opp', noRefresh: n(m[1]) }]
  // Grupos: "all of your {X} type Characters …", "your [Blugori] …", "{Kurozumi Clan} type Characters other than your […] …".
  if ((m = /^(?:all of your |your |(?=\{))((?:\[[^\]]*\]|\{[^}]*\}|"[^"]*"|(?! gains? | cannot )[^.])+?) (gains? .+|cannot .+)$/.exec(t))) {
    const e = predicate(m[2])
    if (!e) return null
    // "your [Edward.Newgate] and all your Characters with a type including …": dois grupos.
    const fs = m[1].split(/ and all (?:of )?your /).map((f) =>
      f
        .replace(/^Characters with both the (\{[^}]+\}) and (\{[^}]+\}) types$/, 'Characters $1 type $2 type')
        .replace(/ type Leaders? and Characters?/, ' type Leader or Character')
        .replace(/ other than your (?=\[)/, ' other than ')
        .replace(/^(\[[^\]]+\])$/, '$1 card'),
    )
    if (fs.some((f) => parseFilter(f).unknown)) return null
    return fs.map((f) => ({ who: 'match' as const, ...e, filter: f }))
  }
  return null
}

/** Uma regra contínua já lida: condições + efeito. */
type Rule = { don: number; turn: 'mine' | 'opp' | null; conds: string[]; unless?: string; effs: Eff[] }

const cache = new Map<string, Rule[]>()
export function contRules(effect: string | null | undefined): Rule[] {
  if (!effect) return []
  const hit = cache.get(effect)
  if (hit) return hit
  const rules: Rule[] = []
  // "This Character gains +12 cost, and if it is your opponent's turn, this Character gains +3000 power" (Loki): duas regras.
  const sents = contSentences(effect).flatMap((x) => {
    const m = /^(.+?), and (if it is your (?:opponent's )?turn, .+)$/i.exec(x)
    return m ? [`${m[1]}.`, m[2].charAt(0).toUpperCase() + m[2].slice(1)] : [x]
  })
  for (const s of sents) {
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
    if (RX.test(t)) continue
    let conds: string[] = []
    // "Apply each of the following effects …: • If … • If …": uma regra por item.
    if (/^Apply each of the following effects/.test(t)) {
      for (const it of t.split('•').slice(1)) {
        const x = /^\s*If (.+?), (.+?)\.?\s*$/.exec(it)
        if (!x) continue
        const cond = x[1].replace(/^there are (\d+) or more cards$/, 'you have $1 or more cards in your trash').replace(/^you have (\d+) or more cards$/, 'you have $1 or more cards in your trash').replace(/^it has /, 'this Character has ')
        const opp = /^during your opponent's turn, /.test(x[2])
        const effs = parseEff(x[2].replace(/^during your opponent's turn, /, '').replace(/^your Leader's base/, "your Leader's base"))
        if (effs) rules.push({ don, turn: opp ? 'opp' : turn, conds: [cond], effs })
      }
      continue
    }
    const ifm = /^If ((?:\[[^\]]*\]|[^[])+?), (?!you have|your opponent has)(.+)$/.exec(t)
    // "This Character cannot attack unless X": vale enquanto X for falso.
    const un = /^(This (?:Character|Leader) cannot attack) unless (.+?)\.?$/.exec(t)
    if (un) {
      rules.push({ don, turn, conds: [], unless: un[2], effs: parseEff(un[1].charAt(0).toLowerCase() + un[1].slice(1))! })
      continue
    }
    if (ifm) {
      conds = [ifm[1].replace(/, (?=you have|your opponent has)/g, ' and ')]
      t = ifm[2]
    } else if (/^if it is your turn, /i.test(t)) {
      turn = 'mine'
      t = t.replace(/^if it is your turn, /i, '')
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
export function computeCont(c: ContCtx2): { mine: Map<string, ContOut>; oppPower: number; oppCost: number; noAtk: string[]; noRefresh?: number } {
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
  const noAtk: string[] = []
  let noRefresh: number | undefined
  for (const src of field) {
    // Efeito negado (P-100, OP10-098): a carta não dá efeitos contínuos neste turno.
    if (src.tags?.some((t) => t.t === NEGATED)) continue
    const card = byId.get(src.id)
    for (const r of contRules(effects.get(src.id))) {
      if (r.don && (src.don ?? 0) < r.don) continue
      if (r.turn === 'mine' && !c.myTurn) continue
      if (r.turn === 'opp' && c.myTurn) continue
      if (!r.conds.every((x) => checkCond(x, src, card, c) === true)) continue
      if (r.unless && checkCond(r.unless, src, card, c) !== false) continue
      for (const e of r.effs) {
        const apply = (v: VCard) => {
          const o = get(v.uid)
          const printed = byId.get(v.id)?.power ?? 0
          o.power += e.power ?? 0
          // Poder base trocado: vale a diferença para o impresso (dois efeitos não somam: fica o maior).
          const base = e.asLeader ? (s.leader ? byId.get(s.leader.id)?.power : undefined) : e.base
          if (base != null) o.base = Math.max(o.base ?? -Infinity, base - printed)
          o.cost += e.cost ?? 0
          for (const k of e.kw ?? []) if (!o.kw.includes(k)) o.kw.push(k)
        }
        if (e.who === 'self') apply(src)
        else if (e.who === 'leader' && s.leader) apply(s.leader)
        else if (e.who === 'team') [s.leader, ...s.chars].forEach((v) => v && apply(v))
        else if (e.who === 'match') {
          const wantsLeader = /\bLeader\b|^\[/.test(e.filter!)
          for (const v of wantsLeader ? [s.leader, ...s.chars] : s.chars) if (v && fieldMatches(v, e.filter!, c, true, src.uid) === true) apply(v)
        } else if (e.who === 'opp') {
          oppPower += e.power ?? 0
          oppCost += e.cost ?? 0
          if (e.noAtk) noAtk.push(e.noAtk)
          if (e.noRefresh != null) noRefresh = Math.max(noRefresh ?? 0, e.noRefresh)
        }
      }
    }
  }
  for (const o of mine.values()) if (o.base != null) o.power += o.base
  return { mine, oppPower, oppCost, noAtk, noRefresh }
}

/** O que o tabuleiro público do oponente mostra, no formato das condições. */
export function boardView(b: { lifeCount: number; handCount: number; donActive: number; donRested: number; chars: VCard[]; leader: VCard | null; stage?: VCard | null } | null): OppView | null {
  if (!b) return null
  return { life: b.lifeCount, hand: b.handCount, don: b.donActive + b.donRested + [b.leader, b.stage, ...b.chars].reduce((t, c) => t + (c?.don ?? 0), 0), chars: b.chars, leader: b.leader, stage: b.stage ?? null, donRested: b.donRested }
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

export function playCost(cd: Card, s: VState, byId: Map<string, Card>, effects: Map<string, string | null>, opp: OppView | null = null, myTurn = true): number {
  let cost = cd.cost ?? 0
  const c: ContCtx2 = { s, opp, myTurn, byId, effects }
  const less = (n: number) => (cost = Math.max(0, cost - n))
  // Na própria carta: "If …, give this card in your hand −3 cost."
  const own = /If (.+?), give this card in your hand [−-](\d+) cost/.exec((effects.get(cd.id) ?? cd.effect ?? '').replace(/\([^)]*\)/g, ''))
  if (own && checkCond(own[1].replace(/^.*\. If /, '').replace(/, (?=you have|your opponent has)/g, ' and '), { uid: '', id: cd.id }, cd, c) === true) less(Number(own[2]))
  // "During the turn in which a card in your hand is trashed by an effect, give this card in your hand −3 cost." (ST33-004)
  const dis = /During the turn in which a card in your hand is trashed by an effect, give this card in your hand [−-](\d+) cost/.exec(effects.get(cd.id) ?? cd.effect ?? '')
  if (dis && myTurn && s.discardTurn != null && s.discardTurn === s.lastTurnDone) less(Number(dis[1]))
  for (const src of [s.leader, s.stage, ...s.chars]) {
    if (!src || src.tags?.some((t) => t.t === NEGATED)) continue
    const text = effects.get(src.id) ?? ''
    if (!text.includes(' cost')) continue
    const card = byId.get(src.id)
    // "Give blue Events in your hand −1 cost."
    const g = /(\[DON!! x(\d+)\] )?Give ([^.]+?) in your hand [−-](\d+) cost/.exec(text)
    if (g && (src.don ?? 0) >= Number(g[2] ?? 0) && matchFilter(parseFilter(g[3]), cd)) less(Number(g[4]))
    const m = /(?:If ([^.]+?), )?[Tt]he cost of playing ((?:\{[^}]+\}(?: or )?)+ type Character cards) with a cost of (\d+) or more from your hand will be reduced by (\d+)/.exec(text)
    if (!m || (cd.cost ?? 0) < Number(m[3]) || !matchFilter(parseFilter(m[2]), cd)) continue
    if (m[1] && checkCond(m[1], src, card, c) !== true) continue
    less(Number(m[4]))
  }
  const td = tagDiscount(cd, s)
  if (td) less(td.n)
  return cost
}
