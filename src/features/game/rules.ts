/**
 * Regras básicas do One Piece Card Game para o modo virtual.
 * Não executa efeitos de cartas (os jogadores resolvem na voz); confere deck, custo,
 * limite de personagens, ataque, bloqueio, counter, dano e vitória.
 */
import type { Card } from '../decks/cards'
import type { Deck } from '../decks/decks'
import type { VCard } from './virtual'

export const MAX_CHARS = 5
export const DECK_SIZE = 50
/** Modo selado: tamanho oficial do deck. */
export const SEALED_SIZE = 40
export const MAX_COPIES = 4
/** Cartas com "you may have any number of this card in your deck" (sem limite de cópias). */
export const ANY_NUMBER = new Set(['OP01-075', 'OP08-072', 'OP16-042', 'OP18-093'])
export const maxCopies = (id: string) => (ANY_NUMBER.has(id.split('_')[0]) ? 50 : MAX_COPIES)

/** Líderes que limitam o deck ("Under the rules of this game, you cannot include … / you can only include …"). O teste confere que a lista está completa. */
export const DECK_LIMITS: Record<string, { ok: (c: Card) => boolean; why: string }> = {
  'OP12-001': { ok: (c) => (c.cost ?? 0) < 5, why: 'cartas de custo 5 ou mais' },
  'OP13-079': { ok: (c) => c.category !== 'Event' || (c.cost ?? 0) < 2, why: 'Eventos de custo 2 ou mais' },
  'P-117': { ok: (c) => c.types.includes('East Blue'), why: 'cartas que não são do tipo East Blue' },
  'ST37-001': { ok: (c) => c.types.includes('Alabasta'), why: 'cartas que não são do tipo Alabasta' },
}

const base = (id: string) => id.split('_')[0]

export function validateDeck(d: Pick<Deck, 'leader' | 'cards' | 'sealed'>, byId: Map<string, Card>): string[] {
  const errs: string[] = []
  const leader = d.leader ? byId.get(d.leader) : undefined
  if (!leader) errs.push('Falta o líder.')
  else if (leader.category !== 'Leader') errs.push(`${leader.name} não é um líder.`)
  const total = Object.values(d.cards).reduce((a, b) => a + b, 0)
  const size = d.sealed ? SEALED_SIZE : DECK_SIZE
  if (total !== size) errs.push(`O deck tem ${total} cartas; precisa ter exatamente ${size}.`)
  const copies = new Map<string, number>()
  for (const [id, n] of Object.entries(d.cards)) copies.set(base(id), (copies.get(base(id)) ?? 0) + n)
  // Selado: sem limite de cópias e com cartas de qualquer cor.
  if (!d.sealed) for (const [id, n] of copies) if (n > maxCopies(id)) errs.push(`${byId.get(id)?.name ?? id} (${id}): ${n} cópias, máximo ${MAX_COPIES}.`)
  const limit = d.leader ? DECK_LIMITS[base(d.leader)] : undefined
  for (const id of Object.keys(d.cards)) {
    const c = byId.get(id)
    if (!c) continue
    if (limit && !limit.ok(c)) errs.push(`${c.name} (${id}): com este Líder o deck não pode ter ${limit.why}.`)
    if (c.category === 'Leader') errs.push(`${c.name} é líder e não pode ficar no deck.`)
    else if (!d.sealed && leader && !c.colors.some((col) => leader.colors.includes(col)))
      errs.push(`${c.name} (${id}) não tem a cor do líder (${leader.colors.join('/')}).`)
  }
  return errs
}

const kwCache = new Map<string, Map<string, boolean>>()
/** Palavras-chave lidas do texto do efeito, ex.: [Blocker], [Rush], [Double Attack], [Banish]. */
/** Só a palavra-chave própria da carta (no começo de uma frase); "gains [Rush]" com condição vem dos efeitos contínuos (VCard.ck). */
export const hasKeyword = (effect: string | null | undefined, kw: string) => {
  if (!effect) return false
  let seen = kwCache.get(kw)
  if (!seen) kwCache.set(kw, (seen = new Map()))
  const hit = seen.get(effect)
  if (hit != null) return hit
  const t = effect.replace(/\([^)]*\)/g, '')
  const k = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const r = new RegExp(`(?:^|(?<=[.\\]/]\\s*)|\\n)(?<!\\[(?:DON!! x\\d+|Your Turn|Opponent's Turn)\\]\\s*)\\[${k}\\]`, 'i').test(t)
  seen.set(effect, r)
  return r
}

/** Poder atual: base + bônus de efeitos (temporários e contínuos) + 1000 por DON!! anexado (só no turno do dono). */
export function powerOf(v: VCard, card: Card | undefined, ownersTurn: boolean) {
  return (card?.power ?? 0) + (v.boost ?? 0) + (v.lb ?? 0) + (v.bb ?? 0) + (v.cb ?? 0) + (ownersTurn ? (v.don ?? 0) * 1000 : 0)
}

