/**
 * Estrutura das frases de efeito: onde termina o custo, qual condição vale para cada parte,
 * qual é a descrição completa do alvo e o que o leitor não entendeu.
 */
import { parseFilter } from './cardFilter'

/** Troca [..], (..), {..} e "K.O." por letras do mesmo tamanho, para achar pontuação de verdade. */
export const mask = (t: string) => t.replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}|"[^"]*"|K\.O\.('d|'s)?/g, (x) => 'x'.repeat(x.length))

/** Fim do custo ("You may trash 1 card from your hand:" → posição depois dos dois-pontos). 0 = sem custo. */
export function costEnd(t: string): number {
  const m = /^[^:•]*:/.exec(mask(t))
  if (!m || /(?:choose|chooses|select) one:$/i.test(m[0].trim())) return 0
  return m[0].length
}

/** Começo e fim da frase que contém a posição. */
export function sentenceAt(t: string, at: number): [number, number] {
  const k = mask(t)
  let from = 0
  for (const m of k.matchAll(/\.(?:\s+|(?=x))|•\s*|:\s+/g)) {
    const p = m.index + m[0].length
    if (p <= at) from = p
    else return [from, m.index]
  }
  return [from, k.length]
}

/** Condição da frase ("Then, if you have 3 or less Life cards, …" / "… if you have 4 or less cards in your hand"). */
export function condAt(t: string, at: number): string | null {
  const [a, b] = sentenceAt(t, at)
  const s = t.slice(a, b)
  const k = mask(s)
  // A condição no começo da frase vai até a vírgula; vírgula dentro de colchetes não conta.
  const m = /^[x\s]*(?:Then, )?[Ii]f ([^,]+(?:, (?:you have|your opponent has|you and)[^,]*)*),/.exec(k)
  if (m && a + m[0].length <= at + 1) {
    const from = m[0].length - 1 - m[1].length
    return s.slice(from, from + m[1].length)
  }
  const post = /\bif ((?:you have|your Leader|your opponent has|you and your opponent)\b.*)$/.exec(k)
  if (post && a + post.index > at) return s.slice(post.index + 3).replace(/ and haven't drawn a card using this Leader's effect during this turn$/, '').trim()
  return null
}

/** A frase depende da anterior ter sido feita? ("If you do, …") */
export const ifYouDo = (t: string, at: number) => {
  const [a] = sentenceAt(t, at)
  return /^(?:Then, )?[Ii]f you do\b/.test(t.slice(a)) ? a : -1
}

const VERB =
  /\s*(?:\bcards? )?(?:\bgains?\b|\bcannot\b|\bcan (?:also )?attack\b|\bcan be\b|\bwill not\b|\bto the (?:owner's|top|bottom)\b|\bat the (?:top|bottom|start|end)\b|\bas active\b|[−–-]\d|\bbase power becomes\b|'? base power becomes|\bbecomes?\b|\bfrom your\b|\buntil\b|\bduring\b|\bor rest\b|\bor return\b|\bor place\b|\binstead\b|\bto 0\b|\bto your hand\b|\bto your opponent's\b|\bto your Life\b|, and\b(?! a cost)|\band (?!your opponent's Life|(?:a |an )?(?:\d+ )?(?:base )?(?:cost|power|type)|the <|<|without|\{|\[|\d+ (?:base )?power|Character|Stage|that has|a \[))|[,;:]|\.(?=\s|$)|•/

/** Descrição completa do alvo ("up to 1 of your opponent's rested Characters with a cost of 5 or less") e de quem é. */
export function targetAt(t: string, at: number): { side: 'mine' | 'opp' | 'any'; sel: string; n?: number; upTo: boolean } | null {
  const [, end] = sentenceAt(t, at)
  const s = t.slice(at, end)
  // "Your [X] Leader gains …", "Rest your opponent's Leader".
  const L = /^(?:give |rest )?your (opponent's )?((?:\[[^\]]*\] |\{[^}]*\} type )?Leader(?: with (?:the |a )?(?:\{[^}]*\} type|type including "[^"]*"| or )+)?)/i.exec(s)
  if (L && !/^ or /.test(s.slice(L[0].length))) return { side: L[1] ? 'opp' : 'mine', sel: L[2], n: 1, upTo: false }
  const m = /\b(?:(up to )(?:a total of )?(\d+)(?: total)?|(\d+)|(all))\s+(of your opponent's |of your |of the |your opponent's )?/i.exec(s)
  if (!m || m.index > 60) return null
  const rest = s.slice(m.index + m[0].length)
  const cut = VERB.exec(rest)
  const sel = (cut ? rest.slice(0, cut.index) : rest).replace(/^each of your opponent's /, '').replace(/^other (.*)$/, '$1 other than this Character').trim()
  if (!sel || parseFilter(sel).unknown) return null
  const of = m[5] ?? ''
  return { side: /opponent/.test(of) || /^each of your opponent's /.test(rest) ? 'opp' : /your/.test(of) ? 'mine' : 'any', sel, n: m[2] ? Number(m[2]) : m[3] ? Number(m[3]) : undefined, upTo: !!m[1] }
}

/** Pedaços que só continuam a ação anterior ou explicam uma palavra-chave: não precisam de botão próprio. */
const GLUE =
  /^(?:(?:Then, )?(?:place|trash|return|put) (?:the rest|them|it|the revealed card|the other card)\b|add (?:it|them)\b|set (?:it|them) as active|rest (?:it|them)\b|play the other card|Play \d+ card$|(?:Then, )?shuffle your deck|reveal (?:it|that card)|Reveal \d+ cards? from the top of (?:your|your opponent's) (?:deck|Life cards)$|If (?:you do|the revealed card|that card|you have|your|the number|it is|there)\b[^,]*$|up to \d+ of (?:your|your opponent's) [^,]*$|The selected|and$|your$|Choose one|choose one|by your opponent|Activate this card|O\.\] effect|you may play (?:that|this) card)/i

/** Partes do texto que o app não faz sozinho (o jogador resolve na mão). `found` = trecho de cada ação reconhecida. */
export function manualParts(text: string, found: { at: number; end: number }[]): string[] {
  const t = text.replace(/\([^)]*\)/g, (x) => ' '.repeat(x.length))
  const k = mask(t)
  const cuts = [0]
  for (const m of k.matchAll(/\.(?=\s|$)|:\s|,? and (?=trash|rest\b|draw|play|place|return|add|x+ up|give|set|your opponent (?!have|has))|•/g)) cuts.push(m.index, m.index + m[0].length)
  cuts.push(k.length)
  const out: string[] = []
  for (let i = 0; i < cuts.length - 1; i += 2) {
    const [a, b] = [cuts[i], cuts[i + 1]]
    const raw = t.slice(a, b)
    // Tira etiquetas ([Once Per Turn], [DON!! x1]) e símbolos de custo do começo.
    const c = raw.replace(/^[\s\-•/]*(?:\[(?:Once Per Turn|DON!! x\d+|Your Turn|Opponent's Turn|Main|Counter|Blocker|Rush|Trigger|Double Attack|Banish|Unblockable)\]\s*\/?\s*)*/, '').trim()
    if (c.replace(/[^a-zA-Z]/g, '').length < 4 || GLUE.test(c)) continue
    if (!found.some((f) => f.at < b && f.end > a + 3)) out.push(c)
  }
  return out
}
