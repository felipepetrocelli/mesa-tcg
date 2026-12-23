/**
 * Condições dos textos ("If your Leader has the {X} type and you have 2 or less Life cards, …").
 * true/false quando dá para conferir no tabuleiro; null quando depende de algo que o app não vê
 * ("If you do", "If the revealed card…", oponente na câmera): aí quem decide é o jogador.
 */
import type { Card } from '../decks/cards'
import { hasName, hasType, matchFilter, parseFilter, typeIncludes, type FilterCtx } from './cardFilter'
import { costNow, type ContCtx2 } from './contFx'
import { hasKw, powerOf } from './rules'
import type { VCard } from './virtual'

type Tri = boolean | null
const and3 = (l: Tri[]): Tri => (l.some((x) => x === false) ? false : l.some((x) => x === null) ? null : true)
const or3 = (l: Tri[]): Tri => (l.some((x) => x === true) ? true : l.some((x) => x === null) ? null : false)

/** Dados atuais de uma carta em campo, para conferir filtros ("Character with a cost of 0", "with 7000 power or more"). */
export function fieldCtx(v: VCard, c: ContCtx2, mine: boolean, selfUid?: string): FilterCtx {
  const card = c.byId.get(v.id)
  const eff = c.effects.get(v.id)
  return {
    cost: costNow(v, c),
    power: powerOf(v, card, mine === c.myTurn),
    rested: !!v.rested,
    don: v.don ?? 0,
    isSelf: v.uid === selfUid,
    effect: eff,
    hasTrigger: c.effects.has(`trigger:${v.id}`) || !!card?.trigger,
    hasKw: (k) => hasKw(v, eff, k),
    donMine: c.s.donActive + c.s.donRested + [c.s.leader, c.s.stage, ...c.s.chars].reduce((t, x) => t + (x?.don ?? 0), 0),
    donOpp: c.opp?.don,
    lifeMine: c.s.life.length,
    lifeOpp: c.opp?.life,
  }
}
/** A carta em campo combina com a descrição? Descrição com parte desconhecida: null. */
export function fieldMatches(v: VCard, filter: string, c: ContCtx2, mine: boolean, selfUid?: string): Tri {
  const f = parseFilter(filter)
  if (f.unknown) return null
  const card = c.byId.get(v.id)
  return !!card && matchFilter(f, card, fieldCtx(v, c, mine, selfUid))
}

/** Esta carta em campo pode receber o DON!! do efeito? `to` = "1 of your Characters", "your [Shanks] Leader", "this Character"… */
export function canGiveDon(to: string | undefined, v: VCard, isLeader: boolean, c: ContCtx2, selfUid: string): boolean {
  if (!to) return true
  return to.split(/ or (?=1 |this )/).some((alt) => {
    if (/^this /.test(alt)) return v.uid === selfUid
    const t = alt.replace(/^(?:up to )?(?:(?:\d+|each|all) )?(?:of )?(?:your )?/, '')
    if (isLeader ? !/Leader|\bcards$/.test(t) : !/Character|\bcards$/.test(t)) return false
    // Filtro que o app não sabe ler não impede o jogador.
    return fieldMatches(v, t, c, true, selfUid) !== false
  })
}

