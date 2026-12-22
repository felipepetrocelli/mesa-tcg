/**
 * Efeitos de substituição: "If … would be removed / K.O.'d / rested …, you may … instead".
 * Quem decide é o dono da carta: o jogador escolhe numa janela (e escolhe as cartas do custo), o robô decide sozinho.
 * As proteções ("cannot be K.O.'d …") são palavras-chave contínuas: ver KW em contFx.ts e canTarget em targets.ts.
 */
import type { Card } from '../decks/cards'
import { matchFilter, parseFilter } from './cardFilter'
import { checkCond, contSentences, type ContCtx2, type OppView } from './contFx'
import { fieldMatches } from './conditions'
import { cheapest, isNegated, type VAct } from './effectRun'
import { applyMod, discardByFx, draw, flipLife, leaveField, mapCard, moveTo, restByFx, takeLife, type VCard, type VState } from './virtual'

/** Como a carta sairia do campo. */
export type RemoveOp = 'ko' | 'bounce' | 'bottom' | 'trash' | 'toLife'
export const REMOVE_OPS: string[] = ['ko', 'bounce', 'bottom', 'trash', 'toLife']
/** Efeitos do oponente que uma carta minha pode evitar ("would be rested" também existe). */
export const REPLACE_OPS: string[] = [...REMOVE_OPS, 'rest']
/** No custo "rest 1 of your cards", um DON!! ativo também serve: aparece como uma carta com este id. */
export const DON_PICK = 'don'

export type RepCost =
  | { kind: 'returnDon'; n: number }
  | { kind: 'restDon'; n: number }
  | { kind: 'trashHand'; n: number; filter?: string }
  | { kind: 'trashToDeck'; n: number }
  | { kind: 'self'; op: 'trash' | 'ko' | 'rest' | 'bounce' | 'bottom' }
  /** Descansar N das minhas cartas (don: DON!! ativo também serve). */
  | { kind: 'restMine'; n: number; filter?: string; don?: boolean }
  | { kind: 'bottomMine'; n: number; filter: string }
  | { kind: 'restOpp'; n: number }
  | { kind: 'minus'; who: 'leader' | 'self' | 'target'; value: number }
  | { kind: 'lifeToHand'; n: number }
  | { kind: 'lifeTrash'; n: number }
  | { kind: 'lifeUp'; n: number }
  | { kind: 'targetToLife' }
  | { kind: 'draw'; n: number }

/** Pergunta ao dono: uma carta do efeito pode ficar; skip = as que ele já deixou sair. */
export type RepAsk = { act: VAct; uid: string; opts: RepOpt[]; skip?: string[] }
/** Cartas que o jogador precisa escolher para pagar. */
export type RepPick = { zone: 'hand' | 'mine' | 'opp'; n: number; uids: string[]; text: string }
/** Uma forma de salvar a carta: a carta-fonte (pode ser ela mesma) e o custo. must: não é opcional. */
export type RepOpt = { src: string; srcName: string; target: string; costs: RepCost[]; label: string; opt: boolean; must?: boolean; pick?: RepPick }

const donOnField = (s: VState) => s.donActive + s.donRested + [s.leader, s.stage, ...s.chars].reduce((t, c) => t + (c?.don ?? 0), 0)

