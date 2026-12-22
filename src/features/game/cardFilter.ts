/**
 * Descrição de carta nos textos oficiais → filtro conferível.
 * Ex.: "{Navy} type Character with 7000 base power or less other than [Koby]".
 *
 * Regra da casa: nada é ignorado em silêncio. O que o leitor não entende vai para `unknown`, e o teste
 * tests/unit/filters.test.ts falha se aparecer uma palavra desconhecida em qualquer carta do jogo.
 */
import type { Card } from '../decks/cards'

type Atom = { k: 'type' | 'inc' | 'name' | 'attr' | 'color' | 'cat' | 'kw' | 'timing'; v: string }
type NumKey = 'cost' | 'baseCost' | 'power' | 'basePower'
type Num = { k: NumKey; min?: number; max?: number; /** Limite que muda durante a partida: DON!! no campo ou vidas de alguém. */ dyn?: Dyn }
type Dyn = 'donMine' | 'donOpp' | 'lifeMine' | 'lifeOpp' | 'lifeBoth'
type Alt = {
  /** Cada grupo é um OU; todos os grupos precisam valer. */
  groups: Atom[][]
  nums: Num[]
  not: Atom[]
  notSelf: boolean
  rested?: boolean
  vanilla?: boolean
  noCounter?: boolean
  minDon?: number
}
export type CardFilter = { alts: Alt[]; unknown: string }

/** O que se sabe da carta na hora: sem os campos do jogo, valem os números impressos (mão, lixo, deck). */
export type FilterCtx = {
  hasTrigger?: boolean
  effect?: string | null
  /** Valores atuais de uma carta em campo. */
  cost?: number
  power?: number
  rested?: boolean
  don?: number
  /** É a própria carta do efeito? ("other than this Character") */
  isSelf?: boolean
  hasKw?: (kw: string) => boolean
  donMine?: number
  donOpp?: number
  lifeMine?: number
  lifeOpp?: number
}

const KEYWORDS = new Set(['Blocker', 'Trigger', 'Rush', 'Double Attack', 'Banish', 'Unblockable', 'Counter'])
const COLORS = /^(red|green|blue|purple|black|yellow)\b/i

const newAlt = (): Alt => ({ groups: [], nums: [], not: [], notSelf: false })
const cache = new Map<string, CardFilter>()

