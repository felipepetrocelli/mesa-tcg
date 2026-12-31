import type { Card } from './cards'
import type { Deck } from './decks'
import { gameKey } from '../../games/current'
import type { GameCards } from './useGameCards'
import { hasKeyword } from '../game/rules.ts'

/**
 * Coleção nova: qual saiu, se o jogador já viu e que cartas dela valem uma troca em cada deck.
 * Sem tela e sem rede (a tela é NewCardsView). As sugestões são contas simples sobre tipo, texto,
 * custo, poder e counter; não simulam partidas.
 */

const SEEN = gameKey('mesa.sets.v1')
/**
 * Coleções que já existiam quando o aviso foi criado: para elas ninguém recebe aviso.
 * Não precisa atualizar a cada coleção; quem abre o app guarda as que já viu.
 */
const OLD_SETS = new Set(
  [
    ...Array.from({ length: 18 }, (_, i) => `OP${String(i + 1).padStart(2, '0')}`),
    ...Array.from({ length: 38 }, (_, i) => `ST${String(i + 1).padStart(2, '0')}`),
    ...['EB01', 'EB02', 'EB03', 'EB04', 'EB05', 'PRB01', 'PRB02', 'P'],
  ],
)
/** Coleção que entra no catálogo aos poucos: avisa de novo quando chegam pelo menos tantas cartas. */
const GREW = 20

export const setOf = (id: string) => id.split('-')[0]
/** "OP18" → "OP-18", como está na embalagem. */
export const setLabel = (set: string) => set.replace(/^([A-Z]+)(\d+)$/, '$1-$2')
const FAMILY = ['OP', 'EB', 'PRB', 'ST']
const familyOf = (set: string) => FAMILY.indexOf(set.replace(/\d+$/, ''))

export type CardSet = { code: string; packId: string; cards: Card[]; /** Outros jogos: dia do lançamento ('' = não se sabe, nunca é novidade). */ date?: string }

/** Outros jogos: coleções da mais nova para a mais antiga. */
export function gameSets({ data, all, sets }: GameCards): CardSet[] {
  const by = new Map(sets.map((s) => [s.code, [] as Card[]]))
  for (const c of all) by.get(data.setOf(c))?.push(c)
  return sets.map((s) => ({ code: s.code, packId: s.code, cards: by.get(s.code)!, date: s.date })).filter((s) => s.cards.length)
}
/** Dias em que uma coleção ainda é novidade para quem nunca viu a lista (quem começa hoje não recebe aviso das antigas). */
const NEW_DAYS = 60
const isRecent = (s: CardSet, now: number) => {
  const days = (now - Date.parse(s.date ?? '')) / 86_400_000
  return days >= 0 && days <= NEW_DAYS
}

/** Coleções do catálogo (sem as promocionais), por família e da mais nova para a mais antiga. */
export function cardSets(all: Card[]): CardSet[] {
  const by = new Map<string, Card[]>()
  for (const c of all) {
    if (c.id !== c.baseId || familyOf(setOf(c.id)) < 0) continue
    const list = by.get(setOf(c.id))
    if (list) list.push(c)
    else by.set(setOf(c.id), [c])
  }
  return [...by]
    .map(([code, cards]) => ({ code, packId: common(cards.map((c) => c.packId)), cards: cards.sort((a, b) => a.id.localeCompare(b.id)) }))
    .sort((a, b) => familyOf(a.code) - familyOf(b.code) || b.code.localeCompare(a.code, undefined, { numeric: true }))
}

function common(list: string[]): string {
  const n = new Map<string, number>()
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}

type Seen = Record<string, number>
export function readSeen(): Seen {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Seen) : {}
  } catch {
    return {}
  }
}

/** Coleções que ainda não foram mostradas para este jogador. */
export const unseenSets = (sets: CardSet[], seen: Seen, now = Date.now()): CardSet[] =>
  sets.filter((s) => (seen[s.code] === undefined ? (s.date !== undefined ? isRecent(s, now) : !OLD_SETS.has(s.code)) : s.cards.length >= seen[s.code] + GREW))

export function markSeen(sets: CardSet[]): Seen {
  const seen = readSeen()
  for (const s of sets) seen[s.code] = s.cards.length
  try {
    localStorage.setItem(SEEN, JSON.stringify(seen))
  } catch {
    /* sem armazenamento: o aviso volta na próxima vez */
  }
  return seen
}

// ——— Sugestões de troca ———

