/**
 * Efeitos de reação: frases "When …, …" que valem o tempo todo ("When a DON!! card on your field is returned
 * to your DON!! deck, K.O. …", "When this Character becomes rested, draw 1 card", "When your opponent activates an Event, …").
 * O app percebe o acontecimento (comparando o tabuleiro antes e depois, ou no ataque/dano/[Trigger]) e abre o efeito.
 */
import type { Card } from '../decks/cards'
import { contSentences } from './contFx'
import { parseActions, type Segment } from './effects'
import type { Prompt } from './effectRun'
import type { PublicBoard, VCard, VState } from './virtual'

/** O que aconteceu, do ponto de vista de um jogador ("mine" = comigo, "opp" = com o oponente). */
export type RxEvent =
  | { kind: 'donReturned'; n: number }
  | { kind: 'donGiven' }
  | { kind: 'rested'; uid: string }
  /** byKo false = saiu do campo para o lixo sem ser K.O. (descartado por efeito, trocado com o campo cheio…). */
  | { kind: 'ko'; side: 'mine' | 'opp'; uid: string; id: string; byKo?: boolean }
  | { kind: 'event'; side: 'mine' | 'opp' }
  | { kind: 'blocker'; side: 'opp' }
  | { kind: 'handTrash' }
  | { kind: 'damage'; side: 'mine' | 'opp'; attackerUid?: string }
  | { kind: 'lifeToHand' }
  | { kind: 'life'; side: 'mine' | 'opp'; now: number }
  | { kind: 'play'; side: 'mine' | 'opp'; uid: string; id: string; from: 'hand' | 'trash' | 'other' }
  | { kind: 'attack'; uid: string; targetLeader: boolean }
  | { kind: 'attacked'; uid: string }
  | { kind: 'trigger' }
  | { kind: 'battleKo'; attackerUid: string }
  | { kind: 'bounce'; side: 'mine' | 'opp' }

type Rx = { text: string; when: string; match: (e: RxEvent, self: VCard, x: Ctx) => boolean; segs: Segment[] }
type Ctx = { byId: Map<string, Card>; effects: Map<string, string | null>; leader: VCard | null }

/**
 * A carta combina com o filtro da condição ("{Alabasta} type", "with the <Wisdom> attribute and without [Blocker]",
 * "5000 base power or more"…)? Parte do filtro que o app não entende = NÃO combina (melhor não disparar do que disparar errado).
 */
export const typeOk = (id: string, filter: string, x: Pick<Ctx, 'byId' | 'effects'>) => {
  const cd = x.byId.get(id)
  if (!cd) return false
  let rest = filter
  const eat = (re: RegExp) => {
    rest = rest.replace(re, ' ')
  }
  const base = /(\d+) base power or (more|less)/.exec(filter)
  if (base && (base[2] === 'more' ? (cd.power ?? 0) < Number(base[1]) : (cd.power ?? 0) > Number(base[1]))) return false
  eat(/(?:a |with )?\d+ base power or (?:more|less)/g)
  const cost = /a cost of (\d+) or (more|less)/.exec(filter)
  if (cost && (cost[2] === 'more' ? (cd.cost ?? 0) < Number(cost[1]) : (cd.cost ?? 0) > Number(cost[1]))) return false
  eat(/(?:with )?a cost of \d+ or (?:more|less)/g)
  const inc = /type including "([^"]+)"/.exec(filter)
  if (inc && !cd.types.some((t) => t.includes(inc[1]))) return false
  eat(/(?:with )?a type including "[^"]+"/g)
  if (/\{[^}]+\}/.test(filter)) {
    const ts = [...filter.matchAll(/\{([^}]+)\}/g)].map((m) => m[1])
    if (!cd.types.some((t) => ts.includes(t))) return false
    eat(/\{[^}]+\}(?:\s+or\s+\{[^}]+\})*\s*type/g)
  }
  const attr = /<([^>]+)> attribute/.exec(filter)
  if (attr && !(cd.attributes ?? []).includes(attr[1])) return false
  eat(/(?:with )?the <[^>]+> attribute/g)
  const kw = /(with|without) \[(Blocker|Rush|Double Attack|Banish)\]/.exec(filter)
  if (kw) {
    const has = new RegExp(`\\[${kw[2]}\\]`).test(x.effects.get(id) ?? '')
    if ((kw[1] === 'with') !== has) return false
  }
  eat(/(?:with|without) \[[^\]]+\]/g)
  rest = rest.replace(/\b(and|with|the)\b/g, ' ').trim()
  return rest === ''
}