const SELF = '(?:this Character|this card|this Stage)'
const COSTS: [RegExp, (m: RegExpExecArray) => RepCost][] = [
  [/^return (\d+) DON!! cards? from your field to your DON!! deck$/, (m) => ({ kind: 'returnDon', n: Number(m[1]) })],
  [/^DON!! [−–-](\d+)$/, (m) => ({ kind: 'returnDon', n: Number(m[1]) })],
  [/^rest (\d+) of your (?:active )?DON!! cards?$/, (m) => ({ kind: 'restDon', n: Number(m[1]) })],
  [/^trash (\d+) (.+?) from your hand$/, (m) => ({ kind: 'trashHand', n: Number(m[1]), ...(/^cards?$/.test(m[2]) ? {} : { filter: m[2] }) })],
  [/^place (\d+) cards? from your trash at the bottom of your deck(?: in any order)?$/, (m) => ({ kind: 'trashToDeck', n: Number(m[1]) })],
  [new RegExp(`^trash ${SELF}$`), () => ({ kind: 'self', op: 'trash' })],
  [new RegExp(`^K\\.O\\. ${SELF}$`), () => ({ kind: 'self', op: 'ko' })],
  [new RegExp(`^rest ${SELF}$`), () => ({ kind: 'self', op: 'rest' })],
  [new RegExp(`^return ${SELF} to the owner's hand$`), () => ({ kind: 'self', op: 'bounce' })],
  [new RegExp(`^place ${SELF} at the bottom of the owner's deck$`), () => ({ kind: 'self', op: 'bottom' })],
  [/^rest (\d+) of your cards$/, (m) => ({ kind: 'restMine', n: Number(m[1]), don: true })],
  [/^rest (\d+) of your opponent's Characters$/, (m) => ({ kind: 'restOpp', n: Number(m[1]) })],
  [/^rest your Leader or 1 (\[[^\]]+\])$/, (m) => ({ kind: 'restMine', n: 1, filter: `Leader or ${m[1]}` })],
  [/^rest 1 of your (\[[^\]]+\]) or your (\[[^\]]+\]) Leader$/, (m) => ({ kind: 'restMine', n: 1, filter: `${m[1]} or ${m[2]} Leader` })],
  [/^rest 1 of your other Characters$/, () => ({ kind: 'restMine', n: 1, filter: 'Characters other than this Character' })],
  [/^rest (?:up to )?(\d+) of your (.+)$/, (m) => ({ kind: 'restMine', n: Number(m[1]), filter: m[2] })],
  [/^place (\d+) of your (.+) at the bottom of the owner's deck$/, (m) => ({ kind: 'bottomMine', n: Number(m[1]), filter: m[2] })],
  [/^give (your Leader|this Character|that Character) [−–-](\d+) power during this turn$/, (m) => ({ kind: 'minus', who: m[1] === 'your Leader' ? 'leader' : m[1] === 'this Character' ? 'self' : 'target', value: Number(m[2]) })],
  [/^add (\d+) cards? from the top of your Life cards to your hand$/, (m) => ({ kind: 'lifeToHand', n: Number(m[1]) })],
  [/^trash (\d+) cards? from the top(?: or bottom)? of your Life cards$/, (m) => ({ kind: 'lifeTrash', n: Number(m[1]) })],
  [/^turn (\d+) cards? from the top of your Life cards face-up$/, (m) => ({ kind: 'lifeUp', n: Number(m[1]) })],
  [/^add it to the top of your Life cards face-down$/, () => ({ kind: 'targetToLife' })],
  [/^draw (\d+) cards?$/, (m) => ({ kind: 'draw', n: Number(m[1]) })],
]
/** Lê o que se paga. null = não entendi alguma parte. */
function parseCosts(t: string): RepCost[] | null {
  const one = (p: string): RepCost | null => {
    for (const [re, f] of COSTS) {
      const m = re.exec(p)
      if (!m) continue
      const c = f(m)
      return 'filter' in c && c.filter && parseFilter(c.filter).unknown ? null : c
    }
    return null
  }
  const whole = one(t)
  if (whole) return [whole]
  const parts = t.split(/ and /).map((p) => one(p.trim()))
  return parts.every((p) => p) ? (parts as RepCost[]) : null
}