/** Separa "A and B" em condições, repetindo o sujeito quando ele fica subentendido. */
function split(t: string): string[] {
  const parts = t.split(/(?<!\byou) and (?=(?:you and your opponent|you have|you only|you are|your Leader|your opponent|your opponent's|there |the number|this |it is|is active|is rested|\d+ or (?:less|more) cards|a Character with a cost))/)
  let subj = ''
  return parts.map((p, i) => {
    if (i && /^(?:is active|is rested)/.test(p)) return `${subj} ${p}`
    if (i && /^(?:\d+ or|a Character)/.test(p)) return `you have ${p}`
    subj = /^(?:your opponent's Leader|your Leader|this Character)/.exec(p)?.[0] ?? subj
    return p
  })
}

export function checkCond(cond: string, me: VCard, card: Card | undefined, c: ContCtx2): Tri {
  const t = cond.trim().replace(/\.$/, '').replace(/＜/g, '<').replace(/＞/g, '>')
  // "you and your opponent have a total of …" não é separado: o "and" ali faz parte do sujeito.
  return and3(split(t).map((p) => one(p, me, card, c)))
}

const cmp = (v: number, q: string, n: number) => (q === 'less' ? v <= n : q === 'more' ? v >= n : v === n)

function leaderIs(p: string, L: VCard | null | undefined, c: ContCtx2, mine: boolean): Tri {
  const cd = L ? c.byId.get(L.id) : undefined
  if (!L || !cd) return mine ? false : null
  // Vários predicados ligados por "or": "has the {A} or {B} type", "is [X] or has the {Y} type", "is [X] or multicolored".
  const has = (x: string): Tri => {
    let m: RegExpExecArray | null
    x = x.trim().replace(/^(?:is|has the|has|the|a|with a) (?=[^\d])/, '').replace(/^the /, '')
    if ((m = /^\{([^}]+)\}(?: type)?$/.exec(x))) return hasType(cd, m[1])
    if ((m = /^\[([^\]]+)\]$/.exec(x))) return hasName(cd, m[1])
    if ((m = /^<([A-Za-z]+)>(?: attribute)?$/.exec(x))) return !!cd.attributes?.includes(m[1])
    if ((m = /^type including "([^"]+)"$/.exec(x))) return typeIncludes(cd, m[1])
    if (x === 'multicolored') return cd.colors.length > 1
    if (x === 'active') return !L.rested
    if (x === 'rested') return !!L.rested
    if ((m = /^(?:has )?(\d+) power or (less|more)$/.exec(x))) return cmp(powerOf(L, cd, mine === c.myTurn), m[2], Number(m[1]))
    return null
  }
  let m: RegExpExecArray | null
  if ((m = /^'s type includes "([^"]+)"$/.exec(p))) return typeIncludes(cd, m[1])
  if ((m = /^'s colors include (\w+)$/.exec(p))) return cd.colors.some((k) => k.toLowerCase() === m![1])
  return or3(p.split(/ or (?!less|more)/).map(has))
}

function one(t: string, me: VCard, card: Card | undefined, c: ContCtx2): Tri {
  const { s, opp } = c
  let m: RegExpExecArray | null
  const sum = (l: (VCard | null | undefined)[]) => l.reduce((a, v) => a + (v?.don ?? 0), 0)
  const donMine = s.donActive + s.donRested + sum([s.leader, s.stage, ...s.chars])

  if ((m = /^your Leader(?=[ '])(.*)$/.exec(t))) return leaderIs(m[1].trim(), s.leader, c, true)
  if ((m = /^your opponent's Leader(?=[ '])(.*)$/.exec(t))) return leaderIs(m[1].trim(), opp?.leader, c, false)

  if (/^this (?:Character|Stage|card|Leader) is rested$/.test(t)) return !!me.rested
  if (/^this (?:Character|Stage|card|Leader) is active$/.test(t)) return !me.rested
  if ((m = /^this (?:Character|Leader) has (\d+) power or (more|less)$/.exec(t))) return card ? cmp(powerOf(me, card, c.myTurn), m[2], Number(m[1])) : null
  if (/^this Character was played on this turn$/.test(t)) return c.turn == null || me.playedTurn == null ? null : me.playedTurn === c.turn
  // "If this Leader battles your opponent's Character during this turn" (Zoro OP12-020): já batalhou neste turno?
  if (/^this Leader battles your opponent's Character during this turn$/.test(t)) return c.turn == null ? null : me.bt === c.turn
  if (/^it is your opponent's turn$/.test(t)) return !c.myTurn
  if (/^it is your turn$/.test(t)) return c.myTurn
  if (/^it is your second turn or later$/.test(t)) return c.turn == null ? null : c.turn >= 3

  // Comparações com o oponente.
  if (/^the number of DON!! cards on your field is equal to or less than the number on your opponent's field$/.test(t)) return opp ? donMine <= opp.don : null
  if ((m = /^the number of DON!! cards on your field is at least (\d+) less than the number on your opponent's field$/.exec(t))) return opp ? donMine <= opp.don - Number(m[1]) : null
  if (/^your opponent has more DON!! cards on their field than you$/.test(t)) return opp ? opp.don > donMine : null
  if (/^you have less Life cards than your opponent$/.test(t)) return opp ? s.life.length < opp.life : null
  if (/^the number of your Life cards is equal to or less than the number of your opponent's Life cards$/.test(t)) return opp ? s.life.length <= opp.life : null
  if (/^you have less Characters than your opponent$/.test(t)) return opp ? s.chars.length < opp.chars.length : null
  if ((m = /^the number of your Characters is at least (\d+) less than the number of your opponent's Characters$/.exec(t))) return opp ? s.chars.length <= opp.chars.length - Number(m[1]) : null
  if ((m = /^the number of cards in your hand is at least (\d+) less than the number in your opponent's hand$/.exec(t))) return opp ? s.hand.length <= opp.hand - Number(m[1]) : null
  if ((m = /^you and your opponent have a total of (\d+) or (less|more) Life cards$/.exec(t))) return opp ? cmp(s.life.length + opp.life, m[2], Number(m[1])) : null
  if ((m = /^either you or your opponent has (\d+) DON!! cards on the field$/.exec(t))) return donMine === Number(m[1]) ? true : opp ? opp.don === Number(m[1]) : null
  if ((m = /^either you or your opponent has (\d+) Life cards$/.exec(t))) return s.life.length === Number(m[1]) ? true : opp ? opp.life === Number(m[1]) : null
  if ((m = /^the total cost of your Characters is (\d+) or (more|less)$/.exec(t))) return cmp(s.chars.reduce((a, v) => a + costNow(v, c), 0), m[2], Number(m[1]))
  if ((m = /^your deck has (\d+) cards$/.exec(t))) return s.deck.length === Number(m[1])
  if (/^all of your DON!! cards are rested$/.test(t)) return s.donActive === 0 && donMine > 0
  // "0 or 3 or more", "0 DON!! cards on your field or 8 or more …".
  if ((m = /^you have 0 (?:DON!! cards on your field )?or (\d+) or more DON!! cards on your field$/.exec(t))) return donMine === 0 || donMine >= Number(m[1])
  if ((m = /^(.*Character) with a cost of 0 or with a cost of (\d+) or more$/.exec(t))) return or3([one(`${m[1]} with a cost of 0`, me, card, c), one(`${m[1]} with a cost of ${m[2]} or more`, me, card, c)])

  // "you only have {X} type Characters", "the only Characters on your field are …".
  if ((m = /^(?:you only have|the only Characters on your field are) (.+)$/.exec(t))) {
    const r = s.chars.map((v) => fieldMatches(v, m![1], c, true, me.uid))
    return s.chars.length ? and3(r) : false
  }
  if ((m = /^you have (\d+) (.+?) with different card names$/.exec(t))) {
    const f = m[2]
    const names = new Set(s.chars.filter((v) => fieldMatches(v, f, c, true) === true).map((v) => c.byId.get(v.id)?.name))
    return names.size >= Number(m[1])
  }

  // "you have / your opponent has / there is" + quantidade + o quê.
  m = /^(you|your opponent|there) (?:do not have|don't have|have|has|is|are) (?:(no other|no|any|a total of|an?(?= )) ?)?(?:(\d+)(?: or (more|less))? )?(.+)$/.exec(t)
  if (!m) return null
  const [, who, art, nTxt, q = '', rest0] = m
  const neg = /(?:do not|don't) have/.test(t)
  const rest = rest0.replace(/^of your /, '').trim()
  const n = nTxt != null ? Number(nTxt) : null
  /** Junta quantidade e "no"/"a"/"any" numa resposta. */
  const answer = (k: number | null): Tri => {
    if (k == null) return null
    const r = art?.startsWith('no') ? k === 0 : n == null ? k > 0 : cmp(k, q, n)
    return neg ? !r : r
  }
  const mineSide = who === 'you'
  if (who !== 'there' && !(who === 'your opponent' && !opp)) {
    const o = opp!
    if (/^Life cards?$/.test(rest)) return answer(mineSide ? s.life.length : o.life)
    if (/^face-up Life cards?$/.test(rest)) return mineSide ? answer(s.life.filter((v) => v.up).length) : null
    if (/^cards? in (?:your|their) hand$/.test(rest)) return answer(mineSide ? s.hand.length : o.hand)
    if (/^cards? in your deck$/.test(rest)) return answer(s.deck.length)
    if (/^cards in your Life area and hand$/.test(rest)) return answer(s.life.length + s.hand.length)
    if (/^DON!! cards? on (?:your|their) field$/.test(rest)) return answer(mineSide ? donMine : o.don)
    if (/^active DON!! cards?$/.test(rest)) return mineSide ? answer(s.donActive) : null
    if (/^rested DON!! cards?$/.test(rest)) return mineSide ? answer(s.donRested) : null
    if (/^(?:given DON!! cards?|DON!! cards? given)$/.test(rest)) return answer(mineSide ? sum([s.leader, ...s.chars]) : sum([o.leader, ...o.chars]))
    if (/^rested cards$/.test(rest)) {
      if (mineSide) return answer(s.donRested + [s.leader, s.stage, ...s.chars].filter((v) => v?.rested).length)
      return o.donRested == null ? null : answer(o.donRested + [o.leader, o.stage, ...o.chars].filter((v) => v?.rested).length)
    }
    const tr = /^(.+?) in your trash$/.exec(rest)
    if (tr && mineSide) {
      const both = tr[1].split(/ and (?=\[)/)
      const count = (f: string) => {
        const pf = parseFilter(f)
        return pf.unknown ? null : s.trash.filter((v) => {
          const cd = c.byId.get(v.id)
          return !!cd && matchFilter(pf, cd, { effect: c.effects.get(v.id) })
        }).length
      }
      return both.length > 1 ? and3(both.map((f) => answer(count(f)))) : answer(count(tr[1]))
    }
  } else if (who === 'your opponent') return null
  // Cartas em campo que combinam com a descrição.
  const desc = rest.replace(/ on (?:your|their|the) field$/, '')
  // "[A] and [B]": precisa das duas.
  const names = /^(\[[^\]]+\]) and (\[[^\]]+\])(.*)$/.exec(desc)
  if (names) return and3([one(`you have ${names[1]}${names[3]}`, me, card, c), one(`you have ${names[2]}${names[3]}`, me, card, c)])
  const f = parseFilter(desc)
  if (f.unknown) return null
  const other = art === 'no other' || /other than this/.test(desc)
  // Só o nome ("you have [Upper Yard]") vale também para Líder e Estágio; "Leader or Character" inclui o Líder.
  const hasCat = /\b(Characters?|Stages?|Leader)\b/.test(desc.replace(/\[[^\]]*\]|\{[^}]*\}|"[^"]*"/g, ''))
  const zone = (L: VCard | null | undefined, S: VCard | null | undefined, chars: VCard[]) => (hasCat ? [...(/\bLeader\b/.test(desc) ? [L] : []), ...(/\bStages?\b/.test(desc) ? [S] : []), ...(/\bCharacters?\b/.test(desc) ? chars : [])] : [L, S, ...chars]).filter((v): v is VCard => !!v)
  const count = (l: VCard[], mine: boolean) => l.filter((v) => !(other && v.uid === me.uid) && fieldMatches(v, desc, c, mine, me.uid) === true).length
  if (who === 'you') return answer(count(zone(s.leader, s.stage, s.chars), true))
  if (who === 'your opponent') return answer(count(zone(opp!.leader, opp!.stage, opp!.chars), false))
  const mineK = count(zone(s.leader, s.stage, s.chars), true)
  if (!opp) return n == null && !art?.startsWith('no') && mineK > 0 ? true : null
  return answer(mineK + count(zone(opp.leader, opp.stage, opp.chars), false))
}
