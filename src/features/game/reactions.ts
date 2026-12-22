/**
 * Efeitos de reação: frases que esperam um acontecimento ("When one of your Characters … is K.O.'d, …",
 * "This effect can be activated when your opponent attacks. …", "Draw 1 card when your opponent activates an Event.").
 *
 * O app percebe o acontecimento comparando o tabuleiro antes e depois, com o registro de causas
 * (VState.evs: K.O. por efeito ou batalha ≠ ir para o lixo), e abre o efeito na fila.
 *
 * Regra da casa: descrição de carta sempre passa pelo leitor estrito (cardFilter.ts). Frase não entendida
 * fica fora e o teste tests/unit/reactions.test.ts falha.
 */
import type { Card } from '../decks/cards'
import { matchFilter, parseFilter } from './cardFilter'
import { costOf, hasKeyword } from './rules'
import { contSentences, RX } from './contFx'
import { manualParts } from './effectText'
import { parseActions, readActions, type Segment } from './effects'
import { isNegated, type Prompt } from './effectRun'
import { LEAVE_ZONE, newEvs, type CardEv, type PublicBoard, type VCard, type VState } from './virtual'

type Side = 'mine' | 'opp'
/** Quem causou: efeito meu, efeito do oponente ou batalha. undefined = não se sabe (oponente numa versão antiga). */
type By = Side | 'battle' | undefined
type LeaveOp = keyof typeof LEAVE_ZONE

/** O que aconteceu, do ponto de vista de um jogador ("mine" = comigo, "opp" = com o oponente). */
export type RxEvent =
  | { kind: 'donReturned'; n: number; by?: Side }
  | { kind: 'donGiven' }
  | { kind: 'rested'; side?: Side; uid: string; by?: By; src?: string }
  /** Uma carta saiu do campo. op 'ko' = K.O. de verdade. */
  | { kind: 'left'; side: Side; uid: string; id: string; op: LeaveOp; by?: By; src?: string }
  | { kind: 'event'; side: Side }
  | { kind: 'blocker'; side: 'opp' }
  | { kind: 'handTrash'; n: number; by: Side; src?: string }
  | { kind: 'damage'; side: Side; attackerUid?: string }
  | { kind: 'lifeToHand' }
  | { kind: 'life'; side: Side; now: number }
  | { kind: 'play'; side: Side; uid: string; id: string; from: 'hand' | 'trash' | 'other'; src?: string }
  | { kind: 'attack'; uid: string; targetLeader: boolean }
  /** Uma carta minha é o alvo do ataque do oponente. */
  | { kind: 'attacked'; uid: string; attackerId?: string }
  /** Minha carta batalha com um Personagem/Líder do oponente. */
  | { kind: 'battle'; uid: string; foeId: string }
  /** A batalha de uma carta minha com um Personagem do oponente acabou. gone: ele saiu do campo. */
  | { kind: 'battleEnd'; uid: string; foe: VCard; gone?: boolean }
  | { kind: 'trigger'; side: Side }
  | { kind: 'battleKo'; attackerUid: string }
  | { kind: 'draw' }

type Ctx = { byId: Map<string, Card>; effects: Map<string, string | null>; leader: VCard | null }
type Match = (e: RxEvent, self: VCard, x: Ctx) => boolean
type Rx = {
  text: string
  /** O acontecimento, em inglês, como está na carta. */
  when: string
  match: Match
  /** Custo antes do acontecimento ("You may trash 2 cards from your hand: When …"). */
  cost: string
  body: string
  don?: number
}

/** A carta (pelo que está impresso) combina com a descrição? */
const fits = (id: string | undefined, filter: string, x: Ctx) => {
  const cd = id ? x.byId.get(id) : undefined
  const effect = x.effects.get(cd?.id ?? '') ?? cd?.effect
  return !!cd && matchFilter(parseFilter(filter), cd, { effect, hasTrigger: x.effects.has(`trigger:${cd.id}`) || !!cd.trigger, hasKw: (k) => !!cd.keywords?.includes(k) || hasKeyword(effect, k) })
}

