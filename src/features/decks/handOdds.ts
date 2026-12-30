import { G } from '../../games'
import { baseOf, type Cards } from './collection'
import type { Deck } from './decks'

/** Chances da mão inicial (sem tela). No One Piece, mão de 5; uma vez, dá para devolver a mão inteira, embaralhar e comprar 5 de novo. */
export const HAND = G.hand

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

/** Chance de uma mão não ter nenhuma das `good` cartas que ela precisa ter. */
export const noneOdds = (size: number, good: number, hand = HAND) => 1 - drawOdds(size, [good], hand, 'any')

/** Carta marcada no deck: `n` cópias; `good` se é uma das que a mão precisa ter. */
export type Marked = { n: number; good: boolean }
/**
 * Jogo em que a mão se refaz até vir uma carta obrigatória (Pokémon Básico): chance de ter visto as marcadas na mão que
 * valeu e em mais `draws` compras. `good` = quantas cartas do deck servem como obrigatória.
 */
export function redealOdds(size: number, good: number, marked: Marked[], draws: number, want: Want, hand = HAND): number {
  const valid = 1 - noneOdds(size, good, hand)
  if (!marked.length || valid <= 0) return 0
  if (want === 'all' && marked.length > hand + draws) return 0
  /** Nenhuma das `s` marcadas em toda a compra, com mão que valeu. */
  const none = (s: Marked[]) => {
    const k = s.reduce((t, x) => t + x.n, 0)
    const kPlain = s.reduce((t, x) => t + (x.good ? 0 : x.n), 0)
    const never = noneOdds(size, k, hand + draws)
    // Desconta as mãos que não valeriam: sem obrigatória e sem marcada na mão, e sem marcada nas compras.
    return never - noneOdds(size, good + kPlain, hand) * (draws ? noneOdds(size - hand, k, draws) : 1)
  }
  if (want === 'any') return Math.min(1, Math.max(0, 1 - none(marked) / valid))
  let p = 0
  for (let mask = 0; mask < 1 << marked.length; mask++) {
    const s = marked.filter((_, i) => mask & (1 << i))
    p += (s.length % 2 ? -1 : 1) * (s.length ? none(s) : valid)
  }
  return Math.min(1, Math.max(0, p / valid))
}

/** Compras feitas até o seu turno `turn`. Quem começa não compra no primeiro, a não ser que o jogo deixe (`firstDraws`). */
export const drawsBy = (turn: number, first: boolean, firstDraws = false) => (first && !firstDraws ? turn - 1 : turn)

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
