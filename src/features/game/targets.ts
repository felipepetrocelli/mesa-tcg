/**
 * Uma carta em campo pode ser escolhida por este efeito? Um lugar só para a janela de efeitos, o robô e os testes:
 * confere a descrição completa do alvo (poder, custo, tipo, atributo, [Blocker]…) e as proteções da carta.
 */
import type { Card } from '../decks/cards'
import { matchFilter, parseFilter } from './cardFilter'
import { fieldMatches } from './conditions'
import { checkCond, KW, type ContCtx2 } from './contFx'
import { isNegated } from './effectRun'
import type { Action } from './effects'
import { REMOVE_OPS } from './replace'
import { hasKw, powerOf } from './rules'
import type { VCard } from './virtual'

const NO_REMOVE = "All of your opponent's Characters cannot be removed from the field by your effects."
export type TargetAction = Extract<Action, { kind: 'target' }>
/** Quem está usando o efeito: a carta (uid no campo e id de catálogo). */
export type FxSource = { uid: string; id: string }

/** A descrição do alvo vale agora ("If …, select … with a cost of 6 or less instead"). */
export function selNow(a: TargetAction, src: VCard, c: ContCtx2): { sel?: string; maxCost?: number } {
  if (a.better && checkCond(a.better.cond, src, c.byId.get(src.id), c) === true) return { sel: a.better.sel, maxCost: a.better.maxCost }
  return { sel: a.sel, maxCost: a.maxCost }
}

/** Palavras do alvo sem nomes e tipos: serve para saber se ele aceita Estágio ou Líder. */
const words = (sel: string) => sel.replace(/\[[^\]]*\]|\{[^}]*\}|"[^"]*"/g, '')
export const wantsStage = (sel?: string) => !!sel && (/Stage/.test(words(sel)) || !/Character|Leader/.test(words(sel)))
export const wantsLeader = (a: TargetAction, sel?: string) => !!a.leader || (!!sel && (/Leader/.test(words(sel)) || !/Character|Stage/.test(words(sel))))

/** Proteções da carta contra este efeito. byOpp: o efeito é do oponente do dono da carta. */
export function isProtected(v: VCard, op: string, byOpp: boolean, srcCard: Card | undefined): boolean {
  const has = (k: string) => !!v.ck?.includes(k) || !!v.tags?.some((t) => t.t === k)
  if (byOpp && REMOVE_OPS.includes(op) && has(KW.noRemoveOpp)) return true
  if (byOpp && op === 'rest' && has(KW.noRestFx)) return true
  if (op === 'rest' && has('Não pode descansar')) return true
  if (op !== 'ko') return false
  if (has(KW.noKoFx) || (byOpp && has(KW.noKoFxOpp))) return true
  // "cannot be K.O.'d by effects of Characters without the <Special> attribute".
  return (v.ck ?? []).some((k) => {
    if (!k.startsWith(`${KW.noKoFx}: `)) return false
    const f = parseFilter(k.slice(KW.noKoFx.length + 2))
    return !!srcCard && !f.unknown && matchFilter(f, srcCard)
  })
}

/** mine: a carta está no campo de quem usa o efeito. c é visto por quem usa o efeito. */
export function canTarget(a: TargetAction, v: VCard, mine: boolean, src: FxSource, c: ContCtx2): boolean {
  const cd = c.byId.get(v.id)
  if (!cd) return false
  if (isProtected(v, a.op, !mine, c.byId.get(src.id))) return false
  if (a.only && !a.only.includes(v.uid)) return false
  // "All of your opponent's Characters cannot be removed from the field by your effects." (Líder OP14-079).
  if (!mine && REMOVE_OPS.includes(a.op) && c.s.chars.concat(c.s.leader ?? []).some((x) => c.effects.get(x.id)?.includes(NO_REMOVE) && !isNegated(x)) && cd.category === 'Character') return false
  if (a.minDon && (v.don ?? 0) < a.minDon) return false
  // Só cartas em que o efeito faz algo: desvirar só as viradas, descansar só as ativas.
  if (a.op === 'active' && !v.rested) return false
  if (a.op === 'rest' && v.rested) return false
  const now = selNow(a, src, c)
  if (now.sel) {
    if (fieldMatches(v, now.sel, c, mine, src.uid) !== true) return false
  } else {
    if (now.maxCost != null && fieldMatches(v, `card with a cost of ${now.maxCost} or less`, c, mine, src.uid) !== true) return false
    if (a.maxPower != null && powerOf(v, cd, mine === c.myTurn) > a.maxPower) return false
    if (a.maxBase != null && (cd.power ?? 0) > a.maxBase) return false
    if (a.rested && !v.rested) return false
    if (a.noEffect && (c.effects.get(v.id) ?? '').trim()) return false
    if (a.filter?.trim() && fieldMatches(v, a.filter, c, mine, src.uid) === false) return false
  }
  if (a.costEqDon && fieldMatches(v, `card with a cost of ${v.don ?? 0}`, c, mine, src.uid) !== true) return false
  return true
}

/** "This Character cannot be K.O.'d in battle" (todas ou só "by <filtro> attacks"): vale contra este atacante? */
export function noKoInBattle(v: VCard, attacker: Card | undefined, effects: Map<string, string | null>): boolean {
  if (hasKw(v, effects.get(v.id), KW.noKoBattle)) return true
  return (v.ck ?? []).some((k) => {
    if (!k.startsWith(`${KW.noKoBattle}: `)) return false
    const f = parseFilter(k.slice(KW.noKoBattle.length + 2))
    return !!attacker && !f.unknown && matchFilter(f, attacker, { effect: effects.get(attacker.id) })
  })
}
