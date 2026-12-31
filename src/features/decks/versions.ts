/**
 * Versões do deck: cada lista de cartas salva fica guardada dentro do próprio deck, com as partidas jogadas com ela.
 * Sem tela e sem servidor. Como vai junto do deck, segue para a conta e para os outros aparelhos sem tabela nova.
 */
import { baseOf } from './collection'
import type { Deck } from './decks'
import { allCards, defOfDeck, isFull } from './deckParts'

/** Vitórias e derrotas: online e contra o robô. */
export type Tally = [onW: number, onL: number, botW: number, botL: number]
/** id: resumo da lista (`listId`). res: um placar por aparelho; cada aparelho só soma no dele, então juntar dois nunca perde nem repete partida. */
export type Version = { id: string; at: number; leader: string | null; cards: Record<string, number>; parts?: Deck['parts']; res?: Record<string, Tally> }
type List = Pick<Deck, 'leader' | 'cards' | 'parts'>
export type Kind = 'all' | 'online' | 'robo'
/** Partida terminada com uma lista. n = -1 desfaz uma que foi contada com outro resultado. */
export type Played = { list: string; kind: 'online' | 'robo'; won: boolean; n: 1 | -1 }

export const MAX_VERSIONS = 30
/** Letras de todos os decks juntos. O servidor recusa acima de 400 mil (`MAX_DECKS_BYTES`). */
const MAX_CHARS = 350_000
/** Com menos partidas que isso, uma versão não entra na conta de "qual ganha mais". */
export const MIN_GAMES = 5

const counts = (cards: Record<string, number>) => {
  const m = new Map<string, number>()
  for (const [id, n] of Object.entries(cards)) m.set(baseOf(id), (m.get(baseOf(id)) ?? 0) + n)
  return m
}

const rows = (cards: Record<string, number>, tag = '') => [...counts(cards)].map(([id, n]) => `${tag}${id}:${n}`).sort()

