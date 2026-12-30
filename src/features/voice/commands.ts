import { G } from '../../games'
import { ONE_PIECE } from '../../games/current'
import type { CounterDef } from '../../games/types'
import type { PlayerState } from '../../shared/types'
import { clampCounter, counterValue, setCounter } from '../game/counters'

/**
 * Contadores por voz (Vida e DON!! em One Piece; GameDef.counters com `voice` nos outros jogos): do que o navegador entendeu para o que muda nos contadores.
 * Os jogadores conversam durante a partida: só vale a fala inteira ser "mesa" + comando. "Perdi uma vida" no meio da
 * conversa não muda nada. Na dúvida, não mude: repetir a frase é barato, um contador errado atrapalha a partida.
 */
export type VoiceLang = 'pt' | 'en'
export type VoiceCmd =
  | { kind: 'add'; what: What; n: number }
  | { kind: 'set'; what: What; n: number }
  | { kind: 'refresh' }
  | { kind: 'undo' }
/** Vida, DON!! e DON!! ativos em One Piece; nos outros jogos, o id do contador. */
type What = 'life' | 'don' | 'active' | (string & {})
/** `unknown`: chamou o app, mas não deu para entender o resto. `null`: conversa. */
export type Heard = VoiceCmd | 'unknown' | null

const LIFE_MAX = 20
const DON_MAX = 10

type Words = { wake: string; numbers: Record<string, number>; don: string; life: string; active: string; add: string; sub: string; use: string; ready: string; all: string; to: string; undo: string }

const WORDS: Record<VoiceLang, Words> = {
  pt: {
    // Com os jeitos como o navegador costuma escrever a palavra.
    wake: '(?:(?:ei|o|ok) )?(?:mesa|meca|messa|play ?mat|play ?mate)',
    numbers: { zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, meia: 6, sete: 7, oito: 8, nove: 9, dez: 10 },
    don: 'dons?|doms?|donn|done|dao|tom',
    life: 'vidas?',
    active: 'ativ[oa]s?',
    add: 'mais|ganhei|ganha|ganhar|coloca|colocar|coloquei|adiciona|adicionar',
    sub: 'menos|perdi|perde|perder|tira|tirar|tirei|remove|remover',
    use: 'usa|usar|usei|uso|gasta|gastar|gastei|descansa|descansar|descansei',
    ready: 'ativa|ativar|ativei',
    all: '(?:ativa|ativar|ativei|renova|renovar|renovei) (?:todos )?(?:(?:os|meus) )*',
    to: '(?:em|para|igual a) ',
    undo: 'desfaz|desfazer|desfaca',
  },
  en: {
    wake: '(?:(?:hey|ok|okay) )?(?:table|play ?mat|play ?mate)',
    numbers: { zero: 0, a: 1, one: 1, won: 1, two: 2, to: 2, too: 2, three: 3, four: 4, for: 4, five: 5, six: 6, seven: 7, eight: 8, ate: 8, nine: 9, ten: 10 },
    don: 'dons?|dawn|done|dun|down',
    life: 'life|lives|lifes',
    active: 'active',
    add: 'plus|add|gain',
    sub: 'minus|lose|remove',
    use: 'use|rest|spend',
    ready: 'activate',
    all: '(?:refresh|activate) (?:all )?(?:my )?',
    to: '(?:to|at|equals) ',
    undo: 'undo',
  },
}