function costLabel(c: RepCost, src: string): string {
  const s = (n: number) => (n > 1 ? 's' : '')
  switch (c.kind) {
    case 'returnDon':
      return `devolver ${c.n} DON!! ao deck de DON!!`
    case 'restDon':
      return `descansar ${c.n} DON!!`
    case 'trashHand':
      return `descartar ${c.n} carta${s(c.n)} da mão`
    case 'trashToDeck':
      return `colocar ${c.n} cartas do lixo no fundo do deck`
    case 'self':
      return { trash: `mandar ${src} para o lixo`, ko: `nocautear ${src} no lugar`, rest: `descansar ${src}`, bounce: `devolver ${src} para a mão`, bottom: `mandar ${src} para o fundo do deck` }[c.op]
    case 'restMine':
      return `descansar ${c.n} carta${s(c.n)} sua${s(c.n)}`
    case 'bottomMine':
      return `mandar ${c.n} Personagem seu para o fundo do deck`
    case 'restOpp':
      return `descansar ${c.n} Personagem do oponente`
    case 'minus':
      return `dar −${c.value} de poder ${c.who === 'leader' ? 'ao seu Líder' : c.who === 'self' ? `a ${src}` : 'a esse Personagem'} neste turno`
    case 'lifeToHand':
      return `pegar ${c.n} carta da sua vida para a mão`
    case 'lifeTrash':
      return `mandar ${c.n} carta da sua vida para o lixo`
    case 'lifeUp':
      return `virar ${c.n} carta da sua vida para cima`
    case 'targetToLife':
      return 'colocar a carta no topo da sua vida, virada para baixo'
    case 'draw':
      return `comprar ${c.n}`
  }
}

/** Quando vale: o que aconteceria (K.O., sair do campo, descansar) e por quem. */
type Cause = { op: 'ko' | 'any' | 'rest'; by: 'any' | 'effect' | 'battle'; char?: boolean }
export type RepRule = { don: number; turn: 'mine' | 'opp' | null; once: boolean; cond?: string; self: boolean; filter?: string; causes: Cause[]; costs: RepCost[]; must: boolean; unless?: string }

