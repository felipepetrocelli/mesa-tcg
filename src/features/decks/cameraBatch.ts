import { baseOf, MAX_OWNED, type Cards } from './collection'

/**
 * Cartas físicas anotadas pela câmera, antes de irem para a coleção.
 * As cartas ficam paradas na mesa enquanto o jogador anota: `counted` guarda quantas cópias de cada uma, das que
 * estão na mesa agora, já entraram na lista. Vale o código e não a posição, para a câmera poder balançar.
 */
export type BatchRow = { base: string; /** Arte vista pela câmera. */ id: string; n: number; /** Leitura sem certeza. */ check: boolean }
export type Batch = { rows: BatchRow[]; counted: Cards; gone: Cards }
export type OnTable = { id: string; sure: boolean }

/** Leituras seguidas sem a carta até ela contar como retirada (a leitura às vezes falha por um instante). */
const GONE_AFTER = 3
export const emptyBatch: Batch = { rows: [], counted: {}, gone: {} }
export const batchSize = (b: Batch) => b.rows.reduce((a, r) => a + r.n, 0)

const count = (table: OnTable[]): Cards => {
  const out: Cards = {}
  for (const t of table) out[baseOf(t.id)] = (out[baseOf(t.id)] ?? 0) + 1
  return out
}

/** Nova leitura da mesa: carta que saiu pode ser anotada de novo quando outra cópia dela entrar. */
export function readTable(b: Batch, table: OnTable[]): Batch {
  const now = count(table)
  const counted: Cards = {}
  const gone: Cards = {}
  for (const [id, n] of Object.entries(b.counted)) {
    const have = now[id] ?? 0
    const g = have < n ? (b.gone[id] ?? 0) + 1 : 0
    const left = g >= GONE_AFTER ? have : n
    if (left) counted[id] = left
    if (g && g < GONE_AFTER) gone[id] = g
  }
  return { ...b, counted, gone }
}

/** Cartas da mesa que ainda não estão na lista. */
export function freshCards(b: Batch, table: OnTable[]): OnTable[] {
  const left = { ...b.counted }
  return table.filter((t) => {
    const id = baseOf(t.id)
    if (!left[id]) return true
    left[id]--
    return false
  })
}

/** Põe cartas na lista, com a última anotada em cima. */
export function addRows(b: Batch, cards: OnTable[]): Batch {
  let rows = b.rows
  for (const c of cards) {
    const base = baseOf(c.id)
    const old = rows.find((r) => r.base === base)
    const row: BatchRow = old ? { ...old, n: Math.min(MAX_OWNED, old.n + 1), check: old.check || !c.sure } : { base, id: c.id, n: 1, check: !c.sure }
    rows = [row, ...rows.filter((r) => r !== old)]
  }
  return { ...b, rows }
}

/** Anota as cartas novas da mesa; `again`: as da mesa são outras cópias, anota todas. */
export function takeTable(b: Batch, table: OnTable[], again = false): Batch {
  return { ...addRows(b, again ? table : freshCards(b, table)), counted: count(table), gone: {} }
}

export function setRow(b: Batch, base: string, n: number): Batch {
  return { ...b, rows: b.rows.flatMap((r) => (r.base !== base ? [r] : n > 0 ? [{ ...r, n: Math.min(MAX_OWNED, n), check: false }] : [])) }
}

/** O jogador corrigiu uma carta da mesa (null = não é carta). Se ela já estava anotada, troca na lista também. */
export function fixCard(b: Batch, from: string, to: string | null): Batch {
  const old = baseOf(from)
  const base = to && baseOf(to)
  if (!b.counted[old] || old === base) return b
  const counted = { ...b.counted, [old]: b.counted[old] - 1 }
  if (!counted[old]) delete counted[old]
  if (base) counted[base] = (counted[base] ?? 0) + 1
  const row = b.rows.find((r) => r.base === old)
  const out = row ? setRow(b, old, row.n - 1) : b
  return { ...(to && row ? addRows(out, [{ id: to, sure: true }]) : out), counted }
}

/** Quantidades novas da coleção depois de somar a lista. */
export const batchTotals = (b: Batch, owned: Cards): Cards => Object.fromEntries(b.rows.map((r) => [r.base, Math.min(MAX_OWNED, (owned[r.base] ?? 0) + r.n)]))