export function parseFilter(text: string): CardFilter {
  const hit = cache.get(text)
  if (hit) return hit
  let t = text
    .replace(/＜/g, '<')
    .replace(/＞/g, '>')
    // "{X} type Character card or Character card with a type including "Y" with …": o resto vale para os dois.
    .replace(/(\{[^}]+\}) type (Character )?cards? or (?:Character )?cards? with a type including ("[^"]+")/g, (_m, a: string, c: string | undefined, b: string) => `${c ?? ''}card ${a} or type including ${b}`)
    .trim()
  const alts: Alt[] = [newAlt()]
  /** Alternativas ligadas por "or" simples dividem o que vier depois ("… or [Megalo] with a cost of 3"). */
  let shared: Alt[] = [alts[0]]
  let last: Atom | null = null
  let conn: 'or' | 'and' | null = null
  let negate = false
  let unknown = ''
  const each = (f: (a: Alt) => void) => shared.forEach(f)
  const add = (a: Atom) => {
    const cur = shared[shared.length - 1]
    if (negate) {
      each((x) => x.not.push(a))
      return
    }
    if (conn === 'or' && last?.k === 'cat' && a.k !== 'cat' && a.k !== 'kw') {
      const n = newAlt()
      n.groups.push([a])
      alts.push(n)
      shared = [...shared, n]
    } else if ((conn === 'or' || (conn === null && last && a.k === last.k && pendingComma)) && last && a.k !== 'color' && cur.groups.length) cur.groups[cur.groups.length - 1].push(a)
    // "[A] and [B]": as duas cartas servem (uma carta só não teria os dois nomes).
    else if (conn === 'and' && ((a.k === 'name' && last?.k === 'name') || (a.k === 'cat' && last?.k === 'cat'))) cur.groups[cur.groups.length - 1].push(a)
    // Cor depois de "or" ("[Luffy] or red Event"): começa outra alternativa.
    else if (conn === 'or' && a.k === 'color' && cur.groups.length) {
      const n = newAlt()
      n.groups.push([a])
      alts.push(n)
      shared = [n]
    } else cur.groups.push([a])
    last = a
    conn = null
    pendingComma = false
  }
  let pendingComma = false
  const num = (n: Num) => {
    each((x) => x.nums.push(n))
    conn = null
    pendingComma = false
  }
  const range = (k: NumKey, a: string, b: string | undefined, w: string | undefined): Num =>
    b ? { k, min: Number(a), max: Number(b) } : w === 'less' ? { k, max: Number(a) } : w === 'more' ? { k, min: Number(a) } : { k, min: Number(a), max: Number(a) }

  let m: RegExpExecArray | null
  const eat = (re: RegExp) => {
    m = re.exec(t)
    if (m) t = t.slice(m[0].length)
    return m
  }
  while ((t = t.replace(/^[\s.]+/, ''))) {
    if (eat(/^(?:,? ?or|,? ?and)? ?up to \d+ (?:of your )?/i)) {
      if (alts[alts.length - 1].groups.length || alts[alts.length - 1].nums.length) {
        const n = newAlt()
        alts.push(n)
        shared = [n]
      }
      last = null
      conn = null
      negate = false
    } else if (eat(/^other than /)) negate = true
    else if (eat(/^this\b(?: (?:Character|card|Stage|Leader)\b)?/)) {
      if (negate) each((x) => (x.notSelf = true))
      else unknown += ' this'
    } else if (eat(/^cost equal to or less than the number of DON!! cards on your (opponent's )?field/)) num({ k: 'cost', dyn: m![1] ? 'donOpp' : 'donMine' })
    else if (eat(/^cost equal to or less than (?:the number of (your opponent's|your) Life cards|(your number) of Life cards|the total of your and your opponent's Life cards)/)) num({ k: 'cost', dyn: m![1] === "your opponent's" ? 'lifeOpp' : m![1] || m![2] ? 'lifeMine' : 'lifeBoth' })
    else if (eat(/^(?:an? )?(base )?cost of (\d+)(?: (?:to|or) (\d+))?(?: or (less|more))?/)) {
      negate = false
      num(range(m![1] ? 'baseCost' : 'cost', m![2], m![3], m![4]))
    } else if (eat(/^(?:a )?total (?:cost|power) of \d+ or less/)) continue // somado na escolha das cartas
    else if (eat(/^(\d+) cost\b/)) num(range('cost', m![1], undefined, undefined))
    else if (eat(/^(?:an? )?(base )?power of (\d+)(?: to (\d+))?(?: or (less|more))?/)) {
      negate = false
      num(range(m![1] ? 'basePower' : 'power', m![2], m![3], m![4]))
    } else if (eat(/^(\d+)(?: to (\d+))? (base )?power(?: or (less|more))?/)) {
      negate = false
      num(range(m![3] ? 'basePower' : 'power', m![1], m![2], m![4]))
    } else if (eat(/^(\d+) or (more|less) power/)) num(range('power', m![1], undefined, m![2]))
    else if (eat(/^(?:(\d+) or more|an?|any) DON!! cards? given/)) each((x) => (x.minDon = Number(m![1] ?? 1)))
    else if (eat(/^\{([^}]+)\}(?: type)?/)) add({ k: 'type', v: m![1] })
    else if (eat(/^(?:a )?type including "([^"]+)"/)) add({ k: 'inc', v: m![1] })
    else if (eat(/^"([^"]+)"/)) add({ k: 'inc', v: m![1] })
    else if (eat(/^without (?:a |the )?(?:\[([^\]]+)\]|<([A-Za-z]+)> attribute|(Counter))/)) {
      if (m![3]) each((x) => (x.noCounter = true))
      else {
        const a: Atom = m![1] ? { k: 'kw', v: m![1] } : { k: 'attr', v: m![2] }
        each((x) => x.not.push(a))
      }
    } else if (eat(/^without an? \[([^\]]+)\] effect/)) {
      const a: Atom = { k: 'timing', v: m![1] }
      each((x) => x.not.push(a))
    } else if (eat(/^\[([^\]]*)\]/)) {
      if (KEYWORDS.has(m![1])) add({ k: 'kw', v: m![1] })
      else add({ k: 'name', v: m![1] })
    } else if (eat(/^<([A-Za-z]+)>(?: attribute)?/)) {
      negate = false
      add({ k: 'attr', v: m![1] })
    } else if (eat(COLORS)) {
      negate = false
      add({ k: 'color', v: m![1].toLowerCase() })
    } else if (eat(/^(Character|Charactes|Event|Stage|Leader)s?\b/i)) {
      negate = false
      add({ k: 'cat', v: m![1].replace(/^Charactes$/, 'Character').replace(/^./, (x) => x.toUpperCase()) })
    } else if (eat(/^no base effect/)) each((x) => (x.vanilla = true))
    else if (eat(/^rested\b/i)) each((x) => (x.rested = true))
    else if (eat(/^active\b/i)) each((x) => (x.rested = false))
    // Conferido por quem escolhe as cartas (nomes diferentes entre si, mesmo nome da descartada).
    else if (eat(/^(?:different card names|the same card name as the trashed card)/)) continue
    else if (eat(/^,/)) pendingComma = true
    else if (eat(/^or\b/)) conn = 'or'
    else if (eat(/^and\b/)) conn = 'and'
    else if (eat(/^(?:with|that|is|has|have|either|cards?|type|types|attribute|of|your|opponent's|owner's|the|an?|1|each|both)\b/i)) {
      if (/^with|^that/i.test(m![0])) negate = false
    } else {
      eat(/^\S+/)
      unknown += ` ${m![0]}`
    }
  }
  const out: CardFilter = { alts: alts.filter((a, i) => i === 0 || a.groups.length || a.nums.length), unknown: unknown.trim() }
  cache.set(text, out)
  return out
}