const plain = (t: string, lang: VoiceLang) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // O navegador às vezes escreve o sinal: "-1 vida", "+ 2 DON".
    .replace(/(^|\s)[-−–]\s*(?=\d)/g, lang === 'pt' ? ' menos ' : ' minus ')
    .replace(/\+\s*(?=\d)/g, lang === 'pt' ? ' mais ' : ' plus ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Como as pessoas dizem números maiores (vida de Magic e Yu-Gi-Oh!); o navegador quase sempre escreve em algarismos. */
const BIG: Record<VoiceLang, Record<string, number>> = {
  pt: { quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cem: 100, quinhentos: 500, mil: 1000, 'dois mil': 2000, 'tres mil': 3000, 'quatro mil': 4000, 'oito mil': 8000 },
  en: { fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'one hundred': 100, 'five hundred': 500, 'one thousand': 1000, 'two thousand': 2000, 'three thousand': 3000, 'four thousand': 4000, 'eight thousand': 8000 },
}
/** Onde menos é melhor (prêmios), "ganhei um" e "perdi um" podem ser os dois lados: melhor não entender. O que acontece ali é "peguei". */
const TOOK: Record<VoiceLang, { took: string; plus: string; minus: string }> = {
  pt: { took: 'peguei|pega|pegar', plus: 'mais|coloca|colocar|coloquei|adiciona|adicionar', minus: 'menos|tira|tirar|tirei|remove|remover' },
  en: { took: 'took|take', plus: 'plus|add', minus: 'minus|remove' },
}

function parseCounters(rest: string, lang: VoiceLang, defs: CounterDef[]): Heard {
  const w = WORDS[lang]
  const numbers = { ...BIG[lang], ...w.numbers }
  const num = `(\\d{1,5}|${Object.keys(numbers).sort((a, b) => b.length - a.length).join('|')})`
  const toNum = (s: string | undefined) => (s === undefined ? 1 : /^\d/.test(s) ? Number(s) : numbers[s])
  const match = (re: string) => new RegExp(`^${re}$`).exec(rest)
  if (match(`(?:${w.undo})`)) return { kind: 'undo' }
  let named = false
  for (const d of defs) {
    if (!d.voice) continue
    const name = `(?:${d.voice[lang]})`
    named ||= new RegExp(`(?:^| )${name}(?: |$)`).test(rest)
    const { took, plus, minus } = TOOK[lang]
    const down = d.win !== undefined && d.win < d.start
    for (const [verbs, sign] of [[down ? plus : w.add, 1], [down ? minus : w.sub, -1], ...(d.act ? [[took, Math.sign(d.act.add)] as const] : [])] as const) {
      const m = match(`(?:${verbs}) (?:${num} )?${name}`)
      if (!m) continue
      const n = toNum(m[1])
      return n > 0 && n <= d.max ? { kind: 'add', what: d.id, n: n * sign } : 'unknown'
    }
    const m = match(`${name} (?:${w.to})?${num}`)
    if (m) {
      const n = toNum(m[1])
      return clampCounter(d, n) === n ? { kind: 'set', what: d.id, n } : 'unknown'
    }
  }
  return named ? 'unknown' : null
}

/** `defs`: contadores do jogo; null = One Piece, com DON!!. */
export function parseVoice(said: string, lang: VoiceLang, defs: CounterDef[] | null = ONE_PIECE ? null : G.counters): Heard {
  const w = WORDS[lang]
  // "1.750" e "1,750" são um número só.
  const text = plain(defs ? said.replace(/(\d)[.,](?=\d{3}\b)/g, '$1') : said, lang)
  const wake = new RegExp(`^${w.wake}(?: |$)`).exec(text)
  if (!wake) return null
  const rest = text.slice(wake[0].length).trim()
  if (defs) return parseCounters(rest, lang, defs)
  const num = `(\\d{1,2}|${Object.keys(w.numbers).join('|')})`
  // Em inglês "ativos" vem antes ("3 active DON"); em português, depois ("3 DON ativos").
  const thing = `(?:(${w.life})|(?:${w.active} )?(?:${w.don})(?: ${w.active})?)`
  const match = (re: string) => new RegExp(`^${re}$`).exec(rest)
  const toNum = (s: string | undefined) => (s === undefined ? 1 : /^\d/.test(s) ? Number(s) : w.numbers[s])
  const what = (life: string | undefined): What => (life ? 'life' : new RegExp(`(?:^| )${w.active}(?: |$)`).test(rest) ? 'active' : 'don')
  const fits = (k: What, n: number) => n <= (k === 'life' ? LIFE_MAX : DON_MAX)

  if (match(`(?:${w.undo})`)) return { kind: 'undo' }
  if (match(`${w.all}(?:${w.don})`)) return { kind: 'refresh' }
  for (const [verbs, sign] of [[w.add, 1], [w.sub, -1]] as const) {
    const m = match(`(?:${verbs}) (?:${num} )?${thing}`)
    if (!m) continue
    const n = toNum(m[1]), k = what(m[2])
    return n > 0 && fits(k, n) ? { kind: 'add', what: k, n: n * sign } : 'unknown'
  }
  for (const [verbs, sign] of [[w.use, -1], [w.ready, 1]] as const) {
    const m = match(`(?:${verbs}) ${num} (?:${w.don})`)
    if (!m) continue
    const n = toNum(m[1])
    return n > 0 && fits('active', n) ? { kind: 'add', what: 'active', n: n * sign } : 'unknown'
  }
  const m = match(`${thing} (?:${w.to})?${num}`)
  if (m) {
    const n = toNum(m[2]), k = what(m[1])
    return fits(k, n) ? { kind: 'set', what: k, n } : 'unknown'
  }
  // Só avisa que não entendeu quando parece mesmo um comando ("a mesa é grande" é conversa).
  return new RegExp(`(?:^| )(?:${w.life}|${w.don})(?: |$)`).test(rest) ? 'unknown' : null
}

/** Das leituras que o navegador oferece para a mesma fala, a primeira que é um comando. Se a melhor delas é conversa, é conversa. */
export function parseAny(alts: string[], lang: VoiceLang, defs?: CounterDef[] | null): { heard: Heard; said: string } {
  const all = alts.map((said) => ({ said, heard: parseVoice(said, lang, defs) }))
  if (!all[0]?.heard) return { heard: null, said: '' }
  return all.find((x) => x.heard && x.heard !== 'unknown') ?? all[0]
}

/** Mesmas regras dos botões + e −: DON!! novo entra ativo, e nunca há mais ativos do que DON!!. */
export function applyVoice(s: PlayerState, c: Exclude<VoiceCmd, { kind: 'undo' }>, defs: CounterDef[] | null = ONE_PIECE ? null : G.counters): PlayerState {
  if (defs) {
    const d = c.kind === 'refresh' ? undefined : defs.find((x) => x.id === c.what)
    if (!d || c.kind === 'refresh') return s
    return setCounter(s, d, c.kind === 'set' ? c.n : counterValue(s, d, defs) + c.n, defs)
  }
  const clamp = (n: number, hi: number) => Math.max(0, Math.min(hi, n))
  if (c.kind === 'refresh') return { ...s, donActive: s.don }
  const goal = (now: number) => (c.kind === 'set' ? c.n : now + c.n)
  if (c.what === 'life') return { ...s, life: clamp(goal(s.life), LIFE_MAX) }
  if (c.what === 'active') return { ...s, donActive: clamp(goal(s.donActive), s.don) }
  const don = clamp(goal(s.don), DON_MAX)
  return { ...s, don, donActive: clamp(s.donActive + Math.max(0, don - s.don), don) }
}

export const sameCounters = (a: PlayerState, b: PlayerState) => a.life === b.life && a.don === b.don && a.donActive === b.donActive && Object.entries({ ...a.extra, ...b.extra }).every(([k]) => a.extra?.[k] === b.extra?.[k])
