/** Partida com deck virtual. Sem checar regras: só move cartas e automatiza as fases do turno. */
import { donDeckSize } from './handCounter'
import { listId } from '../decks/versions'
import type { Deck } from '../decks/decks'

/** playedTurn: turno em que entrou em campo; boost: bônus de poder de efeitos até o fim do turno. */
/** tags: etiquetas de texto ou fichas coloridas postas na carta (marcadores); cnt: contador. */
/** fx: turno em que um efeito pôs a etiqueta (some 2 turnos depois). */
/** up: carta da vida virada para cima (o oponente vê). */
/** cm: mudança de custo por efeito (−4 custo…), vale até o fim do turno cmUntil. */
/** lb: poder que dura mais de um turno ("until the end of your opponent's next turn"), até o turno lbUntil. opt: turno em que usou o efeito [Once Per Turn]. */
/** bb: poder que vale só nesta batalha. bt: turno em que batalhou com um Personagem do oponente. */
/** b (etiqueta): vale só nesta batalha. */
export type CardTag = { t?: string; c?: string; fx?: number; b?: true }
export type VCard = { uid: string; id: string; rested?: boolean; don?: number; playedTurn?: number; boost?: number; tags?: CardTag[]; cnt?: number; cb?: number; cm?: number; cmUntil?: number; cc?: number; ck?: string[]; lb?: number; lbUntil?: number; bb?: number; bt?: number; opt?: number; ropt?: number; up?: boolean }

/** Efeito contínuo que um jogador aplica nos Personagens do outro ("give all of your opponent's Characters −1 cost"). */
export type Aura = {
  power: number
  cost: number
  /** "all Characters with a cost of 3 or 4 cannot attack" (P-084): descrição das cartas, dos dois lados. */
  noAtk?: string[]
  /** "all Characters with a cost of 5 or less do not become active in your and your opponent's Refresh Phases" (OP05-040). */
  noRefresh?: number
}

/**
 * Registro do que efeitos e batalhas fizeram com as cartas de um jogador, para as reações saberem a causa
 * ("is K.O.'d by your opponent's effect" ≠ mandar para o lixo, trocar com o campo cheio ou pagar um custo).
 * by é do ponto de vista do DONO da carta: mine = efeito dele, opp = efeito do oponente.
 */
export type CardEv = {
  n: number
  op: 'ko' | 'bounce' | 'bottom' | 'trash' | 'toLife' | 'rest' | 'handTrash' | 'play' | 'event' | 'trigger' | 'draw' | 'don'
  by: 'mine' | 'opp' | 'battle'
  uid: string
  id: string
  /** Carta que causou (id de catálogo). */
  src?: string
}

export type VState = {
  aura?: Aura
  /** Últimos acontecimentos (até 12). Ausente em partidas salvas por versões antigas. */
  evs?: CardEv[]
  deckName: string
  /** A lista jogada (`listId`). Ausente em partidas salvas por versões antigas. */
  list?: string
  leader: VCard | null
  chars: VCard[]
  stage: VCard | null
  life: VCard[]
  hand: VCard[]
  deck: VCard[]
  trash: VCard[]
  donDeck: number
  donActive: number
  donRested: number
  mulliganUsed: boolean
  started: boolean
  lastTurnDone: number
  /** Joga um turno extra quando passar o turno (Luffy OP05-119). */
  extraTurn?: boolean
  /** Seus [On Play] ficam negados até o fim deste turno (efeito do oponente, Teach). */
  noOnPlay?: number
  /** Deck do modo selado. */
  sealed?: true
  /** Último turno meu (lastTurnDone) em que um efeito descartou carta da minha mão (custo do ST33-004). */
  discardTurn?: number
}

