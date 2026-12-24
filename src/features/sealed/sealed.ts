/**
 * Modo selado: 6 boosters virtuais, um deck de 40 cartas só com o que saiu e um Líder à escolha. Sem tela.
 * Regras oficiais do formato (en.onepiece-cardgame.com, "Rules for Sealed"): 6 boosters, 40 cartas + 10 DON!!, cartas de qualquer
 * cor, sem limite de cópias e sem lista de banidas. O Líder não sai dos boosters: no evento ele é dado ou trazido pelo jogador.
 */
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import { setLabel, setOf } from '../decks/newCards.ts'
import { DECK_LIMITS, SEALED_SIZE } from '../game/rules.ts'

export const PACKS = 6
export const PACK_SIZE = 12

export type Built = { leader: string | null; cards: Record<string, number> }
export type SealedRun = Built & {
  /** Identifica a rodada no placar contra o robô. */
  id: string
  packId: string
  label: string
  packs: string[][]
  /** Quantos boosters o jogador já abriu. */
  opened: number
  /** Boosters do robô e, depois da primeira partida, o deck que ele montou. */
  foePacks: string[][]
  foe?: Built
}

const KEY = 'mesa.sealed.v1'
export function loadRun(): SealedRun | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SealedRun | null
    return r && Array.isArray(r.packs) && Array.isArray(r.foePacks) && r.cards ? r : null
  } catch {
    return null
  }
}
export function saveRun(r: SealedRun | null) {
  try {
    if (r) localStorage.setItem(KEY, JSON.stringify(r))
    else localStorage.removeItem(KEY)
  } catch {
    /* sem espaço: vale até fechar a página */
  }
}

export type BoosterSet = { packId: string; label: string; cards: Card[]; alts: Map<string, string[]> }

/** Coleções vendidas em booster (OP e EB), da mais nova para a mais antiga. Fica de fora a que ainda está entrando no catálogo. */
export function boosterSets(all: Card[]): BoosterSet[] {
  const by = new Map<string, Card[]>()
  for (const c of all) {
    if (!/^(OP|EB)\d/.test(c.id)) continue
    const l = by.get(c.packId)
    if (l) l.push(c)
    else by.set(c.packId, [c])
  }
  const out: BoosterSet[] = []
  for (const [packId, list] of by) {
    const cards = list.filter((c) => c.id === c.baseId)
    const n = (r: string) => cards.filter((c) => c.rarity === r).length
    if (n('Common') < 20 || n('Rare') < 10 || n('SuperRare') < 5 || !n('Leader')) continue
    // Um booster pode juntar duas coleções (OP-14 com EB-04): a de número OP dá o nome principal.
    const codes = [...new Set(cards.map((c) => setOf(c.id)))].sort((a, b) => b.localeCompare(a))
    const here = new Set(cards.map((c) => c.id))
    const alts = new Map<string, string[]>()
    for (const c of list) if (/_p\d+$/.test(c.id) && here.has(c.baseId)) alts.set(c.baseId, [...(alts.get(c.baseId) ?? []), c.id])
    out.push({ packId, label: codes.map(setLabel).join(' + '), cards, alts })
  }
  return out.sort((a, b) => Number(b.label.startsWith('OP')) - Number(a.label.startsWith('OP')) || b.label.localeCompare(a.label, undefined, { numeric: true }))
}

/**
 * Um booster de 12 cartas, da mais comum para a mais rara. A Bandai não publica as chances; estas são as médias relatadas por caixa
 * de 24: 8 super raras, 1 secreta, 12 Líderes e 2 artes alternativas. Coleção sem incomuns (EB) completa com comuns.
 */
export function openPack(set: BoosterSet, rnd: () => number = Math.random): string[] {
  const used = new Set<string>()
  const draw = (rarity: string): Card | undefined => {
    const from = set.cards.filter((c) => c.rarity === rarity && !used.has(c.id))
    const c = from[Math.floor(rnd() * from.length)]
    if (c) used.add(c.id)
    return c
  }
  const roll = rnd()
  const hit = (roll < 1 / 24 ? draw('SecretRare') : roll < 9 / 24 ? draw('SuperRare') : undefined) ?? draw('Rare')
  const top = [draw('Rare'), hit]
  if (rnd() < 0.5) top.unshift(draw('Leader'))
  const mid = [draw('Uncommon'), draw('Uncommon'), draw('Uncommon')]
  const rare = [...mid, ...top].filter((c) => c !== undefined)
  const commons: Card[] = []
  while (commons.length + rare.length < PACK_SIZE) {
    const c = draw('Common')
    if (!c) break
    commons.push(c)
  }
  const ids = [...commons, ...rare].map((c) => c.id)
  if (rnd() < 1 / 12) {
    const can = ids.flatMap((id, i) => (set.alts.has(id) ? [i] : []))
    const i = can[Math.floor(rnd() * can.length)]
    if (i !== undefined) {
      const alts = set.alts.get(ids[i])!
      ids[i] = alts[Math.floor(rnd() * alts.length)]
    }
  }
  return ids
}

export function newRun(set: BoosterSet, now: number, rnd: () => number = Math.random): SealedRun {
  const six = () => Array.from({ length: PACKS }, () => openPack(set, rnd))
  return { id: `s${now.toString(36)}`, packId: set.packId, label: set.label, packs: six(), opened: 0, leader: null, cards: {}, foePacks: six() }
}

