/**
 * Efeitos de substituição ("If … would be removed/K.O.'d …, you may … instead") e proteções
 * ("cannot be removed from the field / K.O.'d by your opponent's effects").
 * Quem decide é o dono da carta: o jogador escolhe numa janela, o robô decide sozinho.
 */
import type { Card } from '../decks/cards'
import { matchesFilter } from './effects'
import { mapCard, moveTo, type VCard, type VState } from './virtual'

/** Como a carta sairia do campo. */
export type RemoveOp = 'ko' | 'bounce' | 'bottom' | 'trash' | 'toLife'
export const REMOVE_OPS: string[] = ['ko', 'bounce', 'bottom', 'trash', 'toLife']

export type RepCost =
  | { kind: 'returnDon' }
  | { kind: 'trashHand'; n: number }
  | { kind: 'trashToDeck'; n: number }
  | { kind: 'trashSelf' }
  | { kind: 'restSelf' }
  | { kind: 'restAny' }
  | { kind: 'leaderMinus'; value: number }

/** Uma forma de salvar a carta: a carta-fonte (pode ser ela mesma) e o custo. */
export type RepOpt = { src: string; srcName: string; target: string; cost: RepCost; label: string; opt: boolean }

const donOnField = (s: VState) => s.donActive + s.donRested + [s.leader, s.stage, ...s.chars].reduce((t, c) => t + (c?.don ?? 0), 0)

function parseCost(t: string): RepCost | null {
  let m: RegExpExecArray | null
  if (/^return 1 DON!! card from your field to your DON!! deck/.test(t)) return { kind: 'returnDon' }
  if ((m = /^trash (\d+) cards? from your hand/.exec(t))) return { kind: 'trashHand', n: Number(m[1]) }
  if ((m = /^place (\d+) cards? from your trash at the bottom of your deck/.exec(t))) return { kind: 'trashToDeck', n: Number(m[1]) }
  if (/^trash this Character/.test(t)) return { kind: 'trashSelf' }
  if (/^rest this Character/.test(t)) return { kind: 'restSelf' }
  if (/^rest 1 of your cards/.test(t)) return { kind: 'restAny' }
  if ((m = /^give your Leader [−-](\d+) power/.exec(t))) return { kind: 'leaderMinus', value: Number(m[1]) }
  return null
}

function costLabel(c: RepCost, src: string): string {
  switch (c.kind) {
    case 'returnDon':
      return 'devolver 1 DON!! ao deck de DON!!'
    case 'trashHand':
      return `descartar ${c.n} carta${c.n > 1 ? 's' : ''} da mão`
    case 'trashToDeck':
      return `colocar ${c.n} cartas do lixo no fundo do deck`
    case 'trashSelf':
      return `mandar ${src} para o lixo`
    case 'restSelf':
      return `descansar ${src}`
    case 'restAny':
      return 'descansar 1 carta sua (DON!! ativo)'
    case 'leaderMinus':
      return `dar −${c.value} de poder ao seu Líder neste turno`
  }
}

function canPay(s: VState, c: RepCost, src: VCard): boolean {
  switch (c.kind) {
    case 'returnDon':
      return donOnField(s) > 0
    case 'trashHand':
      return s.hand.length >= c.n
    case 'trashToDeck':
      return s.trash.length >= c.n
    case 'trashSelf':
      return true
    case 'restSelf':
      return !src.rested
    case 'restAny':
      return s.donActive > 0 || [s.leader, s.stage, ...s.chars].some((x) => x && !x.rested && x.uid !== src.uid)
    case 'leaderMinus':
      return !!s.leader
  }
}