/** Tipo exato: "Former Navy" e "Neo Navy" não são {Navy}; "Fish-Man Island" não é {Fish-Man}. */
export const hasType = (c: Pick<Card, 'types'>, t: string) => c.types.includes(t)
/** "type including "X"": basta conter o texto ("Former Whitebeard Pirates" inclui "Whitebeard Pirates"). */
export const typeIncludes = (c: Pick<Card, 'types'>, t: string) => c.types.some((x) => x.includes(t))

/** Cartas com "also treat this card's name as [X]". O teste confere que a lista está completa. */
export const NAME_ALIASES: Record<string, string[]> = {
  'EB02-016': ['Tony Tony.Chopper'],
  'EB02-024': ['Usopp'],
  'EB04-038': ['Trafalgar Law', 'Donquixote Rosinante'],
  'OP01-121': ['Kouzuki Oden'],
  'OP02-042': ['Kouzuki Oden'],
  'OP03-122': ['Usopp'],
  'OP04-099': ['Charlotte Linlin'],
  'OP18-045': ['Sanji'],
  'P-027': ['Franky'],
  'P-162': ['Sanji'],
}
export const hasName = (c: Pick<Card, 'name' | 'id'>, n: string) => c.name === n || !!NAME_ALIASES[c.id.split('_')[0]]?.includes(n)

export function matchFilter(f: CardFilter, c: Card, x: FilterCtx = {}): boolean {
  const effect = x.effect !== undefined ? x.effect : c.effect
  const atom = (a: Atom): boolean => {
    switch (a.k) {
      case 'type':
        return hasType(c, a.v)
      case 'inc':
        return typeIncludes(c, a.v)
      case 'name':
        return hasName(c, a.v)
      case 'attr':
        return !!c.attributes?.includes(a.v)
      case 'color':
        return c.colors.some((k) => k.toLowerCase() === a.v)
      case 'cat':
        return c.category === a.v
      case 'kw':
        if (a.v === 'Trigger') return x.hasTrigger ?? !!c.trigger
        return x.hasKw ? x.hasKw(a.v) : !!c.keywords?.includes(a.v)
      case 'timing':
        return (effect ?? '').includes(`[${a.v}]`)
    }
  }
  const num = (n: Num): boolean => {
    const base = n.k === 'cost' || n.k === 'baseCost' ? (c.cost ?? 0) : (c.power ?? 0)
    const v = n.k === 'cost' ? (x.cost ?? base) : n.k === 'power' ? (x.power ?? base) : base
    if (n.dyn) {
      const d = { donMine: x.donMine, donOpp: x.donOpp, lifeMine: x.lifeMine, lifeOpp: x.lifeOpp, lifeBoth: x.lifeMine != null && x.lifeOpp != null ? x.lifeMine + x.lifeOpp : undefined }[n.dyn]
      return d == null || v <= d
    }
    return (n.min == null || v >= n.min) && (n.max == null || v <= n.max)
  }
  return f.alts.some(
    (a) =>
      a.groups.every((g) => g.some(atom)) &&
      a.nums.every(num) &&
      !a.not.some(atom) &&
      !(a.notSelf && x.isSelf) &&
      (a.rested == null || x.rested == null || x.rested === a.rested) &&
      (!a.minDon || x.don == null || x.don >= a.minDon) &&
      (!a.vanilla || !(effect ?? '').replace(/^[-\s]+$/, '').trim()) &&
      (!a.noCounter || !c.counter),
  )
}
