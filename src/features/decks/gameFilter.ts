import { mainPrint } from '../../games/kit'
import type { Filter, GameData } from '../../games/types'
import type { Card } from './cards'

/** Filtros das telas genéricas. `more`: filtro do jogo (GameData.filters) → valor escolhido. */
export type CardFilter = { cat: string; colors: string[]; set: string; more: Record<string, string> }
export const NO_FILTER: CardFilter = { cat: '', colors: [], set: '', more: {} }
export const countFilters = (f: CardFilter) => [f.cat, f.colors.length, f.set, ...Object.values(f.more)].filter(Boolean).length

export function matches(c: Card, f: CardFilter, data: GameData, filters: Filter[]): boolean {
  if (f.cat && c.category !== f.cat) return false
  if (f.colors.length && !c.colors.some((x) => f.colors.includes(x))) return false
  if (f.set && !(data.inSet ? data.inSet(c, f.set) : data.setOf(c) === f.set)) return false
  return filters.every((x) => !f.more[x.id] || x.test(c, f.more[x.id]))
}

/** Etiqueta em cima da carta: o motivo inteiro só quando cabe. */
export const shortIssue = (why: string) => (why.length > 10 ? 'Não vale' : why)

/**
 * Uma impressão por carta, na ordem de `list`. `q`: busca com número é por código, então a primeira carta fica
 * na impressão pedida; nas outras vale a comum mais nova. `order`: posição no catálogo, da mais antiga para a mais nova.
 */
export function onePrint(list: Card[], q: string, order: (c: Card) => number): Card[] {
  const by = new Map<string, Card[]>()
  for (const c of list) {
    const l = by.get(c.same ?? c.id)
    if (l) l.push(c)
    else by.set(c.same ?? c.id, [c])
  }
  return [...by.values()].map((l, i) => (l.length === 1 || (!i && /\d/.test(q)) ? l[0] : mainPrint([...l].sort((a, b) => order(a) - order(b)))))
}
