/**
 * Jogar de novo a partir de um turno: monta a mesa inteira a partir do quadro do replay em que o turno começou.
 * O que o replay não sabe (cartas escondidas) é completado, e `known` diz à tela o que é real e o que foi completado.
 */
import { createContext } from 'react'
import { baseOf } from '../decks/collection'
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import { listId } from '../decks/versions'
import type { BotLevel } from '../../../shared/goals'
import { turnsOf, type Who } from './analysis'
import { hasDon, type Frame } from './frames'
import type { Match } from './history'
import { shuffle, uid, expireTags, type PublicBoard, type VCard, type VState } from './virtual'

/** Mesa pronta para o SoloPractice: [eu, robô]. */
export type FromStart = { p: [VState, VState]; active: 0 | 1; turn: number; level: BotLevel }
/** O App oferece onde dá para começar uma partida; nulo esconde o botão (sala online, torneio). */
export const PlayFrom = createContext<{ decks: Deck[]; start: (s: FromStart) => void } | null>(null)

/**
 * exact: cartas e ordem guardadas com a partida. list: a lista certa, em outra ordem.
 * name: o deck com o mesmo nome e Líder. guess: uma lista comum desse Líder.
 */
export type DeckKnown = 'exact' | 'list' | 'name' | 'guess'
/** hand: quantas cartas da mão são certas; later: quantas foram postas por terem aparecido logo depois. */
export type SideKnown = { deck: DeckKnown; hand: number; later: number; of: number }
export type TurnPoint = { t: number; who: Who; /** Quadro do começo do turno, com compra e DON!! já feitos. */ i: number }

/** Turnos de onde dá para jogar. */
export function turnPoints(m: Match): TurnPoint[] {
  const out: TurnPoint[] = []
  let prev: { last: { a: PublicBoard; b: PublicBoard } } | undefined
  for (const s of turnsOf(m.frames)) {
    // Partida longa perde os primeiros quadros: o turno cortado no meio fica de fora.
    if (prev || s.t === 1) out.push({ t: s.t, who: s.who, i: refreshed(m.frames, s, prev?.last[s.who]) })
    prev = s
  }
  return out
}
/** Online, a virada chega em partes: o turno começa no quadro em que quem joga já comprou e recebeu DON!!. */
function refreshed(frames: Frame[], s: { who: Who; from: number; to: number }, before: PublicBoard | undefined): number {
  let first = -1
  for (let i = s.from; i <= s.to; i++) {
    const { a, b } = frames[i]
    if (!a || !b) continue
    if (first < 0) first = i
    const now = s.who === 'a' ? a : b
    if (before ? now.deckCount < before.deckCount || now.donDeck < before.donDeck : hasDon(now)) return i
  }
  return first
}

const count = (ids: string[]) => {
  const n = new Map<string, number>()
  for (const id of ids) n.set(baseOf(id), (n.get(baseOf(id)) ?? 0) + 1)
  return n
}
const unpack = (cards: Record<string, number>) => Object.entries(cards).flatMap(([id, n]) => Array<string>(n).fill(id))
/** Tira de `list` uma cópia de cada carta de `out`. */
function minus(list: string[], out: string[]): string[] {
  const n = count(out)
  return list.filter((id) => {
    const k = n.get(baseOf(id)) ?? 0
    if (k) n.set(baseOf(id), k - 1)
    return !k
  })
}

type Ctx = { decks: Deck[]; /** Lista mais usada com o Líder. */ meta: (leader: string) => string[]; byId: Map<string, Card> }

/** A lista do deck daquele lado: a que foi jogada, se ainda existe; senão, a mais parecida. */
function listOf(m: Match, who: Who, b: PublicBoard, seen: string[], x: Ctx): { ids: string[]; known: DeckKnown } {
  const lead = baseOf(b.leader?.id ?? '')
  const played = who === 'a' ? m.me.list : undefined
  if (played)
    for (const d of x.decks) {
      const v = listId(d) === played ? d : d.versions?.find((y) => y.id === played)
      if (v) return { ids: unpack(v.cards), known: 'list' }
    }
  const same = x.decks.filter((d) => baseOf(d.leader ?? '') === lead)
  const miss = (ids: string[]) => minus(seen, ids).length
  const named = same.find((d) => d.name === b.deckName)
  if (named && !miss(unpack(named.cards))) return { ids: unpack(named.cards), known: 'name' }
  const all = [x.meta(lead), ...same.map((d) => unpack(d.cards))].filter((l) => l.length)
  return { ids: all.sort((p, q) => miss(p) - miss(q))[0] ?? [], known: 'guess' }
}