/** Formas de impedir que a carta `target` saia do campo. how: efeito do oponente ou batalha. */
export function replaceOptions(
  s: VState,
  target: string,
  op: string,
  how: 'effect' | 'battle',
  myTurn: boolean,
  turnNo: number,
  byId: Map<string, Card>,
  effects: Map<string, string | null>,
): RepOpt[] {
  const tc = s.chars.find((c) => c.uid === target)
  const tcard = tc ? byId.get(tc.id) : undefined
  if (!tc || !tcard) return []
  const out: RepOpt[] = []
  for (const src of [s.leader, s.stage, ...s.chars]) {
    if (!src) continue
    const eff = effects.get(src.id)
    if (!eff || !/instead/.test(eff)) continue
    if (src.tags?.some((t) => /Efeito negado/.test(t.t ?? ''))) continue
    const srcName = byId.get(src.id)?.name ?? src.id
    const re = /((?:\[[^\]]+\] )*)If ([^.]*?) would be (removed from the field by your opponent's effect|K\.O\.'d(?: by your opponent's effect)?), you may ([^.]*?) instead/g
    let m: RegExpExecArray | null
    while ((m = re.exec(eff))) {
      const tags = m[1]
      const who = m[2]
      if (/Opponent's Turn/.test(tags) && myTurn) continue
      if (/\[Your Turn\]/.test(tags) && !myTurn) continue
      const once = /Once Per Turn/.test(tags)
      if (once && src.ropt === turnNo) continue
      // Como sai: "removed … by your opponent's effect" = só efeito, qualquer forma; "K.O.'d" = só KO (efeito ou batalha).
      const koOnly = /^K\.O\./.test(m[3])
      const effectOnly = /opponent's effect/.test(m[3])
      if (koOnly && op !== 'ko') continue
      if (effectOnly && how !== 'effect') continue
      // De quem: esta carta, ou os meus Personagens que combinam com o filtro.
      if (/^this Character$/.test(who)) {
        if (src.uid !== target) continue
      } else {
        const f = who.replace(/^(?:one of )?your /, '').replace(/Characters?/g, '').trim()
        const base = /with (\d+) base power or less/.exec(f)
        if (base && (tcard.power ?? 0) > Number(base[1])) continue
        const rest = f.replace(/with \d+ base power or less/, '').replace(/^with a /, '').trim()
        if (rest && !matchesFilter(tcard, false, rest)) continue
      }
      const cost = parseCost(m[4])
      if (!cost) continue
      if (cost.kind === 'trashSelf' && src.uid === target) continue
      if (!canPay(s, cost, src)) continue
      out.push({ src: src.uid, srcName, target, cost, opt: once, label: `${srcName}: ${costLabel(cost, srcName)}` })
    }
  }
  return out
}

/** Paga o custo da substituição (a carta fica no campo). */
export function applyReplace(s: VState, o: RepOpt, turnNo: number): VState {
  let n = s
  const c = o.cost
  switch (c.kind) {
    case 'returnDon': {
      if (n.donRested) n = { ...n, donRested: n.donRested - 1, donDeck: n.donDeck + 1 }
      else if (n.donActive) n = { ...n, donActive: n.donActive - 1, donDeck: n.donDeck + 1 }
      else {
        const holder = [n.leader, n.stage, ...n.chars].find((x) => x?.don)
        if (holder) n = { ...mapCard(n, holder.uid, (x) => ({ ...x, don: (x.don ?? 1) - 1 })), donDeck: n.donDeck + 1 }
      }
      break
    }
    case 'trashHand': {
      // Descarta as de menor custo (o jogador já escolheu usar).
      const hand = [...n.hand]
      for (let i = 0; i < c.n; i++) {
        const h = hand.shift()
        if (h) n = moveTo(n, h.uid, 'trash')
      }
      break
    }
    case 'trashToDeck': {
      const back = n.trash.slice(0, c.n)
      n = { ...n, trash: n.trash.slice(c.n), deck: [...n.deck, ...back] }
      break
    }
    case 'trashSelf':
      n = moveTo(n, o.src, 'trash')
      break
    case 'restSelf':
      n = mapCard(n, o.src, (x) => ({ ...x, rested: true }))
      break
    case 'restAny':
      if (n.donActive) n = { ...n, donActive: n.donActive - 1, donRested: n.donRested + 1 }
      else {
        const x = [n.stage, ...n.chars, n.leader].find((v) => v && !v.rested && v.uid !== o.src)
        if (x) n = mapCard(n, x.uid, (v) => ({ ...v, rested: true }))
      }
      break
    case 'leaderMinus':
      if (n.leader) n = mapCard(n, n.leader.uid, (v) => ({ ...v, boost: (v.boost ?? 0) - c.value }))
      break
  }
  if (o.opt) n = mapCard(n, o.src, (x) => ({ ...x, ropt: turnNo }))
  return n
}

/** O robô usa a substituição? Só quando o custo é barato para ele. */
export function botPicksReplace(s: VState, opts: RepOpt[]): RepOpt | null {
  const score = (o: RepOpt) => {
    switch (o.cost.kind) {
      case 'trashToDeck':
        return 5
      case 'restAny':
        return 4
      case 'returnDon':
        return 3
      case 'restSelf':
        return 3
      case 'leaderMinus':
        return 2
      case 'trashHand':
        return s.hand.length > o.cost.n + 2 ? 2 : -1
      case 'trashSelf':
        return 1
    }
  }
  const best = [...opts].sort((a, b) => score(b) - score(a))[0]
  return best && score(best) > 0 ? best : null
}

/** Proteção: a carta não pode ser escolhida por esse efeito do oponente? (ownerTrash/ownerDon: do dono da carta.) */
export function isProtected(cardEffect: string | null | undefined, op: string, ownerTrash: number, ownerDon: number): boolean {
  if (!cardEffect || !REMOVE_OPS.includes(op)) return false
  const m = /(?:If ([^,.]+), )?[Tt]his Character cannot be (removed from the field|K\.O\.'d) by your opponent's effects/.exec(cardEffect)
  if (!m) return false
  if (m[2] === "K.O.'d" && op !== 'ko') return false
  const cond = m[1]
  if (!cond) return true
  let c: RegExpExecArray | null
  if ((c = /you have (\d+) or more cards in your trash/.exec(cond))) return ownerTrash >= Number(c[1])
  if ((c = /you have (\d+) or less DON!! cards on your field/.exec(cond))) return ownerDon <= Number(c[1])
  return false
}