export type Swap = { out: Card; in: Card; n: number; why: string[] }
export type SwapInput = {
  deck: Pick<Deck, 'leader' | 'cards'>
  /** Cartas da coleção nova, com o texto do efeito já carregado. */
  fresh: Card[]
  /** Cartas do catálogo; as do deck precisam estar com o texto carregado. */
  byId: Map<string, Card>
  /** Lista mais usada no meta com o mesmo líder: carta → cópias. */
  meta?: Map<string, number>
  /** Motivo de a carta não valer no formato do jogador, ou null. */
  issue?: (id: string) => string | null
}

const text = (c: Card) => `${c.effect ?? ''} ${c.trigger ?? ''}`
/** A própria carta tem a palavra-chave (`keywords` do catálogo inclui também as que ela dá para outras). */
const has = (c: Card, kw: string) => hasKeyword(c.effect, kw)
const isCounter = (c: Card) => /\[Counter\]/.test(c.effect ?? '')
/** Carta citada no texto pelo tipo ou pelo nome. Nomes e palavras-chave usam os mesmos colchetes: só nomes batem com `c.name`. */
function mentions(t: string, c: Card): boolean {
  const own = t.replace(/other than \[[^\]]+\]/g, '')
  return own.includes(`[${c.name}]`) || c.types.some((x) => own.includes(`{${x}}`)) || [...own.matchAll(/includ(?:es|ing) "([^"]+)"/g)].some((m) => c.types.some((x) => x.includes(m[1])))
}
/** Líder que o texto exige: true = é o do deck, false = é outro, null = não exige. */
export function leaderCond(t: string, leader: Card): boolean | null {
  const conds = [...t.matchAll(/your Leader (?:has|is|with)[^:,.]*|your Leader's type includes[^:,.]*|your \[[^\]]+\] Leader/gi)].map((m) => m[0]).filter((s) => /[[{"]/.test(s))
  if (!conds.length) return null
  return conds.some((s) => mentions(s, leader))
}

type Fit = { score: number; why: string[] }

/** Quanto a carta combina com o deck. `own`: a própria carta não conta como companhia dela mesma. */
function fitOf(c: Card, x: SwapInput, leader: Card, deck: [Card, number][]): Fit {
  const why: string[] = []
  let score = 0
  const others = deck.filter(([d]) => d.baseId !== c.baseId)
  const total = Math.max(1, others.reduce((t, [, n]) => t + n, 0))
  const meta = x.meta?.get(c.baseId) ?? 0
  if (meta) {
    score += 2 + meta / 4
    why.push(`Está na lista mais usada com ${leader.name}`)
  }
  const cond = leaderCond(text(c), leader)
  if (cond === false) score -= 3
  if (cond) {
    score += 1
    why.push('O efeito dela pede um líder como o seu')
  }
  if (mentions(text(leader), c)) {
    score += 1.5
    why.push('O efeito do seu líder conta com cartas como ela')
  }
  const wanted = others.filter(([d]) => mentions(text(d), c)).reduce((t, [, n]) => t + n, 0)
  score += Math.min(1.5, wanted / 8)
  if (wanted >= 4) why.push(`${wanted} cartas do deck têm efeito que conta com ela`)
  // Cartas do deck que o efeito dela procura ou melhora.
  const helps = others.filter(([d]) => mentions(text(c), d)).reduce((t, [, n]) => t + n, 0)
  score += Math.min(1.5, (helps / total) * 2)
  // Texto que só fala de um tipo que o deck não tem: efeito quase sempre parado.
  if (!helps && !cond && /[{]|includ(?:es|ing) "/.test(text(c)) && !mentions(text(c), leader)) score -= 2
  const same = c.types.map((t) => [t, others.filter(([d]) => d.types.includes(t)).reduce((a, [, n]) => a + n, 0)] as const).sort((a, b) => b[1] - a[1])[0]
  if (same) {
    score += (same[1] / total) * 1.5
    if (same[1] >= 10) why.push(`Tipo ${same[0]}, como ${same[1]} cartas do deck`)
  }
  score += ((c.counter ?? 0) / 1000) * 0.6
  if (c.power != null && c.cost != null) score += Math.max(-1, Math.min(1, (c.power / 1000 - c.cost - 1) * 0.3))
  for (const [kw, v] of [['Blocker', 0.6], ['Rush', 0.6], ['Double Attack', 0.4]] as const) if (has(c, kw)) score += v
  if (c.trigger) score += 0.3
  if (text(c).replace(/[-\s]/g, '').length < 5) score -= 1
  return { score, why }
}

/** O que a troca muda nos números, comparando as duas cartas. */
function gains(a: Card, b: Card): string[] {
  const out: string[] = []
  const counter = (b.counter ?? 0) - (a.counter ?? 0)
  const power = (b.power ?? 0) - (a.power ?? 0)
  if (counter > 0) out.push(`+${counter} de counter`)
  if (power > 0 && (b.cost ?? 0) <= (a.cost ?? 0)) out.push(`+${power} de poder`)
  for (const kw of ['Blocker', 'Rush', 'Double Attack']) if (has(b, kw) && !has(a, kw)) out.push(`Tem [${kw}]`)
  if ((b.cost ?? 0) < (a.cost ?? 0) && power >= 0) out.push(`Custa ${(a.cost ?? 0) - (b.cost ?? 0)} a menos`)
  return out
}

/** Diferença mínima de encaixe para valer a pena mostrar uma troca. */
const MARGIN = 1

/** Trocas sugeridas para o deck, da mais forte para a mais fraca. Cada carta aparece em uma troca só. */
export function suggestSwaps(x: SwapInput, limit = 6): Swap[] {
  const leader = x.deck.leader ? x.byId.get(x.deck.leader) : undefined
  if (!leader) return []
  const deck = Object.entries(x.deck.cards).flatMap(([id, n]) => {
    const c = x.byId.get(id)
    return c && n > 0 ? [[c, n] as [Card, number]] : []
  })
  const inDeck = new Set(deck.map(([c]) => c.baseId))
  const issue = x.issue ?? (() => null)
  const outs = deck.filter(([c]) => !x.fresh.some((f) => f.baseId === c.baseId)).map(([c, n]) => ({ c, n, bad: issue(c.id), fit: fitOf(c, x, leader, deck).score }))
  const pairs: (Swap & { gain: number })[] = []
  for (const c of x.fresh) {
    if (c.category === 'Leader' || inDeck.has(c.baseId) || issue(c.id) || !c.colors.some((k) => leader.colors.includes(k))) continue
    const f = fitOf(c, x, leader, deck)
    if (!f.why.length || leaderCond(text(c), leader) === false) continue
    const wants = x.meta?.get(c.baseId) ?? 0
    for (const o of outs) {
      // Do que o meta usa com este líder só saem as cópias a mais, e só para entrar outra carta do meta.
      const keep = o.bad ? 0 : (x.meta?.get(o.c.baseId) ?? 0)
      const spare = o.n - keep
      if (spare < 1 || (keep && !wants)) continue
      const dist = Math.abs((o.c.cost ?? 0) - (c.cost ?? 0))
      // Mantém o papel da carta: mesma categoria, custo parecido, evento de defesa por evento de defesa.
      const role = o.c.category === c.category && (c.category !== 'Event' || isCounter(c) === isCounter(o.c))
      if (wants ? dist > 4 : !role || dist > (o.bad ? 2 : 1)) continue
      const lost = (role ? 0 : 0.6) + (has(o.c, 'Blocker') && !has(c, 'Blocker') ? 0.6 : 0)
      const gain = f.score - (keep ? 0 : o.fit) - dist * 0.4 - lost + (o.bad ? 4 : 0)
      if (gain < MARGIN) continue
      pairs.push({ out: o.c, in: c, n: Math.min(wants || 4, spare), gain, why: [...(o.bad ? [`${o.c.name} não vale mais no Standard`] : []), ...f.why.slice(0, 2), ...(role ? gains(o.c, c).slice(0, 2) : [])] })
    }
  }
  pairs.sort((a, b) => b.gain - a.gain || a.in.id.localeCompare(b.in.id))
  const used = new Set<string>()
  const res: Swap[] = []
  for (const { gain: _, ...p } of pairs) {
    if (res.length >= limit) break
    if (used.has(p.in.id) || used.has(p.out.id)) continue
    used.add(p.in.id).add(p.out.id)
    res.push(p)
  }
  return res
}

/** Nome da cópia, sempre diferente dos outros decks: a nuvem junta decks pelo nome. */
export function copyName(name: string, label: string, decks: Pick<Deck, 'name'>[]): string {
  const used = new Set(decks.map((d) => d.name.trim().toLowerCase()))
  for (let i = 1; ; i++) {
    const tail = ` (${label}${i > 1 ? ` ${i}` : ''})`
    const out = name.slice(0, 40 - tail.length).trim() + tail
    if (!used.has(out.toLowerCase())) return out
  }
}

/** Deck com as trocas feitas (o total de cartas não muda). */
export function applySwaps(cards: Record<string, number>, swaps: Swap[]): Record<string, number> {
  const next = { ...cards }
  for (const s of swaps) {
    const n = Math.min(s.n, next[s.out.id] ?? 0)
    if (!n) continue
    next[s.out.id] -= n
    if (!next[s.out.id]) delete next[s.out.id]
    next[s.in.id] = (next[s.in.id] ?? 0) + n
  }
  return next
}