/** O mesmo líder e as mesmas cartas dão o mesmo id, em qualquer ordem e com qualquer arte. */
export function listId(d: List): string {
  // Carta que só representa o deck (já contada nas cartas) não muda a lista. As outras partes entram com o nome na frente.
  const leader = d.leader && !defOfDeck(d).lead.inside ? baseOf(d.leader) : ''
  const others = Object.entries(d.parts ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))
  const s = [leader, ...rows(d.cards), ...others.flatMap(([part, cards]) => rows(cards, `${part}/`))].join('|')
  // cyrb53: 53 bits bastam para dezenas de listas.
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 2654435761)
    b = Math.imul(b ^ s.charCodeAt(i), 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

export function score(v: Version, kind: Kind = 'all') {
  let wins = 0
  let losses = 0
  for (const [ow, ol, bw, bl] of Object.values(v.res ?? {})) {
    if (kind !== 'robo') (wins += ow), (losses += ol)
    if (kind !== 'online') (wins += bw), (losses += bl)
  }
  return { wins, losses, games: wins + losses }
}

const complete = (v: Version) => isFull(v)
const byDate = (a: Version, b: Version) => a.at - b.at || (a.id < b.id ? -1 : 1)
/** A que menos faz falta: menos partidas e, no empate, a mais antiga. */
const leastUseful = (a: Version, b: Version) => score(a).games - score(b).games || a.at - b.at

function tidy(list: Version[], current: string): Version[] {
  // Deck salvo pela metade não é uma versão: some quando a lista muda, a não ser que alguém tenha jogado com ela.
  const keep = list.filter((v) => v.id === current || complete(v) || score(v).games > 0).sort(byDate)
  if (keep.length <= MAX_VERSIONS) return keep
  const out = new Set(keep.filter((v) => v.id !== current).sort(leastUseful).slice(0, keep.length - MAX_VERSIONS))
  return keep.filter((v) => !out.has(v))
}

/** Garante que a lista atual do deck está entre as versões. */
export function trackVersion(d: Deck): Deck {
  if (d.preset || (!d.leader && !Object.keys(allCards(d)).length)) return d
  const id = listId(d)
  const old = d.versions ?? []
  const cur = old.find((v) => v.id === id)
  // Mudou só a arte: a versão é a mesma, com as artes de agora.
  const now: Version = { ...(cur ?? { id, at: d.updated }), leader: d.leader, cards: { ...d.cards }, ...(d.parts && { parts: d.parts }) }
  if (!d.parts) delete now.parts
  return { ...d, versions: tidy([...old.filter((v) => v !== cur), now], id) }
}

/** Todos os decks com a lista atual guardada, sem passar do que cabe na conta. */
export function keepVersions(decks: Deck[], max = MAX_CHARS): Deck[] {
  const list = decks.map(trackVersion)
  let over = JSON.stringify(list).length - max
  if (over <= 0) return list
  const all = list.flatMap((d, i) => (d.versions ?? []).map((v) => ({ i, v, current: v.id === listId(d) })))
  // A atual sai por último: ela repete as cartas do deck, então só o placar se perde.
  all.sort((a, b) => Number(a.current) - Number(b.current) || leastUseful(a.v, b.v))
  const out = new Set<Version>()
  for (const { v } of all) {
    if (over <= 0) break
    out.add(v)
    over -= JSON.stringify(v).length
  }
  return list.map((d) => {
    const { versions, ...rest } = d
    const left = versions?.filter((v) => !out.has(v))
    return left?.length ? { ...rest, versions: left } : rest
  })
}

/** O mesmo deck em dois aparelhos: vale `d`, com as versões e os placares dos dois. */
export function joinVersions(d: Deck, other: Deck): Deck {
  const mine = trackVersion(d)
  const by = new Map((mine.versions ?? []).map((v) => [v.id, v]))
  for (const o of trackVersion(other).versions ?? []) {
    const v = by.get(o.id)
    if (!v) {
      by.set(o.id, o)
      continue
    }
    const res = { ...v.res }
    for (const [dev, t] of Object.entries(o.res ?? {})) res[dev] = res[dev] ? (res[dev].map((n, i) => Math.max(n, t[i])) as Tally) : t
    by.set(o.id, { ...v, at: Math.min(v.at, o.at), ...(Object.keys(res).length ? { res } : {}) })
  }
  return by.size ? { ...mine, versions: tidy([...by.values()], listId(mine)) } : mine
}

/** Soma uma partida na versão jogada. Dois decks com a mesma lista contam os dois. */
export function addResult(decks: Deck[], p: Played, device: string): Deck[] {
  if (!decks.some((d) => d.versions?.some((v) => v.id === p.list))) return decks
  const at = (p.kind === 'online' ? 0 : 2) + (p.won ? 0 : 1)
  return decks.map((d) =>
    d.versions?.some((v) => v.id === p.list)
      ? {
          ...d,
          versions: d.versions.map((v) => {
            if (v.id !== p.list) return v
            const t: Tally = [...(v.res?.[device] ?? ([0, 0, 0, 0] as Tally))]
            t[at] = Math.max(0, t[at] + p.n)
            return { ...v, res: { ...v.res, [device]: t } }
          }),
        }
      : d,
  )
}

/** Este navegador, só para separar os placares (não é o número usado na partida rápida). */
export function deviceId(): string {
  const KEY = 'mesa.dev'
  let id = localStorage.getItem(KEY)
  if (!id) {
    id = Math.random().toString(36).slice(2, 8)
    localStorage.setItem(KEY, id)
  }
  return id
}

export type Change = { id: string; n: number }
/** O que muda de uma lista para outra. */
export function diffLists(from: List, to: List): { leader: boolean; added: Change[]; removed: Change[] } {
  const a = counts(allCards(from))
  const b = counts(allCards(to))
  const added: Change[] = []
  const removed: Change[] = []
  for (const id of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const n = (b.get(id) ?? 0) - (a.get(id) ?? 0)
    if (n > 0) added.push({ id, n })
    else if (n < 0) removed.push({ id, n: -n })
  }
  return { leader: !defOfDeck(to).lead.inside && baseOf(from.leader ?? '') !== baseOf(to.leader ?? ''), added, removed }
}

/** Qual versão ganha mais, entre as que têm partidas suficientes. few: não há duas para comparar. */
export function bestVersion(list: Version[], kind: Kind): { state: 'few' } | { state: 'tie' | 'best'; ids: string[]; shaky: boolean } {
  const rows = list.map((v) => ({ id: v.id, ...score(v, kind) })).filter((r) => r.games >= MIN_GAMES)
  if (rows.length < 2) return { state: 'few' }
  const top = Math.max(...rows.map((r) => r.wins / r.games))
  const ids = rows.filter((r) => r.wins / r.games === top).map((r) => r.id)
  return { state: ids.length > 1 ? 'tie' : 'best', ids, shaky: rows.some((r) => r.games < 10) }
}