/** O que o oponente pode ver. */
export type PublicBoard = {
  deckName: string
  leader: VCard | null
  chars: VCard[]
  stage: VCard | null
  trash: VCard[]
  lifeCount: number
  handCount: number
  deckCount: number
  donDeck: number
  donActive: number
  donRested: number
  /** Deck do modo selado: a partida fica fora das contas por Líder. */
  sealed?: true
  revealed: VCard | null
  /** Vida de baixo para cima: id da carta se estiver virada para cima, null se virada para baixo (só quando há alguma para cima). */
  lifeUp?: (string | null)[]
  /** Já decidiu a mão (manteve ou fez mulligan). */
  started?: boolean
  aura?: Aura
  evs?: CardEv[]
}

let uidN = 0
export const uid = () => `c${Date.now().toString(36)}${(uidN++).toString(36)}`

export function shuffle<T>(a: T[]): T[] {
  const r = a.slice()
  const rnd = new Uint32Array(r.length)
  crypto.getRandomValues(rnd)
  for (let i = r.length - 1; i > 0; i--) {
    const j = rnd[i] % (i + 1)
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

export function newGame(deck: Deck): VState {
  const cards: VCard[] = []
  for (const [id, n] of Object.entries(deck.cards)) for (let i = 0; i < n; i++) cards.push({ uid: uid(), id })
  const shuffled = shuffle(cards)
  const hand = shuffled.slice(0, 5)
  const rest = shuffled.slice(5)
  return {
    evs: [],
    deckName: deck.name,
    list: listId(deck),
    ...(deck.sealed ? { sealed: true as const } : {}),
    leader: deck.leader ? { uid: uid(), id: deck.leader } : null,
    chars: [],
    stage: null,
    life: [],
    hand,
    deck: rest,
    trash: [],
    donDeck: donDeckSize(deck.leader),
    donActive: 0,
    donRested: 0,
    mulliganUsed: false,
    started: false,
    lastTurnDone: 0,
  }
}

export function mulligan(s: VState): VState {
  const all = shuffle([...s.deck, ...s.hand])
  return { ...s, hand: all.slice(0, 5), deck: all.slice(5), mulliganUsed: true }
}

/** Fecha a mão inicial e coloca as vidas (do topo do deck). */
export function startGame(s: VState, life: number): VState {
  const lifeCards = s.deck.slice(0, life)
  return { ...s, life: lifeCards.reverse(), deck: s.deck.slice(life), started: true }
}

export function draw(s: VState, n = 1): VState {
  const take = s.deck.slice(0, n)
  return { ...s, hand: [...s.hand, ...take], deck: s.deck.slice(n) }
}

/** Fases automáticas do início do turno: desvirar, comprar, DON!!. noUntap: cartas que um efeito contínuo não deixa desvirar; donToLeader: OP13-003. */
export function startTurn(s: VState, opts: { first: boolean; turn: number; noUntap?: string[]; donToLeader?: boolean }): VState {
  let attached = 0
  const untap = (c: VCard | null) => {
    if (!c) return c
    attached += c.don ?? 0
    // Efeito "will not become active in the next Refresh Phase": continua descansada.
    const hold = !!c.rested && (!!c.tags?.some((t) => t.t === 'Não desvira') || !!opts.noUntap?.includes(c.uid))
    return { ...c, rested: hold, don: 0, tags: hold ? c.tags?.filter((t) => t.t !== 'Não desvira') : c.tags }
  }
  // "Up to N of your opponent's rested DON!! cards will not become active" (OP10-033): etiqueta no Líder.
  const holdTag = s.leader?.tags?.find((t) => t.t?.startsWith('DON!! não desviram: '))
  const donHold = Math.min(s.donRested, holdTag ? Number(holdTag.t!.slice('DON!! não desviram: '.length)) || 0 : 0)
  const leader0 = holdTag && s.leader ? { ...s.leader, tags: s.leader.tags!.filter((t) => t !== holdTag) } : s.leader
  let n: VState = {
    ...s,
    leader: untap(leader0),
    stage: untap(s.stage),
    chars: s.chars.map((c) => untap(c)!),
    donActive: s.donActive + s.donRested - donHold,
    donRested: donHold,
    lastTurnDone: opts.turn,
  }
  n.donActive += attached
  if (!opts.first) n = draw(n, 1)
  const add = Math.min(n.donDeck, opts.first ? 1 : 2)
  n.donDeck -= add
  // "If you have any DON!! cards on your field, 1 DON!! card placed during your DON!! Phase is given to your Leader."
  const toLeader = opts.donToLeader && add > 0 && n.leader && n.donActive + n.donRested > 0 ? 1 : 0
  n.donActive += add - toLeader
  if (toLeader) n.leader = { ...n.leader!, don: 1 }
  return n
}

/** Jogador de deck virtual que ainda não embaralhou: o oponente já vê o tabuleiro digital (vazio). */
export function emptyBoard(deckName = 'Escolhendo o deck…'): PublicBoard {
  return { deckName, leader: null, chars: [], stage: null, trash: [], lifeCount: 0, handCount: 0, deckCount: 0, donDeck: 10, donActive: 0, donRested: 0, revealed: null, started: false }
}

export function toPublic(s: VState, revealed: VCard | null = null): PublicBoard {
  return {
    deckName: s.deckName,
    ...(s.sealed ? { sealed: true as const } : {}),
    leader: s.leader,
    chars: s.chars,
    stage: s.stage,
    trash: s.trash,
    lifeCount: s.life.length,
    ...(s.life.some((c) => c.up) ? { lifeUp: s.life.map((c) => (c.up ? c.id : null)) } : {}),
    handCount: s.hand.length,
    deckCount: s.deck.length,
    donDeck: s.donDeck,
    donActive: s.donActive,
    donRested: s.donRested,
    revealed,
    started: s.started,
    aura: s.aura,
    // A carta descartada da mão fica no lixo (pública); o resto do registro também é público.
    ...(s.evs ? { evs: s.evs } : {}),
  }
}

export type Zone = 'hand' | 'chars' | 'stage' | 'trash' | 'deckTop' | 'deckBottom' | 'life' | 'leader'

/** Tira a carta de onde estiver. */
export function take(s: VState, uidv: string): [VState, VCard | null] {
  let found: VCard | null = null
  const pick = (arr: VCard[]) =>
    arr.filter((c) => {
      if (c.uid === uidv) {
        found = c
        return false
      }
      return true
    })
  const n: VState = {
    ...s,
    hand: pick(s.hand),
    chars: pick(s.chars),
    trash: pick(s.trash),
    deck: pick(s.deck),
    life: pick(s.life),
  }
  if (s.stage?.uid === uidv) {
    found = s.stage
    n.stage = null
  }
  // DON!! anexado volta para a área de custo descansado.
  if (found && (found as VCard).don) n.donRested += (found as VCard).don!
  return [n, found]
}

export function moveTo(s: VState, uidv: string, zone: Zone): VState {
  const [n, c0] = take(s, uidv)
  if (!c0) return s
  const c: VCard = { uid: c0.uid, id: c0.id, don: 0, rested: zone === 'chars' || zone === 'stage' ? false : undefined }
  switch (zone) {
    case 'hand':
      return { ...n, hand: [...n.hand, { uid: c.uid, id: c.id }] }
    case 'chars':
      return { ...n, chars: [...n.chars, c] }
    case 'stage':
      return { ...n, stage: c, trash: n.stage ? [...n.trash, n.stage] : n.trash }
    case 'trash':
      return { ...n, trash: [...n.trash, { uid: c.uid, id: c.id }] }
    case 'deckTop':
      return { ...n, deck: [{ uid: c.uid, id: c.id }, ...n.deck] }
    case 'deckBottom':
      return { ...n, deck: [...n.deck, { uid: c.uid, id: c.id }] }
    case 'life':
      return { ...n, life: [...n.life, { uid: c.uid, id: c.id }] }
    default:
      return s
  }
}

/** Anota um acontecimento com uma carta. */
export function noteEv(s: VState, e: Omit<CardEv, 'n'>): VState {
  const old = s.evs ?? []
  return { ...s, evs: [...old.slice(-11), { ...e, n: (old.at(-1)?.n ?? 0) + 1 }] }
}
/** Acontecimentos novos entre dois estados. null = versão antiga, sem registro. */
export function newEvs(prev: { evs?: CardEv[] } | null, next: { evs?: CardEv[] }): CardEv[] | null {
  if (!next.evs) return null
  const last = prev?.evs?.at(-1)?.n ?? 0
  return next.evs.filter((e) => e.n > last)
}
export const LEAVE_ZONE = { ko: 'trash', trash: 'trash', bounce: 'hand', bottom: 'deckBottom', toLife: 'life' } as const
/** Uma carta do campo sai por efeito ou batalha: move e anota a causa. */
export function leaveField(s: VState, uidv: string, op: keyof typeof LEAVE_ZONE, by: CardEv['by'], src?: string): VState {
  const c = [s.stage, ...s.chars].find((x) => x?.uid === uidv)
  const n = moveTo(s, uidv, LEAVE_ZONE[op])
  return c ? noteEv(n, { op, by, uid: c.uid, id: c.id, ...(src ? { src } : {}) }) : n
}
/** Efeito descansa uma carta (só conta se ela estava ativa). */
export function restByFx(s: VState, uidv: string, by: CardEv['by'], src?: string): VState {
  const c = [s.leader, s.stage, ...s.chars].find((x) => x?.uid === uidv)
  if (!c || c.rested) return s
  return noteEv(mapCard(s, uidv, (x) => ({ ...x, rested: true })), { op: 'rest', by, uid: c.uid, id: c.id, ...(src ? { src } : {}) })
}
/** Efeito descarta uma carta da mão. */
export function discardByFx(s: VState, uidv: string, by: CardEv['by'], src?: string): VState {
  const c = s.hand.find((x) => x.uid === uidv)
  return c ? noteEv({ ...moveTo(s, uidv, 'trash'), discardTurn: s.lastTurnDone }, { op: 'handTrash', by, uid: c.uid, id: c.id, ...(src ? { src } : {}) }) : s
}

export function mapCard(s: VState, uidv: string, f: (c: VCard) => VCard): VState {
  const m = (c: VCard | null) => (c && c.uid === uidv ? f(c) : c)
  return { ...s, leader: m(s.leader), stage: m(s.stage), chars: s.chars.map((c) => m(c)!) }
}

export function attachDon(s: VState, uidv: string): VState {
  if (s.donActive <= 0) return s
  return { ...mapCard(s, uidv, (c) => ({ ...c, don: (c.don ?? 0) + 1 })), donActive: s.donActive - 1 }
}

/** Tomar dano: a carta de cima da vida vai para a mão. */
export function takeLife(s: VState): VState {
  if (!s.life.length) return s
  const top = s.life[s.life.length - 1]
  return { ...s, life: s.life.slice(0, -1), hand: [...s.hand, { uid: top.uid, id: top.id }] }
}

/** Vira uma carta da vida para cima ou para baixo. */
export function setLifeUp(s: VState, uidv: string, up: boolean): VState {
  return { ...s, life: s.life.map((c) => (c.uid === uidv ? { uid: c.uid, id: c.id, ...(up ? { up: true } : {}) } : c)) }
}

/**
 * Vira n cartas da vida a partir do topo (as primeiras que ainda estão do outro lado), ou todas.
 * Devolve o estado e quantas cartas viraram.
 */
export function flipLife(s: VState, up: boolean, n: number | 'all'): [VState, number] {
  let left = n === 'all' ? s.life.length : n
  let k = 0
  const life = [...s.life]
  for (let i = life.length - 1; i >= 0 && left > 0; i--) {
    if (!!life[i].up === up) continue
    life[i] = { uid: life[i].uid, id: life[i].id, ...(up ? { up: true } : {}) }
    left--
    k++
  }
  return [{ ...s, life }, k]
}

/** Carta da mão que fica embaixo do topo do deck: depois de comprar 1, ela é a carta do topo ("Draw 1 card and place the revealed card at the top"). */
export const placeUnder = (s: VState, c: VCard): VState => ({ ...s, hand: s.hand.filter((h) => h.uid !== c.uid), deck: [...s.deck.slice(0, 1), { uid: c.uid, id: c.id }, ...s.deck.slice(1)] })

/** Marcador da caixa lateral aplicado a uma carta digital: poder muda o valor, texto e fichas viram etiqueta. */
export type CardMod = { kind: 'power' | 'count' | 'label' | 'chip' | 'cost'; value?: number; text?: string; color?: string; fx?: number; until?: number; battle?: boolean }
export function applyMod(s: VState, uidv: string, m: CardMod): VState {
  return mapCard(s, uidv, (c) => {
    if (m.kind === 'power' && m.battle) return { ...c, bb: (c.bb ?? 0) + (m.value ?? 0) }
    if (m.kind === 'power' && m.until != null) return { ...c, lb: (c.lb ?? 0) + (m.value ?? 0), lbUntil: Math.max(c.lbUntil ?? 0, m.until) }
    if (m.kind === 'power') return { ...c, boost: (c.boost ?? 0) + (m.value ?? 0) }
    if (m.kind === 'count') return { ...c, cnt: (c.cnt ?? 0) + 1 }
    if (m.kind === 'cost') return { ...c, cm: (c.cm ?? 0) + (m.value ?? 0), cmUntil: Math.max(c.cmUntil ?? 0, m.fx ?? 0) }
    if (m.kind === 'chip') return { ...c, tags: [...(c.tags ?? []), { c: m.color }] }
    return { ...c, tags: [...(c.tags ?? []), { t: m.text, ...(m.fx != null ? { fx: m.fx } : {}), ...(m.battle ? { b: true as const } : {}) }] }
  })
}
/** Tira a etiqueta i (ou, com i = -1, diminui o contador). */
export function removeTag(s: VState, uidv: string, i: number): VState {
  return mapCard(s, uidv, (c) => (i < 0 ? { ...c, cnt: Math.max(0, (c.cnt ?? 0) - 1) } : { ...c, tags: (c.tags ?? []).filter((_, k) => k !== i) }))
}
/** Fim da batalha: some o que valia só "during this battle". */
export function endBattle(s: VState): VState {
  const f = <T extends VCard | null>(c: T): T => {
    if (!c || (!c.bb && !c.tags?.some((t) => t.b))) return c
    const n = { ...c, tags: c.tags?.filter((t) => !t.b) }
    delete n.bb
    return n
  }
  const n = { ...s, leader: f(s.leader), stage: f(s.stage), chars: s.chars.map(f) }
  return n.leader === s.leader && n.stage === s.stage && n.chars.every((c, i) => c === s.chars[i]) ? s : n
}
/** Etiquetas postas por efeitos expiram: "neste turno" e "até o fim do próximo turno do oponente". */
export function expireTags(s0: VState, turn: number): VState {
  const s = endBattle(s0)
  let changed = false
  const f = (c: VCard | null) => {
    if (!c) return c
    const oldTags = !!c.tags?.some((t) => t.fx != null && turn >= t.fx + 2)
    const oldCost = c.cm != null && turn > (c.cmUntil ?? 0)
    const oldLb = c.lb != null && turn > (c.lbUntil ?? 0)
    if (!oldTags && !oldCost && !oldLb) return c
    changed = true
    const n = { ...c }
    if (oldTags) n.tags = c.tags!.filter((t) => t.fx == null || turn < t.fx + 2)
    if (oldCost) {
      delete n.cm
      delete n.cmUntil
    }
    if (oldLb) {
      delete n.lb
      delete n.lbUntil
    }
    return n
  }
  const n = { ...s, leader: f(s.leader), stage: f(s.stage), chars: s.chars.map((c) => f(c)!) }
  return changed ? n : s
}
export function findField(s: VState, uidv: string): VCard | null {
  return [s.leader, s.stage, ...s.chars].find((c) => c?.uid === uidv) ?? null
}