/** Cartas que podem ir para o deck (sem os Líderes), com quantas saíram de cada uma. */
export function poolOf(packs: string[][], byId: Map<string, Card>): Map<string, number> {
  const m = new Map<string, number>()
  for (const id of packs.flat()) if (byId.has(id) && byId.get(id)!.category !== 'Leader') m.set(id, (m.get(id) ?? 0) + 1)
  return m
}

const RARE: Record<string, number> = { Uncommon: 0.4, Rare: 0.8, SuperRare: 2, SecretRare: 2.5 }
/** Efeito que pede um Líder de tal tipo ou nome, e este não é. */
function wrongLeader(c: Card, leader: Card): boolean {
  const m = /\bif your leader\b([^.:,]*)/i.exec(c.effect ?? '')
  const names = m && [...m[1].matchAll(/[{["“]([^}\]"”]+)[}\]"”]/g)].map((x) => x[1])
  return !!names?.length && !names.some((n) => leader.name === n || leader.types.some((t) => t.includes(n)))
}

/** Quanto a carta costuma render num deck selado: corpo pelo custo, counter, palavras-chave e raridade. */
export function rate(c: Card, leader: Card): number {
  const kw = (k: string) => c.keywords?.includes(k) ?? false
  let s = RARE[c.rarity] ?? 0
  if (c.category === 'Character') {
    s += Math.max(-2, (c.power ?? 0) / 1000 - (c.cost ?? 0)) * 0.8 + (c.counter ?? 0) / 1000
    if (kw('Blocker')) s += 1.2
    if (kw('Rush')) s += 1
    if (kw('Double Attack')) s += 0.6
    if (kw('On Play')) s += 0.5
  } else s += c.category === 'Event' ? (kw('Counter') ? 0.8 : 0) : -0.5
  if (wrongLeader(c, leader)) s -= 1.5
  if (c.types.some((t) => leader.types.includes(t))) s += 0.3
  return s
}

/** Quantas cartas de cada faixa de custo: até 2, 3 e 4, 5 e 6, 7 ou mais. */
const CURVE = [12, 14, 9, 5]
const band = (cost: number) => (cost <= 2 ? 0 : cost <= 4 ? 1 : cost <= 6 ? 2 : 3)
const MAX_OTHER = 7

/** Monta as 40 cartas sozinho: as melhores de cada faixa de custo, com poucos Eventos e Estágios; o que faltar vem das melhores que sobraram. */
export function autoBuild(pool: Map<string, number>, leader: Card, byId: Map<string, Card>): { cards: Record<string, number>; score: number } {
  const limit = DECK_LIMITS[leader.baseId]
  const all = [...pool]
    .flatMap(([id, n]) => {
      const c = byId.get(id)
      return c && (!limit || limit.ok(c)) ? Array.from({ length: n }, () => ({ c, s: rate(c, leader) })) : []
    })
    .sort((a, b) => b.s - a.s || a.c.id.localeCompare(b.c.id))
  const cards: Record<string, number> = {}
  const room = CURVE.slice()
  let other = 0, size = 0, score = 0
  const take = (x: { c: Card; s: number }) => {
    cards[x.c.id] = (cards[x.c.id] ?? 0) + 1
    size++
    score += x.s
  }
  const rest = all.filter((x) => {
    const b = band(x.c.cost ?? 0), extra = x.c.category !== 'Character'
    if (size >= SEALED_SIZE || !room[b] || (extra && other >= MAX_OTHER)) return true
    room[b]--
    if (extra) other++
    take(x)
    return false
  })
  for (const x of rest) if (size < SEALED_SIZE) take(x)
  return { cards, score }
}

/** Todos os Líderes, um por carta: primeiro os da coleção aberta, depois os das outras, da mais nova para a mais antiga. */
export function leadersFor(all: Card[], packId: string): Card[] {
  return all
    .filter((c) => c.category === 'Leader' && c.id === c.baseId)
    .sort((a, b) => Number(b.packId === packId) - Number(a.packId === packId) || Number(b.id.startsWith('OP')) - Number(a.id.startsWith('OP')) || setOf(b.id).localeCompare(setOf(a.id)) || a.id.localeCompare(b.id))
}

/** O robô escolhe um dos dois Líderes que mais combinam com o que saiu para ele. */
export function buildFoe(packs: string[][], leaders: Card[], byId: Map<string, Card>, rnd: () => number = Math.random): Built {
  const pool = poolOf(packs, byId)
  const best = leaders
    .map((l) => ({ l, ...autoBuild(pool, l, byId) }))
    .filter((x) => Object.values(x.cards).reduce((a, b) => a + b, 0) === SEALED_SIZE)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
  const x = best[Math.floor(rnd() * best.length)]
  return { leader: x?.l.id ?? null, cards: x?.cards ?? {} }
}

export const toDeck = (b: Built, name: string): Deck => ({ name, leader: b.leader, cards: b.cards, updated: 0, sealed: true })
/** O deck da rodada, quando já dá para jogar com ele (Líder e 40 cartas). */
export function runDeck(r: SealedRun | null): Deck | null {
  if (!r?.leader || Object.values(r.cards).reduce((a, b) => a + b, 0) !== SEALED_SIZE) return null
  return toDeck(r, `Selado ${r.label}`)
}