function side(m: Match, who: Who, at: TurnPoint, x: Ctx, remix: boolean): { st: VState; known: SideKnown } {
  const f = m.frames[at.i]
  const b = f[who]!
  const card = (id: string): VCard => ({ uid: uid(), id })
  const field = [...b.chars, ...(b.stage ? [b.stage] : []), ...b.trash]
  let hand: string[]
  let life: string[]
  let deck: string[]
  const known: SideKnown = { deck: 'exact', hand: b.handCount, later: 0, of: b.handCount }
  const hid = f.x?.[who]
  if (hid && hid.h.length === b.handCount && hid.l.length === b.lifeCount && hid.d.length === b.deckCount) {
    hand = hid.h
    life = hid.l
    deck = remix ? shuffle(hid.d) : hid.d
  } else {
    // Cartas que estavam escondidas neste momento e apareceram depois.
    const here = new Set([b.leader, ...field].map((c) => c?.uid))
    const later = new Map<string, { id: string; t: number }>()
    for (const fr of m.frames.slice(at.i + 1)) for (const c of [...(fr[who]?.chars ?? []), fr[who]?.stage, ...(fr[who]?.trash ?? [])]) if (c && !here.has(c.uid) && !later.has(c.uid)) later.set(c.uid, { id: c.id, t: fr.t })
    const mine = who === 'a' && f.h.length === b.handCount ? f.h : null
    const up = (b.lifeUp ?? []).filter((id): id is string => !!id)
    const sure = [...(mine ?? []), ...up]
    const shown = field.map((c) => c.id)
    const next = [...later.values()]
    // Uma carta que apareceu depois pode ser uma das que já estão na mão ou na vida virada.
    const soon = minus(next.filter((c) => c.t <= at.t + 3).map((c) => c.id), sure)
    const rest = minus(minus(next.map((c) => c.id), sure), soon)
    const l = listOf(m, who, b, [...shown, ...sure, ...soon, ...rest], x)
    known.deck = l.known
    const early = mine ? [] : soon.slice(0, b.handCount)
    const need = b.handCount + b.lifeCount + b.deckCount - sure.length - early.length
    const sureLater = [...soon.slice(early.length), ...rest].slice(0, Math.max(0, need))
    const spare = shuffle(minus(l.ids, [...shown, ...sure, ...early, ...sureLater]))
    const pool = shuffle([...sureLater, ...spare.slice(0, Math.max(0, need - sureLater.length))])
    // Lista curta ou nenhuma: repete o que já apareceu e, por último, Personagens da cor do Líder.
    const colors = x.byId.get(b.leader?.id ?? '')?.colors ?? []
    const extra = pool.length < need ? shuffle([...new Set([...l.ids, ...shown, ...sure])]) : []
    const fill = extra.length || pool.length >= need ? extra : [...x.byId.values()].filter((c) => c.id === c.baseId && c.category === 'Character' && c.colors.some((k) => colors.includes(k))).map((c) => c.id)
    for (let i = 0; pool.length < need && fill.length; i++) pool.push(fill[i % fill.length])
    hand = mine ?? [...early, ...pool.splice(0, b.handCount - early.length)]
    life = Array.from({ length: b.lifeCount }, (_, i) => b.lifeUp?.[i] ?? pool.pop()!)
    deck = pool
    known.hand = mine ? mine.length : 0
    known.later = early.length
  }
  const calm = <T extends VCard | null>(c: T): T => (c?.boost ? { ...c, boost: 0 } : c)
  const st: VState = {
    evs: b.evs ?? [],
    deckName: b.deckName,
    leader: calm(b.leader),
    chars: b.chars.map(calm),
    stage: calm(b.stage),
    life: life.map((id, i) => ({ ...card(id), ...(b.lifeUp?.[i] ? { up: true } : {}) })),
    hand: hand.map(card),
    deck: deck.map(card),
    trash: b.trash,
    donDeck: b.donDeck,
    donActive: b.donActive,
    donRested: b.donRested,
    mulliganUsed: true,
    started: true,
    lastTurnDone: who === at.who ? at.t : at.t - 1,
  }
  return { st: expireTags(st, at.t), known }
}

/** A mesa no começo do turno. remix: embaralha o que falta comprar (senão, as compras são as mesmas da partida). */
export function startFrom(m: Match, at: TurnPoint, level: BotLevel, x: Ctx, remix = false): { start: FromStart; known: [SideKnown, SideKnown] } {
  const a = side(m, 'a', at, x, remix)
  const b = side(m, 'b', at, x, remix)
  return { start: { p: [a.st, b.st], active: at.who === 'a' ? 0 : 1, turn: at.t, level }, known: [a.known, b.known] }
}
