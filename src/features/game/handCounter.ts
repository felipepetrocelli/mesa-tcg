import type { Card } from '../decks/cards'
import { matchFilter, parseFilter } from './cardFilter'
import { isNegated } from './effectRun'
import type { VCard, VState } from './virtual'

/** Counter de uma carta na mão, contando efeitos que mudam isso:
 * "All Stage cards in your hand have a +3000 Counter" (Líder Franky) e
 * "If you only have Characters without a Counter, this card in your hand has a +2000 Counter" (Rocks.D.Xebec). */
export function handCounter(c: VCard, s: VState, byId: Map<string, Card>, effects: Map<string, string | null>): number {
  const cd = byId.get(c.id)
  if (!cd) return 0
  const live = [s.leader, s.stage, ...s.chars].filter((x): x is VCard => !!x && !isNegated(x))
  let v = cd.counter ?? 0
  // "The counter of all of your Character cards with 8000 power in your hand becomes +2000." (Newgate OP16-118)
  for (const src of live) {
    const m = /The counter of all of your Character cards with (\d+) power in your hand becomes \+(\d+)/.exec(effects.get(src.id) ?? '')
    if (m && cd.category === 'Character' && cd.power === Number(m[1])) v = Number(m[2])
  }
  for (const src of live) {
    const t = effects.get(src.id)
    if (!t?.includes('Counter')) continue
    // "All (of your {Land of Wano} type) Character cards (in your hand) without a Counter have a +1000 Counter" (EB01-001, OP17-063).
    const w = /All (?:of your )?((?:\{[^}]+\} type )?Character cards)(?: in your hand)? without a Counter have a \+(\d+) Counter/.exec(t)
    if (w && !cd.counter && matchFilter(parseFilter(w[1]), cd)) v += Number(w[2])
    const m = /All (Stage|Event|Character) cards in your hand have a \+(\d+) Counter/.exec(t)
    if (m && cd.category === m[1]) v += Number(m[2])
  }
  const mine = effects.get(c.id)
  if (!mine?.includes('this card in your hand has a')) return v
  const own = /(?:If ([^,]+), )?this card in your hand has a \+(\d+) Counter/.exec(mine)
  if (own) {
    const cond = own[1]
    const ok = !cond || (/you only have Characters without a Counter/.test(cond) ? s.chars.every((x) => !(byId.get(x.id)?.counter ?? 0)) : false)
    if (ok) v += Number(own[2])
  }
  return v
}

/** Tamanho do deck de DON!! ("Under the rules of this game, your DON!! deck consists of 6 cards"). */
export function donDeckSize(leaderId: string | null | undefined, effects?: Map<string, string | null>): number {
  if (!leaderId) return 10
  const m = /your DON!! deck consists of (\d+) cards/.exec(effects?.get(leaderId) ?? '')
  if (m) return Number(m[1])
  return leaderId === 'OP15-058' ? 6 : 10
}