const cache = new Map<string, RepRule[]>()
/** Frases "… would … instead" de uma carta. `missed` junta as que o app não entendeu. */
export function replaceRules(effect: string | null | undefined, missed?: string[]): RepRule[] {
  if (!effect || !/instead|Once per turn, this Character cannot be K\.O\.'d/.test(effect)) return []
  const hit = cache.get(effect)
  if (hit && !missed) return hit
  const out: RepRule[] = []
  for (const s of contSentences(effect)) {
    // "Once per turn, this Character cannot be K.O.'d by your opponent's effects." (OP10-118): fica em campo sem pagar nada.
    if (/^Once per turn, this Character cannot be K\.O\.'d by your opponent's effects\.?$/.test(s)) {
      out.push({ don: 0, turn: null, once: true, self: true, causes: [{ op: 'ko', by: 'effect' }], costs: [], must: true })
      continue
    }
    // "If there is a [Monkey.D.Luffy] Character, this effect is negated." (OP05-100): vale para a frase anterior.
    const neg = /^If there is a (\[[^\]]+\]) Character, this effect is negated\.?$/.exec(s)
    if (neg && out.length) {
      out[out.length - 1].unless = `there is a ${neg[1]} Character`
      continue
    }
    if (!/\bwould\b.*\binstead\b/.test(s) || /^If you would take damage/.test(s)) continue
    const r: RepRule = { don: 0, turn: null, once: false, self: false, causes: [], costs: [], must: false }
    let t = s
    for (let m; (m = /^\[(DON!! x(\d+)|Your Turn|Opponent's Turn|Once Per Turn)\]\s*/.exec(t)); t = t.slice(m[0].length)) {
      if (m[2]) r.don = Number(m[2])
      else if (m[1] === 'Once Per Turn') r.once = true
      else r.turn = m[1] === 'Your Turn' ? 'mine' : 'opp'
    }
    t = t.replace(/^If you have a (.+?) that would /, 'If your $1 would ')
    const m = /^If (.+?) would ((?:be|leave) .+?), (you may )?(.+?) instead/.exec(t)
    if (!m) {
      missed?.push(s)
      continue
    }
    let who = m[1]
    const c = /^(.+) and (this Character)$/.exec(who)
    if (c) {
      r.cond = c[1]
      who = c[2]
    }
    r.self = who === 'this Character'
    if (!r.self) r.filter = who.replace(/^(?:one of |any of )?your /, '')
    for (const p of m[2].split(/ or (?:would )?(?=be |K\.O\.)/)) {
      const op = /K\.O\.'d/.test(p) ? 'ko' : /rested/.test(p) ? 'rest' : 'any'
      const by = /in battle/.test(p) ? 'battle' : /by (?:an effect|your opponent's )/.test(p) ? 'effect' : 'any'
      r.causes.push({ op, by, ...(/by your opponent's Character's effect/.test(p) ? { char: true } : {}) })
    }
    r.must = !m[3]
    const costs = parseCosts(m[4])
    if (!costs || (r.filter && parseFilter(r.filter).unknown)) {
      missed?.push(s)
      continue
    }
    r.costs = costs
    out.push(r)
  }
  cache.set(effect, out)
  return out
}

/** Dá para pagar? Devolve a escolha que falta (ou null se não precisa escolher); false = não dá. */
function payable(s: VState, r: RepRule, src: VCard, target: VCard, c: ContCtx2): RepPick | null | false {
  let pick: RepPick | null = null
  const choose = (p: RepPick) => {
    if (p.uids.length < p.n) return false
    pick = p
    return true
  }
  const nm = r.costs.map((k) => costLabel(k, 'esta carta')).join(' e ')
  for (const k of r.costs) {
    switch (k.kind) {
      case 'returnDon':
        if (donOnField(s) < k.n) return false
        break
      case 'restDon':
        if (s.donActive < k.n) return false
        break
      case 'trashHand': {
        const f = k.filter ? parseFilter(k.filter) : null
        const uids = s.hand.filter((h) => !f || (!!c.byId.get(h.id) && matchFilter(f, c.byId.get(h.id)!, { effect: c.effects.get(h.id), hasTrigger: c.effects.has(`trigger:${h.id}`) }))).map((h) => h.uid)
        if (!choose({ zone: 'hand', n: k.n, uids, text: nm })) return false
        break
      }
      case 'trashToDeck':
        if (s.trash.length < k.n) return false
        break
      case 'self':
        // Mandar embora a própria carta que ia sair não salva nada ("trash this Character and draw 1" é a exceção: ela sai do mesmo jeito).
        if (k.op === 'rest' ? src.rested : src.uid === target.uid && !r.must) return false
        break
      case 'restMine': {
        const uids = [s.leader, s.stage, ...s.chars].filter((v): v is VCard => !!v && !v.rested && (!k.filter || fieldMatches(v, k.filter, c, true, src.uid) === true)).map((v) => v.uid)
        const don = k.don ? Array.from({ length: Math.min(s.donActive, k.n) }, (_, i) => `${DON_PICK}${i}`) : []
        if (!choose({ zone: 'mine', n: k.n, uids: [...don, ...uids], text: nm })) return false
        break
      }
      case 'bottomMine': {
        const uids = s.chars.filter((v) => v.uid !== target.uid && fieldMatches(v, k.filter, c, true, src.uid) === true).map((v) => v.uid)
        if (!choose({ zone: 'mine', n: k.n, uids, text: nm })) return false
        break
      }
      case 'restOpp':
        if (!choose({ zone: 'opp', n: k.n, uids: (c.opp?.chars ?? []).filter((v) => !v.rested).map((v) => v.uid), text: nm })) return false
        break
      case 'minus':
        if (k.who === 'leader' && !s.leader) return false
        break
      case 'lifeToHand':
      case 'lifeTrash':
        if (s.life.length < k.n) return false
        break
      case 'lifeUp':
        if (s.life.filter((l) => !l.up).length < k.n) return false
        break
    }
  }
  return pick
}

/**
 * Formas de impedir que a carta `target` saia do campo (ou seja descansada).
 * how: efeito do oponente ou batalha. srcId: carta do oponente que causou, quando se sabe.
 */
export function replaceOptions(
  s: VState,
  target: string,
  op: string,
  how: 'effect' | 'battle',
  myTurn: boolean,
  turnNo: number,
  byId: Map<string, Card>,
  effects: Map<string, string | null>,
  opp: OppView | null = null,
  srcId?: string,
): RepOpt[] {
  const tc = s.chars.find((c) => c.uid === target)
  if (!tc || !byId.get(tc.id)) return []
  const c: ContCtx2 = { s, opp, myTurn, byId, effects, turn: turnNo }
  const out: RepOpt[] = []
  for (const src of [s.leader, s.stage, ...s.chars]) {
    if (!src || isNegated(src)) continue
    const srcName = byId.get(src.id)?.name ?? src.id
    for (const r of replaceRules(effects.get(src.id))) {
      if ((r.turn === 'opp' && myTurn) || (r.turn === 'mine' && !myTurn)) continue
      if (r.don > (src.don ?? 0)) continue
      if (r.once && src.ropt === turnNo) continue
      const ok = r.causes.some((k) => {
        if (k.op === 'rest' ? op !== 'rest' : op === 'rest' || (k.op === 'ko' && op !== 'ko')) return false
        if (k.by !== 'any' && k.by !== how) return false
        return !(k.char && srcId && byId.get(srcId)?.category !== 'Character')
      })
      if (!ok) continue
      if (r.self ? src.uid !== target : fieldMatches(tc, r.filter!, c, true, src.uid) !== true) continue
      if (r.cond && checkCond(r.cond, src, byId.get(src.id), c) !== true) continue
      if (r.unless && checkCond(r.unless, src, byId.get(src.id), c) === true) continue
      const pick = payable(s, r, src, tc, c)
      if (pick === false) continue
      out.push({ src: src.uid, srcName, target, costs: r.costs, opt: r.once, label: `${srcName}: ${r.costs.map((k) => costLabel(k, srcName)).join(' e ') || 'não pode ser nocauteado (1 vez por turno)'}`, ...(r.must ? { must: true } : {}), ...(pick ? { pick } : {}) })
    }
  }
  return out
}

/** Próxima carta do efeito que pode ser salva (`skip`: as que o dono já decidiu deixar sair). */
export function nextReplace(
  s: VState,
  a: VAct,
  myTurn: boolean,
  turnNo: number,
  byId: Map<string, Card>,
  effects: Map<string, string | null>,
  opp: OppView | null,
  skip: string[] = [],
): { uid: string; opts: RepOpt[] } | null {
  if (!REPLACE_OPS.includes(a.op)) return null
  for (const uid of a.uids ?? []) {
    if (skip.includes(uid)) continue
    const opts = replaceOptions(s, uid, a.op, 'effect', myTurn, turnNo, byId, effects, opp, a.srcId)
    if (opts.length) return { uid, opts }
  }
  return null
}

/** Paga o custo da substituição (a carta fica no campo). picked: cartas escolhidas para o custo (sem elas, as mais baratas). */
export function applyReplace(s: VState, o: RepOpt, turnNo: number, byId: Map<string, Card>, picked?: string[]): VState {
  let n = s
  const chosen = picked?.length ? picked : autoPickRep(s, o, byId)
  const srcId = [s.leader, s.stage, ...s.chars].find((c) => c?.uid === o.src)?.id
  if (o.opt) n = mapCard(n, o.src, (x) => ({ ...x, ropt: turnNo }))
  for (const c of o.costs) {
    switch (c.kind) {
      case 'returnDon':
        for (let i = 0; i < c.n; i++) {
          if (n.donRested) n = { ...n, donRested: n.donRested - 1, donDeck: n.donDeck + 1 }
          else if (n.donActive) n = { ...n, donActive: n.donActive - 1, donDeck: n.donDeck + 1 }
          else {
            const holder = [n.leader, n.stage, ...n.chars].find((x) => x?.don)
            if (holder) n = { ...mapCard(n, holder.uid, (x) => ({ ...x, don: (x.don ?? 1) - 1 })), donDeck: n.donDeck + 1 }
          }
        }
        break
      case 'restDon':
        n = { ...n, donActive: n.donActive - c.n, donRested: n.donRested + c.n }
        break
      case 'trashHand':
        for (const u of chosen) n = discardByFx(n, u, 'mine', srcId)
        break
      case 'trashToDeck':
        n = { ...n, trash: n.trash.slice(c.n), deck: [...n.deck, ...n.trash.slice(0, c.n)] }
        break
      case 'self':
        n = c.op === 'rest' ? restByFx(n, o.src, 'mine', srcId) : leaveField(n, o.src, c.op, 'mine', srcId)
        break
      case 'restMine':
        for (const u of chosen) n = u.startsWith(DON_PICK) && !findAny(n, u) ? { ...n, donActive: n.donActive - 1, donRested: n.donRested + 1 } : restByFx(n, u, 'mine', srcId)
        break
      case 'bottomMine':
        for (const u of chosen) n = leaveField(n, u, 'bottom', 'mine', srcId)
        break
      case 'restOpp':
        break // vai para o oponente: replaceVact
      case 'minus': {
        const u = c.who === 'leader' ? n.leader?.uid : c.who === 'self' ? o.src : o.target
        if (u) n = applyMod(n, u, { kind: 'power', value: -c.value })
        break
      }
      case 'lifeToHand':
        for (let i = 0; i < c.n; i++) n = takeLife(n)
        break
      case 'lifeTrash':
        n = { ...n, life: n.life.slice(0, -c.n), trash: [...n.trash, ...n.life.slice(-c.n).map((l) => ({ uid: l.uid, id: l.id }))] }
        break
      case 'lifeUp':
        n = flipLife(n, true, c.n)[0]
        break
      case 'targetToLife':
        n = moveTo(n, o.target, 'life')
        break
      case 'draw':
        n = draw(n, c.n)
        break
    }
  }
  return n
}
const findAny = (s: VState, u: string) => [s.leader, s.stage, ...s.chars].some((c) => c?.uid === u)

/** Parte do custo que mexe no tabuleiro do oponente ("rest 1 of your opponent's Characters instead"). */
export function replaceVact(s: VState, o: RepOpt, byId: Map<string, Card>, picked?: string[]): VAct | null {
  if (!o.costs.some((c) => c.kind === 'restOpp')) return null
  return { op: 'rest', uids: picked?.length ? picked : autoPickRep(s, o, byId), src: o.srcName, srcId: [s.leader, s.stage, ...s.chars].find((c) => c?.uid === o.src)?.id }
}

/** Escolha automática das cartas do custo: as que fazem menos falta. */
export function autoPickRep(s: VState, o: RepOpt, byId: Map<string, Card>): string[] {
  const p = o.pick
  if (!p) return []
  if (p.zone === 'hand') return cheapest(s.hand.filter((h) => p.uids.includes(h.uid)), p.n, byId)
  if (p.zone === 'opp') return p.uids.slice(0, p.n)
  const val = (u: string) => {
    const v = [s.leader, s.stage, ...s.chars].find((x) => x?.uid === u)
    return !v ? -1 : v.uid === s.leader?.uid ? 99 : (byId.get(v.id)?.cost ?? 0)
  }
  return [...p.uids].sort((a, b) => val(a) - val(b)).slice(0, p.n)
}

/** O robô usa a substituição? Só quando o custo é barato para ele. */
export function botPicksReplace(s: VState, opts: RepOpt[], byId?: Map<string, Card>): RepOpt | null {
  const cost = (u: string) => byId?.get([...s.chars].find((c) => c.uid === u)?.id ?? '')?.cost ?? 0
  const one = (c: RepCost, o: RepOpt): number => {
    switch (c.kind) {
      case 'draw':
        return 5
      case 'trashToDeck':
      case 'restOpp':
      case 'lifeUp':
      case 'targetToLife':
        return 5
      case 'restMine':
      case 'restDon':
        return 4
      case 'returnDon':
        return 3
      case 'minus':
        return 2
      case 'lifeToHand':
        return s.life.length > 1 ? 2 : -1
      case 'lifeTrash':
        return s.life.length > 2 ? 1 : -1
      case 'trashHand':
        return s.hand.length > c.n + 2 ? 2 : -1
      case 'bottomMine':
        return o.pick && cost(autoPickRep(s, o, byId ?? new Map())[0]) < cost(o.target) ? 1 : -1
      case 'self':
        return c.op === 'rest' ? 3 : o.src === o.target || !byId || cost(o.src) <= cost(o.target) ? 1 : -1
    }
  }
  const score = (o: RepOpt) => (o.must ? 9 : Math.min(...o.costs.map((c) => one(c, o))))
  const best = [...opts].sort((a, b) => score(b) - score(a))[0]
  return best && score(best) > 0 ? best : null
}
