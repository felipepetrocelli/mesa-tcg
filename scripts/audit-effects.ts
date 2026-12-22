/**
 * Auditoria de todos os efeitos de carta (agente card-effects).
 * Lê o texto de todas as cartas (tests/fixtures/effects.json) e lista o que o app NÃO faz sozinho:
 * - partes de efeito sem ação ou com trecho manual ("✋ Faça à mão");
 * - filtros de carta que o leitor não entende (ex.: um tipo escrito diferente);
 * - frases "would … instead" (ficar em campo) que não viraram regra;
 * - frases "When …" (reações) que não viraram regra;
 * - frases contínuas que nenhuma parte do jogo lê (poder/custo, reação, "instead" ou regra de fieldRules.ts);
 * - condições sobre "the revealed card / that card" sem nada antes que revele a carta.
 * Uso: npx tsx scripts/audit-effects.ts [--all]   (--all mostra cada item)
 */
import fs from 'node:fs'
import { lookFilter, parseEffect } from '../src/features/game/effects'
import { parseFilter } from '../src/features/game/cardFilter'
import { replaceRules } from '../src/features/game/replace'
import { contRules, contSentences, RX } from '../src/features/game/contFx'
import { RULE_TEXTS } from '../src/features/game/fieldRules'
import { missedReactions, reactionsOf } from '../src/features/game/reactions'

export type Audit = { segs: number; noAction: string[]; manual: string[]; unknownFilter: string[]; missedReplace: string[]; missedReactions: string[]; revealNoSource: string[]; unreadContinuous: string[] }

/** Palavra-chave impressa sozinha ([Blocker]): hasKeyword já vê. */
const PRINTED = /^(\[[^\]]+\]\s*)+\.?$/
/** Frase sem efeito, só traço. */
const EMPTY = /^[-–—]$/
const bare = (s: string) => s.replace(/^(\[(?:DON!! x\d+|Your Turn|Opponent's Turn|Once Per Turn)\]\s*)+/, '')
function readSomewhere(s: string): boolean {
  const t = bare(s)
  if (PRINTED.test(s) || EMPTY.test(s) || RULE_TEXTS.some((r) => r.test(t))) return true
  if (RX.test(t)) return reactionsOf(s).length > 0
  if (/\bwould\b.*\binstead\b|^Once per turn, this Character cannot be K\.O\.'d/.test(t)) return replaceRules(s).length > 0
  // "If there is a [X] Character, this effect is negated": condição da frase anterior (replace.ts).
  if (/^If there is a \[[^\]]+\] Character, this effect is negated\.?$/.test(t)) return true
  return contRules(s).length > 0
}

export function auditEffects(cards: Record<string, [string | null, string | null]>): Audit {
  const out: Audit = { segs: 0, noAction: [], manual: [], unknownFilter: [], missedReplace: [], missedReactions: [], revealNoSource: [], unreadContinuous: [] }
  for (const [id, [effect, trigger]] of Object.entries(cards)) {
    for (const s of parseEffect(effect, trigger)) {
      if (s.timing === 'continuous') continue
      out.segs++
      if (s.text.trim() && !s.actions.length) out.noAction.push(`${id} [${s.timing}] ${s.text}`)
      if (s.manual?.length) out.manual.push(`${id} [${s.timing}] ${s.manual.join(' | ')}`)
      s.actions.forEach((a, i) => {
        // A carta revelada tem que vir de algum lugar: o app revela (revealTop) ou o oponente mostra (oppAsk).
        if (a.cond && /^(?:the revealed card|that card)\b/.test(a.cond) && !s.actions.slice(0, i).some((b) => b.kind === 'revealTop' || b.kind === 'oppAsk'))
          out.revealNoSource.push(`${id} ${a.kind}: ${a.cond}`)
      })
      for (const a of s.actions as Record<string, unknown>[])
        for (const k of ["filter", "sel"])
          if (typeof a[k] === 'string' && a[k] && !/^this (?:Character|Leader|Stage)$/.test(a[k] as string) && parseFilter(lookFilter(a[k] as string)).unknown) out.unknownFilter.push(`${id} ${a.kind}.${k}: ${a[k]}`)
    }
    for (const s of contSentences(effect)) if (!readSomewhere(s)) out.unreadContinuous.push(`${id}: ${s}`)
    const miss: string[] = []
    replaceRules(effect, miss)
    for (const m of miss) out.missedReplace.push(`${id}: ${m}`)
    for (const m of missedReactions(effect)) out.missedReactions.push(`${id}: ${m}`)
  }
  return out
}

const isMain = process.argv[1] && /audit-effects/.test(process.argv[1])
if (isMain) {
  const cards = JSON.parse(fs.readFileSync(new URL('../tests/fixtures/effects.json', import.meta.url), 'utf8'))
  const a = auditEffects(cards)
  const all = process.argv.includes('--all')
  console.log(`Partes de efeito: ${a.segs}`)
  for (const k of ['noAction', 'manual', 'unknownFilter', 'missedReplace', 'missedReactions', 'revealNoSource', 'unreadContinuous'] as const) {
    console.log(`${k}: ${a[k].length}`)
    for (const x of all ? a[k] : a[k].slice(0, 10)) console.log('  ' + x.slice(0, 220))
  }
}