/** "one of your {X} type Characters with …" → de quem é e a descrição. "this Character" = a própria carta. */
function subject(t: string): { side: Side | 'any' | 'self'; filter: string } | null {
  if (/^this (?:Character|Leader|card)$/.test(t)) return { side: 'self', filter: '' }
  const m = /^(your opponent's|one of your|your|an?|one of your opponent's) (.+)$/.exec(t)
  if (!m || !/\bCharacters?\b/.test(m[2]) || parseFilter(m[2]).unknown) return null
  return { side: /opponent/.test(m[1]) ? 'opp' : /your/.test(m[1]) ? 'mine' : 'any', filter: m[2] }
}
const subjOk = (s: NonNullable<ReturnType<typeof subject>>, e: { side?: Side; uid: string; id?: string }, self: VCard, x: Ctx) =>
  s.side === 'self' ? e.uid === self.uid && e.side !== 'opp' : (s.side === 'any' || e.side === s.side) && (/^Characters?$/.test(s.filter) || fits(e.id, s.filter, x))

/** "by your effect" / "by your opponent's effect" / "by an effect" / sem causa. */
const byOk = (t: string | undefined, by: By) => !t || by === undefined || (by !== 'battle' && (/opponent's/.test(t) ? by === 'opp' : /your/.test(t) ? by === 'mine' : true))

/** Lê o acontecimento e devolve quem ele escuta. null = ainda não entendo. */
function matcher(w: string): Match | null {
  let m: RegExpExecArray | null
  // "A, or when B" / "A or when B".
  const alt = w.split(/,? or when /)
  if (alt.length > 1) {
    const l = alt.map(matcher)
    return l.every((f) => f) ? (e, s, x) => l.some((f) => f!(e, s, x)) : null
  }
  if ((m = /^(?:a|(\d+) or more) DON!! cards? on (?:your|the) field (?:is|are) returned to your DON!! deck( by your effect)?$/.exec(w))) {
    const n = Number(m[1] ?? 1)
    const by = m[2]
    return (e) => e.kind === 'donReturned' && e.n >= n && byOk(by, e.by)
  }
  if (/^this Leader or any of your Characters is given a DON!! card$/.test(w)) return (e) => e.kind === 'donGiven'

  if ((m = /^you take damage or (your .+? is K\.O\.'d)$/.exec(w))) {
    const k = matcher(m[1])
    return k && ((e, s, x) => (e.kind === 'damage' && e.side === 'mine') || k(e, s, x))
  }
  // Saiu do campo: K.O., removido, devolvido à mão.
  if ((m = /^(.+?) is (?:(K\.O\.'d)( by .+? effect)?|(removed from the field)( by .+? effect)?( or K\.O\.'d)?|(returned to the owner's hand)( by .+? effect)?)$/.exec(w))) {
    const s = subject(m[1])
    if (!s) return null
    const [, , ko, koBy, rem, remBy, orKo, , handBy] = m
    return (e, self, x) => {
      if (e.kind !== 'left' || !subjOk(s, e, self, x)) return false
      if (ko) return e.op === 'ko' && byOk(koBy, e.by)
      if (rem) return byOk(remBy, e.by) || (!!orKo && e.op === 'ko')
      return e.op === 'bounce' && byOk(handBy, e.by)
    }
  }
  if ((m = /^(.+?) (?:becomes|is) rested( by (?:your opponent's |your |an )(Character's )?effect)?$/.exec(w))) {
    const s = subject(m[1])
    if (!s) return null
    const [, , by, charFx] = m
    // Sem causa escrita vale qualquer jeito de descansar (atacar, bloquear, custo). Com causa, só efeito conhecido.
    return (e, self, x) => e.kind === 'rested' && subjOk(s, e, self, x) && (!by || (!!e.by && byOk(by, e.by))) && (!charFx || !e.src || x.byId.get(e.src)?.category === 'Character')
  }
  if (/^this Character battles and K\.O\.'s your opponent's Character$/.test(w)) return (e, s) => e.kind === 'battleKo' && e.attackerUid === s.uid
  if ((m = /^at the end, this Character battles your opponent's (.+)$/.exec(w))) {
    const max = /^Character with a cost of (\d+) or less$/.exec(m[1])?.[1]
    if (!max && m[1] !== 'Character') return null
    return (e, s, x) => e.kind === 'battleEnd' && e.uid === s.uid && (!max || costOf(e.foe, x.byId.get(e.foe.id)?.cost ?? 0) <= Number(max))
  }
  if ((m = /^this Character battles (.+)$/.exec(w)) && !parseFilter(m[1]).unknown) {
    const f = m[1]
    return (e, s, x) => e.kind === 'battle' && e.uid === s.uid && fits(e.foeId, f, x)
  }

  // Eventos, [Blocker] e [Trigger].
  if (/^you activate an Event$/.test(w)) return (e) => e.kind === 'event' && e.side === 'mine'
  if ((m = /^your opponent activates (.+)$/.exec(w))) {
    const what = m[1].split(' or ').map((k) => k.replace(/^an? /, ''))
    if (!what.every((k) => ['Event', '[Blocker]', '[Trigger]'].includes(k))) return null
    return (e) => (e.kind === 'event' && e.side === 'opp' && what.includes('Event')) || (e.kind === 'blocker' && what.includes('[Blocker]')) || (e.kind === 'trigger' && e.side === 'opp' && what.includes('[Trigger]'))
  }
  if (/^a \[Trigger\] activates$/.test(w)) return (e) => e.kind === 'trigger'

  // Mão, vida e dano.
  if ((m = /^a card is trashed from your hand by (?:an effect|your (.+?)'s effect)$/.exec(w))) {
    const f = m[1]?.replace(/ cards?$/, '')
    if (f && parseFilter(f).unknown) return null
    return (e, _s, x) => e.kind === 'handTrash' && (!f || (e.by === 'mine' && fits(e.src, f, x)))
  }
  if (/^you draw a card outside of your Draw Phase$/.test(w)) return (e) => e.kind === 'draw'
  if (/^this (?:Leader|Character)'s attack deals damage to your opponent's Life$/.test(w)) return (e, s) => e.kind === 'damage' && e.side === 'opp' && e.attackerUid === s.uid
  if (/^you deal damage to your opponent's Life$/.test(w)) return (e) => e.kind === 'damage' && e.side === 'opp'
  if (/^a card is removed from your opponent's Life cards$/.test(w)) return (e) => e.kind === 'life' && e.side === 'opp'
  if (/^a card is removed from your or your opponent's Life cards$/.test(w)) return (e) => e.kind === 'life'
  if (/^a card is added to your hand from your Life$/.test(w)) return (e) => e.kind === 'lifeToHand'
  if ((m = /^your number of Life cards becomes (\d+)$/.exec(w))) {
    const n = Number(m[1])
    return (e) => e.kind === 'life' && e.side === 'mine' && e.now === n
  }

  // Jogar cartas.
  if ((m = /^(you|your opponent) plays? (an? .+?)( from your hand| using a Character's effect)?$/.exec(w))) {
    const side: Side = m[1] === 'you' ? 'mine' : 'opp'
    const f = m[2]
    const how = m[3]
    if (parseFilter(f).unknown) return null
    return (e, _s, x) => e.kind === 'play' && e.side === side && fits(e.id, f, x) && (!how || (/hand/.test(how) ? e.from === 'hand' : !!e.src && x.byId.get(e.src)?.category === 'Character'))
  }
  if ((m = /^(an? .+?) is played from your trash$/.exec(w)) && !parseFilter(m[1]).unknown) {
    const f = m[1]
    return (e, _s, x) => e.kind === 'play' && e.side === 'mine' && e.from === 'trash' && fits(e.id, f, x)
  }

  // Ataques.
  if ((m = /^(this (?:Leader|Character)|your Leader(?: with .+?)?) attacks( your opponent's Leader| or is attacked)?$/.exec(w))) {
    const f = /^your Leader (with .+)$/.exec(m[1])?.[1]
    const self = /^this/.test(m[1])
    const tail = m[2] ?? ''
    if (f && parseFilter(f).unknown) return null
    return (e, s, x) => {
      if (e.kind !== 'attack' && !(e.kind === 'attacked' && /is attacked/.test(tail))) return false
      if (self ? e.uid !== s.uid : e.uid !== x.leader?.uid || (!!f && !fits(x.leader.id, f, x))) return false
      return !/opponent's Leader/.test(tail) || (e.kind === 'attack' && e.targetLeader)
    }
  }
  if ((m = /^your opponent('s Character)? attacks$/.exec(w))) {
    const ch = !!m[1]
    return (e, _s, x) => e.kind === 'attacked' && (!ch || x.byId.get(e.attackerId ?? '')?.category === 'Character')
  }
  return null
}

/** Separa a frase em custo, acontecimento e efeito. */
function pieces(body: string): { cost: string; when: string; then: string } | null {
  let m: RegExpExecArray | null
  let cost = ''
  if ((m = /^(You may [^.:]*:) (?=When )/.exec(body))) {
    cost = `${m[1]} `
    body = body.slice(m[0].length)
  }
  if ((m = /^When (.+?), (.+)$/.exec(body))) return { cost, when: m[1], then: m[2] }
  if ((m = /^This effect can be activated when (.+?[^.O'])\. (.+)$/.exec(body)) || (m = /^This effect can be activated when (.+?K\.O\.'d)\. (.+)$/.exec(body))) return { cost, when: m[1], then: m[2] }
  if ((m = /^If (a Character is rested by your effect), (.+)$/.exec(body))) return { cost, when: m[1], then: m[2] }
  // "If this Character battles your opponent's Character, …" e "At the end of a battle in which this Character battles …, …": depois da batalha.
  if ((m = /^(?:If|At the end of a battle in which) (this Character battles your opponent's Character(?: with a cost of \d+ or less)?), (.+)$/.exec(body))) return { cost, when: `at the end, ${m[1]}`, then: m[2] }
  if ((m = /^([A-Z][^.]*?) when (your opponent activates .+?)\.?$/.exec(body))) return { cost, when: m[2], then: `${m[1]}.` }
  return null
}

/** Regra do jogo escrita na carta, tratada em outro lugar (deck vazio). */
const RULE = /^When your deck is reduced to 0/

const cache = new Map<string, { list: Rx[]; missed: string[] }>()
function read(effect: string): { list: Rx[]; missed: string[] } {
  const hit = cache.get(effect)
  if (hit) return hit
  const list: Rx[] = []
  const missed: string[] = []
  for (const s of contSentences(effect)) {
    const body = s.replace(/^(\[[^\]]+\]\s*)+/, '')
    if (!RX.test(body) || RULE.test(body)) continue
    const p = pieces(body)
    const match = p && matcher(p.when)
    if (!p || !match || !parseActions(bodyText(p.cost, p.then, 1), 'main').length) {
      missed.push(s)
      continue
    }
    // Pedaço do efeito que nenhum botão faz: a auditoria reclama.
    const x = readActions(bodyText(p.cost, p.then, 1), 'main')
    if (manualParts(x.text, x.found).length) missed.push(s)
    const don = /\[DON!! x(\d+)\]/.exec(s)
    list.push({ text: s, when: p.when, match, cost: p.cost, body: p.then, ...(don ? { don: Number(don[1]) } : {}) })
  }
  const out = { list, missed }
  cache.set(effect, out)
  return out
}
/** Reações do texto de uma carta. */
export const reactionsOf = (effect: string | null | undefined): Rx[] => (effect ? read(effect).list : [])
/** Frases de reação que o leitor não entende (o teste exige zero no jogo inteiro). */
export const missedReactions = (effect: string | null | undefined): string[] => (effect ? read(effect).missed : [])

/** Texto do efeito já no momento de usar. n = cartas descartadas ("draw cards equal to the number of cards trashed"). */
function bodyText(cost: string, body: string, n: number): string {
  return (
    cost +
    body
      .replace(/draw cards equal to the number of cards trashed/, `draw ${n} card${n === 1 ? '' : 's'}`)
      .replace(/^you may trash 1 card from your hand to activate this effect\. /, 'You may trash 1 card from your hand: ')
      .replace(/^you may K\.O\. the opponent['’]s Character you battled with/, "K.O. up to 1 of your opponent's Characters")
      .replace(/^place the opponent['’]s Character you battled with at/, "Place up to 1 of your opponent's Characters at")
      .replace(/^If that Character has the [＜<]\w+[＞>] attribute, (\w)/, (_m, l: string) => l.toUpperCase())
      .replace(/\b[Tt]hat Character gains/, 'this Character gains')
  )
}

/** Só uma vez por turno: a etiqueta ou "haven't drawn a card using this Leader's effect during this turn" (OP01-062). */
export const isOnce = (text: string) => /\[Once Per Turn\]|haven't drawn a card using this Leader's effect during this turn/.test(text)

/** Um ataque foi declarado: o que cada lado percebe. */
export function attackEvents(a: { uid: string; id: string }, t: { uid: string; id: string }, kind: 'leader' | 'char'): { atk: RxEvent[]; def: RxEvent[] } {
  const b = kind === 'char' ? battleEvents(a, t) : { atk: [], def: [] }
  return { atk: [{ kind: 'attack', uid: a.uid, targetLeader: kind === 'leader' }, ...b.atk], def: [{ kind: 'attacked', uid: t.uid, attackerId: a.id }, ...b.def] }
}
/** Duas cartas vão batalhar (alvo Personagem, ou um bloqueador entrou no lugar). */
export function battleEvents(a: { uid: string; id: string }, t: { uid: string; id: string }): { atk: RxEvent[]; def: RxEvent[] } {
  return { atk: [{ kind: 'battle', uid: a.uid, foeId: t.id }], def: [{ kind: 'battle', uid: t.uid, foeId: a.id }] }
}
/** Bloqueio declarado: "When this Character battles …" dos dois e "When your opponent activates [Blocker]" do atacante. */
export function blockEvents(a: { uid: string; id: string }, blocker: { uid: string; id: string }): { atk: RxEvent[]; def: RxEvent[] } {
  const b = battleEvents(a, blocker)
  return { atk: [{ kind: 'blocker', side: 'opp' }, ...b.atk], def: b.def }
}
/** A batalha acabou. a: atacante; t: Personagem que defendeu (alvo ou bloqueador); gone: ele saiu do campo. aLeader: o Líder atacou. */
export function battleEndEvents(a: VCard | null | undefined, t: VCard | null | undefined, gone: boolean, aLeader: boolean): { atk: RxEvent[]; def: RxEvent[] } {
  if (!a || !t) return { atk: [], def: [] }
  return { atk: [{ kind: 'battleEnd', uid: a.uid, foe: t, ...(gone ? { gone } : {}) }], def: gone || aLeader ? [] : [{ kind: 'battleEnd', uid: t.uid, foe: a }] }
}

let rk = 0
/** Efeitos de reação que um acontecimento dispara nas minhas cartas (em campo, ou a própria carta que saiu). */
export function reactionPrompts(st: VState, events: RxEvent[], byId: Map<string, Card>, effects: Map<string, string | null>, myTurn: boolean, turn?: number): Prompt[] {
  if (!events.length) return []
  const x: Ctx = { byId, effects, leader: st.leader }
  const out: Prompt[] = []
  // "When this Character is K.O.'d": a carta já está no lixo.
  const gone = events.filter((e): e is Extract<RxEvent, { kind: 'left' }> => e.kind === 'left' && e.side === 'mine').map((e) => ({ uid: e.uid, id: e.id }) as VCard)
  const here = [st.leader, st.stage, ...st.chars].filter((c): c is VCard => !!c)
  for (const c of [...here, ...gone]) {
    if (isNegated(c)) continue
    const left = gone.includes(c)
    for (const r of reactionsOf(effects.get(c.id))) {
      if (left && !/\bthis Character is\b/.test(r.when)) continue
      if (/\[Your Turn\]/.test(r.text) && !myTurn) continue
      if (/\[Opponent's Turn\]/.test(r.text) && myTurn) continue
      if (r.don && (c.don ?? 0) < r.don) continue
      if (turn != null && c.opt === turn && isOnce(r.text)) continue
      // "If that Character has the <Slash> attribute, …": o Personagem que atacou.
      const att = /^If that Character has the ([＜<]\w+[＞>]) attribute, /.exec(r.body)?.[1].replace('＜', '<').replace('＞', '>')
      const hits = events.filter((e) => r.match(e, c, x) && (!att || (e.kind === 'attacked' && fits(e.attackerId, `${att} attribute Character`, x))) && !(e.kind === 'battleEnd' && e.gone && /you battled with/.test(r.body)))
      if (!hits.length) continue
      const e = hits[0]
      // "that Character gains [Rush]": o efeito vai na carta do acontecimento.
      const to = /^that Character gains/.test(r.body) && 'uid' in e && 'id' in e ? { uid: e.uid, id: e.id } : { uid: c.uid, id: c.id }
      const text = bodyText(r.cost, r.body, e.kind === 'handTrash' ? e.n : 1)
      const only = e.kind === 'battleEnd' && /you battled with/.test(r.body) ? [e.foe.uid] : null
      const seg: Segment = {
        timing: 'reaction',
        text: r.text,
        actions: parseActions(text, 'main').map((a) => (only && a.kind === 'target' && a.who === 'opp' ? { ...a, only } : a)),
        ...(r.don ? { don: r.don } : {}),
      }
      out.push({ key: `rx${++rk}`, ...to, timing: 'reaction', segs: [seg] })
    }
  }
  return out
}

const fieldDon = (s: VState) => s.donActive + s.donRested + [s.leader, ...s.chars].reduce((t, v) => t + (v?.don ?? 0), 0)

/** Cartas que saíram do campo, pelo registro de causas; sem registro (versão antiga), campo → lixo conta como K.O. */
function leftEvents(prev: { chars: VCard[]; trash: VCard[] }, next: { chars: VCard[]; trash: VCard[] }, evs: CardEv[] | null, side: Side, backToHand: boolean): RxEvent[] {
  const flip = (b: CardEv['by']): By => (b === 'battle' ? b : side === 'mine' ? b : b === 'mine' ? 'opp' : 'mine')
  if (evs) return evs.filter((e) => e.op in LEAVE_ZONE).map((e) => ({ kind: 'left', side, uid: e.uid, id: e.id, op: e.op as LeaveOp, by: flip(e.by), ...(e.src ? { src: e.src } : {}) }))
  const now = new Set(next.chars.map((c) => c.uid))
  const trash = new Set(next.trash.map((c) => c.uid))
  return prev.chars
    .filter((c) => !now.has(c.uid) && (trash.has(c.uid) || backToHand))
    .map((c) => ({ kind: 'left', side, uid: c.uid, id: c.id, op: trash.has(c.uid) ? 'ko' : 'bounce' }))
}

/** Acontecimentos no MEU tabuleiro entre dois momentos. */
export function diffMine(prev: VState | null, next: VState): RxEvent[] {
  if (!prev || !prev.started || !next.started) return []
  const out: RxEvent[] = []
  const evs = newEvs(prev, next) ?? []
  const back = next.donDeck - prev.donDeck
  if (back > 0 && fieldDon(next) < fieldDon(prev)) out.push({ kind: 'donReturned', n: back, by: evs.some((e) => e.op === 'don' && e.by === 'opp') ? 'opp' : 'mine' })
  const given = (s: VState) => [s.leader, ...s.chars].reduce((t, v) => t + (v?.don ?? 0), 0)
  if (given(next) > given(prev) && fieldDon(next) === fieldDon(prev)) out.push({ kind: 'donGiven' })
  const prevField = new Map([prev.leader, prev.stage, ...prev.chars].filter(Boolean).map((c) => [c!.uid, c!]))
  for (const c of [next.leader, next.stage, ...next.chars]) {
    const p = c && prevField.get(c.uid)
    const ev = c && evs.find((e) => e.op === 'rest' && e.uid === c.uid)
    if (c && p && !p.rested && c.rested) out.push({ kind: 'rested', side: 'mine', uid: c.uid, ...(ev ? { by: ev.by, ...(ev.src ? { src: ev.src } : {}) } : {}) })
  }
  out.push(...leftEvents(prev, next, newEvs(prev, next), 'mine', next.hand.length > prev.hand.length))
  if (evs.some((e) => e.op === 'event')) out.push({ kind: 'event', side: 'mine' })
  if (evs.some((e) => e.op === 'trigger')) out.push({ kind: 'trigger', side: 'mine' })
  if (evs.some((e) => e.op === 'draw')) out.push({ kind: 'draw' })
  const dis = evs.filter((e) => e.op === 'handTrash')
  if (dis.length) out.push({ kind: 'handTrash', n: dis.length, by: dis[0].by === 'opp' ? 'opp' : 'mine', ...(dis[0].src ? { src: dis[0].src } : {}) })
  const inHand = new Set(prev.hand.map((c) => c.uid))
  const inTrash = new Set(prev.trash.map((c) => c.uid))
  for (const c of next.chars) {
    if (prevField.has(c.uid)) continue
    const src = evs.find((e) => e.op === 'play' && e.uid === c.uid)?.src
    out.push({ kind: 'play', side: 'mine', uid: c.uid, id: c.id, from: inHand.has(c.uid) ? 'hand' : inTrash.has(c.uid) ? 'trash' : 'other', ...(src ? { src } : {}) })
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
  const evs = newEvs(prev, next)
  const out: RxEvent[] = [...leftEvents(prev, next, evs, 'opp', next.handCount > prev.handCount)]
  const inTrash = new Set(prev.trash.map((c) => c.uid))
  const before = new Map(prev.chars.map((c) => [c.uid, c]))
  if (evs) {
    if (evs.some((e) => e.op === 'event')) out.push({ kind: 'event', side: 'opp' })
    if (evs.some((e) => e.op === 'trigger')) out.push({ kind: 'trigger', side: 'opp' })
    // "a Character is rested by your effect": o meu efeito (opp, para o dono) descansou um Personagem dele.
    for (const e of evs) if (e.op === 'rest' && before.has(e.uid)) out.push({ kind: 'rested', side: 'opp', uid: e.uid, by: e.by === 'opp' ? 'mine' : 'opp', ...(e.src ? { src: e.src } : {}) })
  } else {
    for (const c of next.trash) if (!inTrash.has(c.uid) && !before.has(c.uid) && byId.get(c.id)?.category === 'Event' && next.handCount < prev.handCount) out.push({ kind: 'event', side: 'opp' })
  }
  for (const c of next.chars) {
    if (before.has(c.uid)) continue
    const src = evs?.find((e) => e.op === 'play' && e.uid === c.uid)?.src
    out.push({ kind: 'play', side: 'opp', uid: c.uid, id: c.id, from: 'other', ...(src ? { src } : {}) })
  }
  if (next.lifeCount < prev.lifeCount) out.push({ kind: 'life', side: 'opp', now: next.lifeCount })
  return out
}
