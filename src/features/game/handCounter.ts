import type { Card } from '../decks/cards'
import type { VCard, VState } from './virtual'

/** Counter de uma carta na mão, contando efeitos que mudam isso:
 * "All Stage cards in your hand have a +3000 Counter" (Líder Franky) e
 * "If you only have Characters without a Counter, this card in your hand has a +2000 Counter" (Rocks.D.Xebec). */
export function handCounter(c: VCard, s: VState, byId: Map<string, Card>, effects: Map<string, string | null>): number {
  const cd = byId.get(c.id)
  if (!cd) return 0
  let v = cd.counter ?? 0
  for (const src of [s.leader, s.stage, ...s.chars]) {
    if (!src) continue
    const t = effects.get(src.id)
    if (!t?.includes('cards in your hand have a')) continue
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
