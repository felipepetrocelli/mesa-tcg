import type { DeckProgress } from './collection'

/**
 * Preços da lista de compras: quem digita é o jogador (viu na Liga One Piece, numa loja, com um amigo).
 * O app não busca preço em site nenhum (veja shop.ts). Valem para todos os decks e ficam só neste navegador.
 */
export type Price = { /** Centavos, por cópia. */ c: number; /** Quando foi anotado. */ at: number }
export type Prices = Record<string, Price>

const KEY = 'mesa.prices.v1'
const MAX_CENTS = 10_000_000

export function loadPrices(): Prices {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Partial<Price> | null> | null
    return Object.fromEntries(Object.entries(all ?? {}).filter((e): e is [string, Price] => Number.isInteger(e[1]?.c) && Number.isFinite(e[1]?.at)))
  } catch {
    return {}
  }
}
export function savePrices(p: Prices): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* sem espaço ou navegação privada: vale só enquanto a tela está aberta */
  }
}

/** "12,50", "R$ 1.234,56", "12.5" ou "3" em centavos; null = não é um preço. */
export function parsePrice(text: string): number | null {
  let s = text.replace(/R\$|\s/gi, '')
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  // Só pontos, com 3 números depois de cada um: é o ponto de milhar ("1.500").
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^(\d+\.?\d{0,2}|\.\d{1,2})$/.test(s)) return null
  const c = Math.round(Number(s) * 100)
  return c <= MAX_CENTS ? c : null
}

/** 123456 vira "1.234,56" (sem o R$). */
export const money = (cents: number) => (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Soma do que falta comprar e quantas cartas diferentes ainda estão sem preço. */
export function shoppingTotal(missing: DeckProgress['missing'], prices: Prices): { cents: number; unpriced: number } {
  let cents = 0
  let unpriced = 0
  for (const m of missing) {
    const p = prices[m.id]
    if (p) cents += p.c * m.n
    else unpriced++
  }
  return { cents, unpriced }
}