/** Custo atual da carta em campo: custo impresso (ou com efeito contínuo) + mudanças de efeitos (−4 custo…), nunca abaixo de 0. */
export function costOf(v: { cm?: number; cc?: number } | null | undefined, base: number): number {
  return Math.max(0, base + (v?.cm ?? 0) + (v?.cc ?? 0))
}

/** A carta tem a etiqueta (marcador ou efeito), ex.: "Não ataca", "Unblockable"? */
export const hasTag = (v: VCard | null | undefined, t: string) => !!v?.tags?.some((x) => x.t && x.t.toLowerCase().split(' / ').includes(t.toLowerCase()))
/** Palavra-chave no texto da carta ou ganha por efeito/marcador. */
export const hasKw = (v: VCard | null | undefined, effect: string | null | undefined, kw: string, ...alias: string[]) =>
  hasKeyword(effect, kw) || hasTag(v, kw) || alias.some((a) => hasTag(v, a)) || !!v?.ck?.some((k) => k === kw || alias.includes(k))

export type AttackMsg = {
  attackerUid: string
  attackerId: string
  attackerName: string
  power: number
  target: { kind: 'leader' | 'char'; uid: string; id: string; name: string }
  doubleAttack: boolean
  banish: boolean
  unblockable?: boolean
  /** O atacante tem efeito [When Attacking] para resolver antes da defesa. */
  waitFx?: boolean
  /** Quem bloqueou (uid): o bloqueio já foi declarado e não muda mais. */
  blocker?: string
  /** O defensor espera o atacante resolver o que o bloqueio disparou. */
  waitBlock?: boolean
}

export type BattleResult = {
  text: string
  hit: boolean
  defeated: boolean
  /** Cartas de counter e eventos que o defensor usou (para mostrar ao atacante). */
  used?: { id: string; v: number; kind: 'counter' | 'event' }[]
  blockerId?: string
  blockerUid?: string
  defPower?: number
  atkPower?: number
}

/** Etiquetas de proibição que um efeito pôs no Líder ("You cannot play …", "This Leader cannot attack …"). */
const leaderTags = (s: { leader: VCard | null }) => (s.leader?.tags ?? []).map((x) => x.t ?? '').filter(Boolean)

/** Um efeito proíbe jogar esta carta da mão agora? Devolve o motivo para o jogador. */
export function playBan(s: { leader: VCard | null }, card: Card | undefined): string | null {
  if (!card) return null
  for (const t of leaderTags(s)) {
    if (t === 'Não joga cartas da mão neste turno') return 'Um efeito impede jogar cartas da mão neste turno.'
    const m = /^Não joga Personagens(?: de custo ≥ (\d+))? neste turno$/.exec(t)
    if (m && card.category === 'Character' && (!m[1] || (card.cost ?? 0) >= Number(m[1]))) return `Um efeito impede jogar Personagens${m[1] ? ` de custo ${m[1]} ou mais` : ''} neste turno.`
  }
  return null
}

/** Um efeito (etiqueta ou texto contínuo) impede esta carta de atacar? */
export const cantAttack = (c: VCard) => hasKw(c, null, 'Não ataca')
/** Etiqueta do OP08-043: a carta só ataca se o dono descartar 2 cartas da mão. */
export const ATK_COST = 'Só ataca descartando 2 da mão'

/** Um efeito proíbe este ataque? ("You cannot attack a Leader during this turn", "This Leader cannot attack … base cost N or less".) */
export function attackBan(s: { leader: VCard | null; hand?: VCard[]; lastTurnDone?: number }, attacker: VCard, kind: 'leader' | 'char', target: Card | undefined): string | null {
  if (cantAttack(attacker)) return 'Um efeito impede esta carta de atacar.'
  if (kind === 'leader' && attacker.ck?.includes('Não ataca o Líder no turno em que entra') && attacker.playedTurn != null && attacker.playedTurn === s.lastTurnDone) return 'Esta carta não pode atacar o Líder no turno em que entrou.'
  if (hasTag(attacker, ATK_COST) && s.hand && s.hand.length < 2) return 'Para atacar com esta carta, você precisa descartar 2 cartas da mão.'
  for (const t of leaderTags(s)) {
    if (t === 'Não ataca o Líder neste turno' && kind === 'leader') return 'Um efeito impede atacar o Líder neste turno.'
    const m = /^Não ataca Personagens de custo base ≤ (\d+)$/.exec(t)
    if (m && kind === 'char' && attacker.uid === s.leader?.uid && (target?.cost ?? 0) <= Number(m[1])) return `Seu Líder não pode atacar Personagens de custo base ${m[1]} ou menos neste turno.`
  }
  return null
}
