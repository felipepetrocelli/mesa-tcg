/**
 * Regras escritas em poucas cartas que valem o tempo todo, fora dos momentos ([On Play]…) e das contas de poder/custo.
 * Um lugar só para a partida online (App), a Prática solo e o motor sem tela (sim.ts):
 * - `settle`: ajusta o tabuleiro depois de qualquer jogada (cartas que entram descansadas, vida virada para cima);
 * - `turnStart`: o que muda no Refresh e na fase de DON!!, e os efeitos do começo do turno;
 * - `deckOut`: o que acontece com o deck vazio;
 * - `gameStart`: Estágio que já começa em campo.
 */
import type { Card } from '../decks/cards'
import { checkCond, type ContCtx2, type OppView } from './contFx'
import { isNegated, type Prompt } from './effectRun'
import { parseActions, parseEffect } from './effects'
import { costOf } from './rules'
import type { Aura, VCard, VState } from './virtual'

type Texts = Map<string, string | null>

const PLAY_RESTED = 'Your Character cards are played rested.'
const LIFE_TO_DECK = 'Your face-up Life cards are placed at the bottom of your deck instead of being added to your hand'
const DON_TO_LEADER = /1 DON!! card placed during your DON!! Phase is given to your Leader/
const TURN_START = 'This effect can be activated at the start of your turn.'
const GAME_START = /at the start of the game, (play up to 1 .+? from your deck)\./
/** Frases tratadas neste arquivo ou em rules.ts, handCounter.ts, virtual.ts, contFx.ts (playCost) e cardFilter.ts (nomes): a auditoria confere. */
export const RULE_TEXTS: RegExp[] = [
  /^Your Character cards are played rested\.$/,
  /^Your face-up Life cards are placed at the bottom of your deck/,
  DON_TO_LEADER,
  /^This effect can be activated at the start of your turn\./,
  /^If you have 8 or more DON!! cards on your field, look at 5 cards|^Then, place the rest at the top or bottom of the deck in any order\.$/, // continuação do OP11-040
  /at the start of the game, play up to 1/,
  /^When your deck is reduced to 0, you win the game/,
  /you do not lose when your deck has 0 cards|^You lose at the end of the turn in which your deck becomes 0 cards/,
  /^Under the rules of this game, you (?:cannot include|can only include|may have any number)/,
  /your DON!! deck consists of \d+ cards/,
  /[Tt]reat this card's name as/,
  /in your hand [−-]\d+ cost/,
  /[Tt]he cost of playing .+ will be reduced by \d+/,
  /without a Counter have a \+\d+ Counter|cards in your hand have a \+\d+ Counter|this card in your hand has a \+\d+ Counter|^The counter of all of your Character cards/,
  /^This card in your hand cannot be played by effects\.$/,
  /^If your Leader is \[Donquixote Doflamingo\], all Characters with a cost of 5 or less do not become active/,
  /^If your Leader is \[Buggy\], all Characters with a cost of 3 or 4 cannot attack\.$/,
  /^All of your opponent's Characters cannot be removed from the field by your effects\.$/,
  /^Your \[On Play\] effects are negated/,
  /^If you would take damage, you may trash this Character instead\.$/,
]

const live = (s: VState) => [s.leader, s.stage, ...s.chars].filter((c): c is VCard => !!c && !isNegated(c))
const has = (s: VState, effects: Texts, t: string) => live(s).some((c) => effects.get(c.id)?.includes(t))