/** O texto do registro diz que foi K.O.? (sem texto = não dá para saber: conta como K.O., como antes) */
export const isKoText = (t?: string) => t == null || /\bKO\b|nocautead|K\.O\./.test(t)

/** Lê a condição "When …" e devolve quem ela escuta. null = ainda não entendo. */
function matcher(w: string): Rx['match'] | null {
  let m: RegExpExecArray | null
  if ((m = /^(?:a|(\d+) or more) DON!! cards? on (?:your|the) field (?:is|are) returned to your DON!! deck(?: by your effect)?$/.exec(w))) {
    const n = Number(m[1] ?? 1)
    return (e) => e.kind === 'donReturned' && e.n >= n
  }
  if (/^this Leader or any of your Characters is given a DON!! card$/.test(w)) return (e) => e.kind === 'donGiven'
  if (/^this Character becomes rested(?: by your opponent's (?:Character's )?effect)?$/.test(w)) return (e, s) => e.kind === 'rested' && e.uid === s.uid
  if (/^this Character is K\.O\.'d(?: by (?:your opponent's |an )effect)?$/.test(w)) return (e, s) => e.kind === 'ko' && e.byKo !== false && e.side === 'mine' && e.uid === s.uid
  if (/^a Character is K\.O\.'d$/.test(w)) return (e) => e.kind === 'ko' && e.byKo !== false
  if (/^a Character is removed from the field by your effect$/.test(w)) return (e) => e.kind === 'ko' || e.kind === 'bounce'
  if ((m = /^your Character with a type including "([^"]+)" is removed from the field by (?:an|your opponent's) effect$/.exec(w))) {
    const f = `type including "${m[1]}"`
    return (e, _s, x) => e.kind === 'ko' && e.side === 'mine' && typeOk(e.id, f, x)
  }
  if (/^your opponent's Character is returned to the owner's hand by your effect$/.test(w)) return (e) => e.kind === 'bounce' && e.side === 'opp'
  if (/^this Character battles and K\.O\.'s your opponent's Character$/.test(w)) return (e, s) => e.kind === 'battleKo' && e.attackerUid === s.uid
  if (/^your opponent's Character is K\.O\.'d$/.test(w)) return (e) => e.kind === 'ko' && e.byKo !== false && e.side === 'opp'
  if ((m = /^(?:your|one of your) (.*?)Characters?(?: with (.*?))? is K\.O\.'d$/.exec(w))) {
    const f = `${m[1]} ${m[2] ?? ''}`
    return (e, _s, x) => e.kind === 'ko' && e.byKo !== false && e.side === 'mine' && typeOk(e.id, f, x)
  }
  if ((m = /^you take damage or your Character with (\d+) base power or more is K\.O\.'d$/.exec(w))) {
    const f = `${m[1]} base power or more`
    return (e, _s, x) => (e.kind === 'damage' && e.side === 'mine') || (e.kind === 'ko' && e.byKo !== false && e.side === 'mine' && typeOk(e.id, f, x))
  }
  if (/^you activate an Event$/.test(w)) return (e) => e.kind === 'event' && e.side === 'mine'
  if (/^your opponent activates an Event$/.test(w)) return (e) => e.kind === 'event' && e.side === 'opp'
  if (/^your opponent activates (?:a )?\[Blocker\]$/.test(w)) return (e) => e.kind === 'blocker'
  if (/^your opponent activates (?:\[Blocker\] or an Event|an Event or \[Blocker\])$/.test(w)) return (e) => (e.kind === 'event' && e.side === 'opp') || e.kind === 'blocker'
  if (/^a card is trashed from your hand by (?:an|your .*?) effect$|^a card is trashed from your hand by your .*$/.test(w)) return (e) => e.kind === 'handTrash'
  if ((m = /^this (Leader|Character)'s attack deals damage to your opponent's Life$/.exec(w))) return (e, s) => e.kind === 'damage' && e.side === 'opp' && e.attackerUid === s.uid
  if (/^you deal damage to your opponent's Life$/.test(w)) return (e) => e.kind === 'damage' && e.side === 'opp'
  if (/^a card is removed from your opponent's Life cards$/.test(w)) return (e) => e.kind === 'life' && e.side === 'opp'
  if (/^a card is removed from your or your opponent's Life cards$/.test(w)) return (e) => e.kind === 'life'
  if (/^a card is added to your hand from your Life$/.test(w)) return (e) => e.kind === 'lifeToHand'
  if ((m = /^your number of Life cards becomes (\d+)$/.exec(w))) {
    const n = Number(m[1])
    return (e) => e.kind === 'life' && e.side === 'mine' && e.now === n
  }
  if (/^you play a Character$/.test(w)) return (e) => e.kind === 'play' && e.side === 'mine'
  if (/^you play a Character with no base effect from your hand$/.test(w)) return (e, _s, x) => e.kind === 'play' && e.side === 'mine' && e.from === 'hand' && !x.effects.get(e.id)
  if (/^a Character is played from your trash$/.test(w)) return (e) => e.kind === 'play' && e.side === 'mine' && e.from === 'trash'
  if ((m = /^a (\{[^}]+\}) type Character card is played from your trash$/.exec(w))) {
    const f = m[1]
    return (e, _s, x) => e.kind === 'play' && e.side === 'mine' && e.from === 'trash' && typeOk(e.id, f, x)
  }
  if (/^your opponent plays a Character$/.test(w)) return (e) => e.kind === 'play' && e.side === 'opp'
  if (/^this Leader attacks your opponent's Leader$/.test(w)) return (e, s) => e.kind === 'attack' && e.uid === s.uid && e.targetLeader
  if (/^this Leader attacks$/.test(w)) return (e, s) => e.kind === 'attack' && e.uid === s.uid
  if (/^this Leader attacks or is attacked$/.test(w)) return (e, s) => (e.kind === 'attack' || e.kind === 'attacked') && e.uid === s.uid
  if ((m = /^your Leader with a type including "([^"]+)" attacks or is attacked$/.exec(w))) {
    const f = `type including "${m[1]}"`
    return (e, _s, x) => (e.kind === 'attack' || e.kind === 'attacked') && !!x.leader && e.uid === x.leader.uid && typeOk(x.leader.id, f, x)
  }
  if (/^a \[Trigger\] activates$/.test(w)) return (e) => e.kind === 'trigger'
  return null
}

const cache = new Map<string, Rx[]>()
/** Reações do texto de uma carta. */
export function reactionsOf(effect: string | null | undefined): Rx[] {
  if (!effect) return []
  const hit = cache.get(effect)
  if (hit) return hit
  const out: Rx[] = []
  for (const s of contSentences(effect)) {
    const body = s.replace(/^(\[[^\]]+\]\s*)+/, '')
    const m = /^When (.+?), (.+)$/.exec(body)
    if (!m) continue
    const match = matcher(m[1])
    if (!match) continue
    const actions = parseActions(m[2], 'main')
    if (!actions.length) continue
    const don = /\[DON!! x(\d+)\]/.exec(s)
    out.push({ text: s, when: m[1], match, segs: [{ timing: 'reaction', text: s, actions, ...(don ? { don: Number(don[1]) } : {}) }] })
  }
  cache.set(effect, out)
  return out
}

let rk = 0
/** Efeitos de reação que um acontecimento dispara nas minhas cartas (em campo, ou a própria carta que foi KO). */
export function reactionPrompts(st: VState, events: RxEvent[], byId: Map<string, Card>, effects: Map<string, string | null>, myTurn: boolean, turn?: number): Prompt[] {
  if (!events.length) return []
  const x: Ctx = { byId, effects, leader: st.leader }
  const out: Prompt[] = []
  const koSelf = events.filter((e): e is Extract<RxEvent, { kind: 'ko' }> => e.kind === 'ko' && e.side === 'mine').map((e) => ({ uid: e.uid, id: e.id }) as VCard)
  for (const c of [st.leader, st.stage, ...st.chars, ...koSelf]) {
    if (!c) continue
    for (const r of reactionsOf(effects.get(c.id))) {
      if (/\[Your Turn\]/.test(r.text) && !myTurn) continue
      if (/\[Opponent's Turn\]/.test(r.text) && myTurn) continue
      if (r.segs[0].don && (c.don ?? 0) < r.segs[0].don) continue
      if (turn != null && c.opt === turn && /\[Once Per Turn\]/.test(r.text)) continue
      if (!events.some((e) => r.match(e, c, x))) continue
      out.push({ key: `rx${++rk}`, uid: c.uid, id: c.id, timing: 'reaction', segs: r.segs })
    }
  }
  return out
}

const fieldDon = (s: VState) => s.donActive + s.donRested + [s.leader, ...s.chars].reduce((t, v) => t + (v?.don ?? 0), 0)

/** Acontecimentos no MEU tabuleiro entre dois momentos. */
export function diffMine(prev: VState | null, next: VState, byId: Map<string, Card>, logText?: string): RxEvent[] {
  if (!prev || !prev.started || !next.started) return []
  const out: RxEvent[] = []
  const back = next.donDeck - prev.donDeck
  if (back > 0 && fieldDon(next) < fieldDon(prev)) out.push({ kind: 'donReturned', n: back })
  const given = (s: VState) => [s.leader, ...s.chars].reduce((t, v) => t + (v?.don ?? 0), 0)
  if (given(next) > given(prev) && fieldDon(next) === fieldDon(prev)) out.push({ kind: 'donGiven' })
  const prevField = new Map([prev.leader, ...prev.chars].filter(Boolean).map((c) => [c!.uid, c!]))
  for (const c of [next.leader, ...next.chars]) {
    const p = c && prevField.get(c.uid)
    if (c && p && !p.rested && c.rested) out.push({ kind: 'rested', uid: c.uid })
  }
  const inHand = new Set(prev.hand.map((c) => c.uid))
  const inTrash = new Set(prev.trash.map((c) => c.uid))
  const onField = new Set(prev.chars.map((c) => c.uid))
  let handTrash = 0
  for (const c of next.trash) {
    if (inTrash.has(c.uid)) continue
    const cat = byId.get(c.id)?.category
    if (onField.has(c.uid)) out.push({ kind: 'ko', side: 'mine', uid: c.uid, id: c.id, byKo: isKoText(logText) })
    else if (inHand.has(c.uid) && cat === 'Event' && /usou o evento|evento .*\(pagou/.test(logText ?? '')) out.push({ kind: 'event', side: 'mine' })
    else if (inHand.has(c.uid)) handTrash++
  }
  if (handTrash) out.push({ kind: 'handTrash' })
  for (const c of next.chars) {
    if (onField.has(c.uid)) continue
    out.push({ kind: 'play', side: 'mine', uid: c.uid, id: c.id, from: inHand.has(c.uid) ? 'hand' : inTrash.has(c.uid) ? 'trash' : 'other' })
  }
  if (next.life.length < prev.life.length) {
    out.push({ kind: 'life', side: 'mine', now: next.life.length })
    const lifeIds = new Set(prev.life.map((c) => c.uid))
    if (next.hand.some((c) => lifeIds.has(c.uid))) out.push({ kind: 'lifeToHand' })
  }
  return out
}

/** Acontecimentos no tabuleiro do OPONENTE (o que ele mostra), vistos por mim. */
export function diffOpp(prev: PublicBoard | null, next: PublicBoard | null, byId: Map<string, Card>): RxEvent[] {
  if (!prev || !next || !prev.started || !next.started) return []
  const out: RxEvent[] = []
  const inTrash = new Set(prev.trash.map((c) => c.uid))
  const onField = new Set(prev.chars.map((c) => c.uid))
  for (const c of next.trash) {
    if (inTrash.has(c.uid)) continue
    if (onField.has(c.uid)) out.push({ kind: 'ko', side: 'opp', uid: c.uid, id: c.id })
    else if (byId.get(c.id)?.category === 'Event' && next.handCount < prev.handCount) out.push({ kind: 'event', side: 'opp' })
  }
  for (const c of next.chars) if (!onField.has(c.uid)) out.push({ kind: 'play', side: 'opp', uid: c.uid, id: c.id, from: 'other' })
  const nowField = new Set(next.chars.map((c) => c.uid))
  const nowTrash = new Set(next.trash.map((c) => c.uid))
  if (prev.chars.some((c) => !nowField.has(c.uid) && !nowTrash.has(c.uid)) && next.handCount > prev.handCount) out.push({ kind: 'bounce', side: 'opp' })
  if (next.lifeCount < prev.lifeCount) out.push({ kind: 'life', side: 'opp', now: next.lifeCount })
  return out
}
