/**
 * Evento [Counter] usado na janela de defesa: separa o que a janela faz sozinha (custo e poder no defensor)
 * do resto do efeito ("Then, draw 1 card", "K.O. up to 1 …"), que abre na fila de efeitos antes do dano.
 */
import type { Card } from '../decks/cards'
import { checkCond, type ContCtx2 } from './contFx'
import { parseEffect, revealedFilter, type Action, type Segment } from './effects'
import { canTarget } from './targets'
import type { Prompt } from './effectRun'
import type { VCard } from './virtual'

export type CounterEvent = {
  c: VCard
  /** DON!! para usar (custo da carta + "rest N of your DON!!"). */
  cost: number
  /** Poder que o defensor ganha nesta batalha. */
  value: number
  text: string
  payTrash: number
  payDon: number
  /** O resto do efeito, para a fila. */
  extra: Segment | null
}

/** Custos que a janela de defesa cobra. */
const PANEL_PAY = (a: Action) => !!a.pay && ((a.kind === 'trashHand' && !a.filter && !a.upTo) || a.kind === 'restDon' || a.kind === 'donMinus')

/** defender: a carta que está defendendo agora (alvo do ataque ou bloqueador). */
export function counterEvent(c: VCard, card: Card | undefined, defender: VCard | null | undefined, x: ContCtx2): CounterEvent | null {
  if (card?.category !== 'Event') return null
  const seg = parseEffect(x.effects.get(c.id)).find((g) => g.timing === 'counter')
  if (!seg) return null
  const acts = seg.actions
  const src = { uid: c.uid, id: c.id }
  const cond = (a: Action) => (a.cond ? (revealedFilter(a.cond) != null ? null : checkCond(a.cond, src, card, x)) : true)
  const paid = new Set(acts.flatMap((a, i) => (PANEL_PAY(a) ? [i] : [])))
  const sum = (k: 'trashHand' | 'restDon' | 'donMinus') => [...paid].reduce((t, i) => (acts[i].kind === k ? t + (acts[i] as { n: number }).n : t), 0)
  // O poder vai direto para o defensor quando o texto deixa escolher essa carta.
  const main = acts.findIndex(
    (a) => a.kind === 'target' && a.op === 'power' && a.who === 'mine' && !a.all && !a.same && !a.long && (a.value ?? 0) > 0 && (a.need ?? []).every((n) => paid.has(n)) && cond(a) === true && !!defender && canTarget(a, defender, true, src, x),
  )
  const keep = acts.flatMap((_a, i) => (paid.has(i) || i === main ? [] : [i]))
  let sameAsMain = main >= 0
  const rest = keep.map((i): Action => {
    const a = { ...acts[i] }
    const need = a.need?.filter((n) => keep.includes(n)).map((n) => keep.indexOf(n))
    if (need?.length) a.need = need
    else delete a.need
    if (a.kind === 'target' && i > main) {
      // "that card": a carta que ganhou o poder.
      if (a.same && sameAsMain && defender) {
        delete a.same
        a.only = [defender.uid]
        a.leader = true
        a.sel = 'Leader or Character'
      } else if (!a.same) sameAsMain = false
    }
    return a
  })
  // Nada do resto vale agora ("Then, if you have 2 or less Life cards, …"): não abre a janela à toa.
  const live = rest.some((a) => cond(a) !== false) || !!seg.manual?.length
  const m = main >= 0 ? (acts[main] as { value?: number }).value : 0
  return {
    c,
    cost: (card.cost ?? 0) + sum('restDon'),
    value: m ?? 0,
    text: seg.text,
    payTrash: sum('trashHand'),
    payDon: sum('donMinus'),
    extra: live && (rest.length || seg.manual?.length) ? { ...seg, actions: rest } : null,
  }
}

/** O resto do efeito, pronto para a fila. */
export const extraPrompt = (e: CounterEvent): Prompt | null => (e.extra ? { key: `ce-${e.c.uid}`, uid: e.c.uid, id: e.c.id, timing: 'counter', segs: [e.extra] } : null)