/** Ajusta o estado novo depois de uma jogada, efeito ou batalha. */
export function settle(prev: VState | null, next: VState, effects: Texts): VState {
  if (!prev?.started || !next.started || prev === next) return next
  let n = next
  // "Your Character cards are played rested." (Líder OP09-022).
  if (n.chars.length && n.leader && effects.get(n.leader.id)?.includes(PLAY_RESTED) && !isNegated(n.leader)) {
    const was = new Set(prev.chars.map((c) => c.uid))
    if (n.chars.some((c) => !was.has(c.uid) && !c.rested)) n = { ...n, chars: n.chars.map((c) => (was.has(c.uid) || c.rested ? c : { ...c, rested: true })) }
  }
  // Vida virada para cima que iria para a mão vai para o fundo do deck (ST13-003).
  const up = new Set(prev.life.filter((c) => c.up).map((c) => c.uid))
  if (up.size && n.hand.some((c) => up.has(c.uid)) && has(n, effects, LIFE_TO_DECK)) {
    n = { ...n, hand: n.hand.filter((c) => !up.has(c.uid)), deck: [...n.deck, ...n.hand.filter((c) => up.has(c.uid)).map((c) => ({ uid: c.uid, id: c.id }))] }
  }
  return n
}

/** Deck vazio: 'lose' perde na hora; 'win' vence (OP03-040, P-117); 'later' só perde no fim do turno (OP15-022); null = ainda há cartas. */
export function deckOut(s: VState | null, effects: Texts): 'lose' | 'win' | 'later' | null {
  if (!s?.started || s.deck.length) return null
  const t = effects.get(s.leader?.id ?? '') ?? ''
  if (/when your deck is reduced to 0, you win the game instead of losing/i.test(t)) return 'win'
  if (/you do not lose when your deck has 0 cards/.test(t)) return 'later'
  return 'lose'
}

/** O que passar para startTurn: cartas que não desviram (minha regra ou a do oponente) e o DON!! dado ao Líder. */
export function turnStart(s: VState, myAura: Aura | undefined, oppAura: Aura | undefined, byId: Map<string, Card>, effects: Texts): { noUntap?: string[]; donToLeader?: boolean } {
  const cap = Math.max(myAura?.noRefresh ?? -1, oppAura?.noRefresh ?? -1)
  const noUntap = cap < 0 ? [] : s.chars.filter((c) => c.rested && costOf(c, byId.get(c.id)?.cost ?? 0) <= cap).map((c) => c.uid)
  const donToLeader = !!s.leader && !isNegated(s.leader) && DON_TO_LEADER.test(effects.get(s.leader.id) ?? '')
  return { ...(noUntap.length ? { noUntap } : {}), ...(donToLeader ? { donToLeader } : {}) }
}

export const isTurnStart = (p: Prompt) => p.segs.some((g) => g.text.includes(TURN_START))

let sk = 0
/** "This effect can be activated at the start of your turn." (OP11-040): resolve antes de desvirar e comprar. */
export function startOfTurnPrompts(s: VState | null, opp: OppView | null, byId: Map<string, Card>, effects: Texts): Prompt[] {
  if (!s?.started) return []
  const out: Prompt[] = []
  const c: ContCtx2 = { s, opp, myTurn: true, byId, effects }
  for (const v of live(s)) {
    if (!effects.get(v.id)?.includes(TURN_START)) continue
    const seg = parseEffect(effects.get(v.id)).find((g) => g.text.includes(TURN_START))
    if (!seg?.actions.length || seg.actions.every((a) => a.cond && checkCond(a.cond, v, byId.get(v.id), c) === false)) continue
    out.push({ key: `st${++sk}`, uid: v.uid, id: v.id, timing: 'reaction', segs: [seg] })
  }
  return out
}

/** "At the start of the game, play up to 1 … Stage card from your deck" (OP13-079). */
export function gameStartPrompt(s: VState, effects: Texts): Prompt | null {
  const text = s.leader && GAME_START.exec(effects.get(s.leader.id) ?? '')?.[1]
  if (!s.leader || !text) return null
  const t = `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
  return { key: `gs${++sk}`, uid: s.leader.uid, id: s.leader.id, timing: 'reaction', segs: [{ timing: 'reaction', text: t, actions: parseActions(t, 'main') }] }
}

/** "This card in your hand cannot be played by effects." (OP12-036). */
export const noPlayByFx = (id: string, effects: Texts) => !!effects.get(id)?.includes('This card in your hand cannot be played by effects.')
