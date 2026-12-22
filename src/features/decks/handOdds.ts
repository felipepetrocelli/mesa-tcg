import { baseOf, type Cards } from './collection'
import type { Deck } from './decks'

/** Chances da mão inicial (sem tela). Mão de 5; uma vez, dá para devolver a mão inteira, embaralhar e comprar 5 de novo. */
export const HAND = 5

/** Cópias de cada carta no deck, somando artes diferentes da mesma carta. */
export function copiesOf(cards: Cards): Cards {
  const out: Cards = {}
  for (const [id, n] of Object.entries(cards)) if (n > 0) out[baseOf(id)] = (out[baseOf(id)] ?? 0) + n
  return out
}

/** 'any': pelo menos uma das cartas. 'all': pelo menos uma cópia de cada. */
export type Want = 'any' | 'all'

/** Chance de `seen` cartas compradas de um deck de `size` terem as cartas pedidas (`copies`: cópias de cada uma). */
export function drawOdds(size: number, copies: number[], seen: number, want: Want): number {
  if (!copies.length || size <= 0) return 0
  const k = Math.min(seen, size)
  const groups = want === 'any' ? [copies.reduce((a, b) => a + b, 0)] : copies
  // ways[j] = jeitos de comprar j cartas dos grupos já vistos, com pelo menos 1 de cada.
  let ways = [1, ...Array<number>(k).fill(0)]
  const add = (n: number, min: number) => {
    const next = Array<number>(k + 1).fill(0)
    let c = 1 // combinações de n, i a i
    for (let i = 0; i <= Math.min(n, k); i++) {
      if (i >= min) for (let j = 0; i + j <= k; j++) next[i + j] += ways[j] * c
      c = (c * (n - i)) / (i + 1)
    }
    ways = next
  }
  for (const n of groups) add(n, 1)
  add(size - copies.reduce((a, b) => a + b, 0), 0)
  const good = ways[k]
  ways = [1, ...Array<number>(k).fill(0)]
  add(size, 0)
  return Math.min(1, good / ways[k])
}

/**
 * Com mulligan: troca a mão quando as 5 primeiras não têm o que se quer. `draws` = cartas compradas depois da mão.
 * O deck é embaralhado de novo, então a segunda mão não depende da primeira.
 */
export function mulliganOdds(size: number, copies: number[], draws: number, want: Want): number {
  const p = drawOdds(size, copies, HAND, want)
  return p + (1 - p) * drawOdds(size, copies, HAND + draws, want)
}

/** Compras feitas até o seu turno `turn`: quem começa não compra no primeiro. */
export const drawsBy = (turn: number, first: boolean) => (first ? turn - 1 : turn)

export function pct(p: number): string {
  if (p > 0 && p < 0.01) return '<1%'
  if (p < 1 && p > 0.99) return '>99%'
  return `${Math.round(p * 100)}%`
}

// Cartas marcadas como importantes: por líder, só neste navegador.
const KEY = 'mesa.handKeys'
const readAll = (): Record<string, string[]> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' ? (v as Record<string, string[]>) : {}
  } catch {
    return {}
  }
}
const slot = (d: Pick<Deck, 'leader'>) => (d.leader ? baseOf(d.leader) : '-')
export function loadKeys(d: Pick<Deck, 'leader'>): string[] {
  const v = readAll()[slot(d)]
  return Array.isArray(v) ? v : []
}
export function saveKeys(d: Pick<Deck, 'leader'>, ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [slot(d)]: ids }))
  } catch {
    /* navegador sem espaço ou sem permissão */
  }
}
