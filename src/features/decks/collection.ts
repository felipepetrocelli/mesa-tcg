import type { Deck } from './decks'

/**
 * Coleção do jogador: quantas cópias ele tem de cada carta. A chave é sempre o código base
 * (OP01-016): arte alternativa conta como a mesma carta, igual na regra do deck.
 */
export type Cards = Record<string, number>
export type CollectionState = {
  /** Conta dona desta cópia; null = marcada sem login. */
  user: string | null
  /** Versão da nuvem em que esta cópia se baseia (0 = nunca sincronizou). */
  updated: number
  cards: Cards
  /** Mudanças que ainda não chegaram na nuvem (0 = tirou a carta). */
  pending: Cards
}
export type CloudCollection = { updated: number; cards: Cards }

export const MAX_OWNED = 99
export const emptyCollection = (user: string | null = null): CollectionState => ({ user, updated: 0, cards: {}, pending: {} })
export const baseOf = (id: string) => id.split('_')[0]

const put = (cards: Cards, id: string, n: number): Cards => {
  const out = { ...cards }
  if (n > 0) out[id] = n
  else delete out[id]
  return out
}

/** Muda a quantidade de várias cartas de uma vez. */
export function setOwned(s: CollectionState, changes: Cards): CollectionState {
  let { cards, pending } = s
  for (const [id, v] of Object.entries(changes)) {
    const k = baseOf(id)
    const n = Math.max(0, Math.min(MAX_OWNED, Math.round(v)))
    if ((cards[k] ?? 0) === n) continue
    cards = put(cards, k, n)
    pending = { ...pending, [k]: n }
  }
  return { ...s, cards, pending }
}

/** A conta abriu neste navegador: cópia de outra conta não se mistura com a dela. */
export const adopt = (s: CollectionState, user: string): CollectionState => (s.user && s.user !== user ? emptyCollection(user) : s)

/**
 * Junta com a nuvem. Marcada sem login: fica a maior quantidade de cada carta.
 * Já da conta: vale a nuvem, com as mudanças ainda não enviadas por cima.
 */
export function mergeCloud(local: CollectionState, user: string, cloud: CloudCollection): CollectionState {
  const s = adopt(local, user)
  // Leitura atrasada do servidor (mais velha do que já temos): mantém a daqui.
  if (s.user && cloud.updated < s.updated) return s
  let cards = { ...cloud.cards }
  const pending: Cards = {}
  for (const [id, n] of Object.entries(s.user ? s.pending : s.cards)) {
    const have = cloud.cards[id] ?? 0
    const want = s.user ? n : Math.max(n, have)
    if (want === have) continue
    cards = put(cards, id, want)
    pending[id] = want
  }
  return { user, updated: cloud.updated, cards, pending }
}

/** A nuvem aceitou `sent`: sai da fila o que não mudou de novo enquanto enviava. */
export function markSent(s: CollectionState, sent: Cards, updated: number): CollectionState {
  const pending = Object.fromEntries(Object.entries(s.pending).filter(([id, n]) => sent[id] !== n))
  return { ...s, updated, pending }
}

/** Cartas que o deck pede (com o líder), somando artes diferentes da mesma carta. */
export function deckNeeds(d: Pick<Deck, 'leader' | 'cards'>): Cards {
  const out: Cards = {}
  if (d.leader) out[baseOf(d.leader)] = 1
  for (const [id, n] of Object.entries(d.cards)) out[baseOf(id)] = (out[baseOf(id)] ?? 0) + n
  return out
}

export type DeckProgress = { total: number; have: number; missing: { id: string; need: number; have: number; n: number }[] }
export function deckProgress(d: Pick<Deck, 'leader' | 'cards'>, owned: Cards): DeckProgress {
  const r: DeckProgress = { total: 0, have: 0, missing: [] }
  for (const [id, need] of Object.entries(deckNeeds(d))) {
    const have = Math.min(need, owned[id] ?? 0)
    r.total += need
    r.have += have
    if (have < need) r.missing.push({ id, need, have, n: need - have })
  }
  return r
}

/** `liga`: como a Liga One Piece escreve; `name`: "3 Nami"; `both`: "3 Nami (OP01-016)"; `code`: "3 OP01-016". */
export type ListFormat = 'liga' | 'name' | 'both' | 'code'
/** O cadastro por lista da Liga One Piece aceita até 110 linhas de cada vez. */
export const LIGA_MAX = 110

/** Coleções em que a Liga põe o número no nome repetido: EB e do OP05 em diante. OP01 a OP04, ST e promos vão sem. */
const ligaNumbers = (set: string) => set.startsWith('EB') || (set.startsWith('OP') && Number(set.slice(2)) >= 5)
/** Exceções que a Liga recusou com número, embora outras da mesma coleção passem. */
const LIGA_PLAIN = new Set([
  ...['EB05-061', 'OP05-002', 'OP05-034'],
  ...['OP13-003', 'OP13-028', 'OP13-064', 'OP13-065', 'OP13-100', 'OP13-108', 'OP13-120'],
  ...['OP16-032', 'OP16-048', 'OP16-060', 'OP16-085', 'OP17-042', 'OP17-079', 'OP18-017', 'OP18-092'],
])

/**
 * Nome da carta como a Liga One Piece aceita. Lá o número só aparece quando a mesma coleção tem outra
 * carta com o mesmo nome: "Nami" (OP01-016), mas "Monkey.D.Luffy (060)" (OP05-060 e OP05-119).
 * O site não tem lista pública: a regra veio dos nomes que ele aceitou e recusou nos testes de 29/12/2026.
 */
export function ligaNames(byId: Map<string, { name: string }>): (id: string) => string | undefined {
  const key = (id: string, name: string) => `${id.split('-')[0]}|${name}`
  const same = new Map<string, number>()
  for (const [id, c] of byId) if (id === baseOf(id)) same.set(key(id, c.name), (same.get(key(id, c.name)) ?? 0) + 1)
  return (id) => {
    const name = byId.get(id)?.name
    const [set, n] = id.split('-')
    return name && ligaNumbers(set) && !LIGA_PLAIN.has(id) && (same.get(key(id, name)) ?? 0) > 1 ? `${name} (${n})` : name
  }
}

/** Coleção em texto, uma carta por linha, por ordem de código. Cartas que ficam com o mesmo texto viram uma linha. */
export function collectionLines(owned: Cards, byId: Map<string, { name: string }>, format: ListFormat): string[] {
  const nameOf = format === 'liga' ? ligaNames(byId) : (id: string) => byId.get(id)?.name
  const lines = new Map<string, number>()
  for (const id of Object.keys(owned).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) {
    if (!owned[id]) continue
    const name = nameOf(id)
    const label = !name || format === 'code' ? id : format === 'both' ? `${name} (${id})` : name
    lines.set(label, (lines.get(label) ?? 0) + owned[id])
  }
  return [...lines].map(([label, n]) => `${n} ${label}`)
}

/** Marca como suas todas as cartas do deck (sem diminuir o que já estava marcado). */
export function ownDeck(d: Pick<Deck, 'leader' | 'cards'>, owned: Cards): Cards {
  return Object.fromEntries(Object.entries(deckNeeds(d)).map(([id, n]) => [id, Math.max(n, owned[id] ?? 0)]))
}
