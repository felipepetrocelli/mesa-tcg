/**
 * Formatos de jogo: Standard (lista de banidas + rotação de blocos) e Livre (sem restrições).
 * Lista oficial da Bandai (en.onepiece-cardgame.com/rules/restriction.html), em vigor desde 27/11/2026.
 * Rotação: o Bloco 1 saiu do Standard em abril de 2026; continuam valendo os blocos 2 em diante.
 */
import blocksRaw from '../../data/blocks.json'
import type { Card } from '../decks/cards'

export type Format = 'standard' | 'livre'
export const FORMAT_NAME: Record<Format, string> = { standard: 'Standard', livre: 'Livre (sem restrições)' }
export const RULES_DATE = '27/11/2026'
export const MIN_BLOCK = 2

export const BANNED = new Set(['OP06-047', 'OP03-040', 'OP06-086', 'ST10-001', 'OP06-116', 'OP14-020'])
export const BANNED_PAIRS: [string, string][] = [
  ['OP07-115', 'EB04-058'],
  ['OP11-040', 'OP11-067'],
  ['OP11-040', 'OP08-069'],
  ['EB05-001', 'OP13-001'],
  ['EB05-001', 'OP01-002'],
]
/** Cartas do Bloco 1 reimpressas e tratadas como Bloco 4 (válidas até 31/03/2029). */
const AS_BLOCK4 = [
  'OP01-016', 'OP01-039', 'OP01-055', 'OP02-005', 'OP02-068', 'OP03-008', 'OP03-044', 'OP03-048', 'OP03-072',
  'OP03-097', 'OP04-016', 'OP04-077', 'OP04-096', 'ST01-011', 'ST02-007', 'ST06-008',
]

const BLOCK = new Map<string, number>()
for (const [b, ids] of Object.entries(blocksRaw as Record<string, string>)) for (const id of ids.split(',')) BLOCK.set(id, Number(b))
for (const id of AS_BLOCK4) BLOCK.set(id, Math.max(4, BLOCK.get(id) ?? 0))

const base = (id: string) => id.split('_')[0]
/** Bloco da carta (undefined = carta nova que ainda não está na base: tratada como válida). */
export const blockOf = (id: string) => BLOCK.get(base(id))

export function getFormat(): Format {
  try {
    return localStorage.getItem('mesa.format') === 'livre' ? 'livre' : 'standard'
  } catch {
    return 'standard'
  }
}
export function setFormat(f: Format) {
  try {
    localStorage.setItem('mesa.format', f)
  } catch {
    /* sem armazenamento */
  }
}

/** Por que a carta não vale no formato (ou null se vale). */
export function cardIssue(id: string, format: Format): string | null {
  if (format === 'livre') return null
  const b = base(id)
  if (BANNED.has(b)) return 'Proibida'
  const bl = BLOCK.get(b)
  if (bl !== undefined && bl < MIN_BLOCK) return `Bloco ${bl} (fora do Standard)`
  return null
}

/** Avisos do formato para um deck. Não bloqueiam a partida: os dois jogadores combinam o formato. */
export function formatIssues(d: { leader: string | null; cards: Record<string, number> }, byId: Map<string, Card>, format: Format): string[] {
  if (format === 'livre') return []
  const out: string[] = []
  const ids = new Set<string>()
  if (d.leader) ids.add(base(d.leader))
  for (const [id, n] of Object.entries(d.cards)) if (n > 0) ids.add(base(id))
  const name = (id: string) => byId.get(id)?.name ?? id
  for (const id of ids) {
    const why = cardIssue(id, format)
    if (why === 'Proibida') out.push(`${name(id)} (${id}) é proibida no Standard`)
    else if (why) out.push(`${name(id)} (${id}) é do Bloco ${BLOCK.get(id)} e saiu do Standard em abril de 2026`)
  }
  for (const [a, b] of BANNED_PAIRS)
    if (ids.has(a) && ids.has(b)) out.push(`${name(a)} (${a}) e ${name(b)} (${b}) não podem estar no mesmo deck`)
  return out
}
