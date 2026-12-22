/**
 * Tradução na hora de mostrar. O código, os dados salvos e as mensagens entre jogadores continuam em português;
 * o texto só troca quando vai para a tela (ver jsx-runtime.ts). Assim o registro da partida de um amigo brasileiro
 * aparece em inglês para quem usa o app em inglês, e vice-versa.
 */

/** Emoji, espaço e pontuação nas pontas não entram na chave: "🏅 Ranking:" e "Ranking" são a mesma. */
const LEAD = /^[^\p{L}\p{N}{}()[\]"“”'+−$]+/u
const TAIL = /[^\p{L}\p{N}{}()[\]"“”'+%]+$/u

/** [começo solto, texto da chave, fim solto]. O "!!" de DON!! faz parte do nome. */
export function split(t: string): [string, string, string] {
  const lead = LEAD.exec(t)?.[0] ?? ''
  const rest = t.slice(lead.length)
  let tail = TAIL.exec(rest)?.[0] ?? ''
  if (tail.startsWith('!!') && /DON$/.test(rest.slice(0, rest.length - tail.length))) tail = tail.slice(2)
  return [lead, rest.slice(0, rest.length - tail.length), tail]
}

type Pattern = { re: RegExp; to: string; probe: string; weight: number }
export type Translator = (text: string) => string

const PT = /[ãõçáéíóúâêôà]|\b(e|de|do|da|em|na|no|com|para|pelos?|pelas?|que|ou|seu|sua|um|uma)\b/
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
const flip = (t: string) => (t[0] === t[0].toLowerCase() ? t[0].toUpperCase() : t[0].toLowerCase()) + t.slice(1)
const HOLE = /\{n?\}/

/** "Faltam {} cartas" → expressão que casa "Faltam 3 cartas". {} = qualquer texto, {n} = só número. */
function compile(key: string, to: string): Pattern {
  const lits = key.split(/\{n?\}/)
  const holes = key.match(/\{n?\}/g) ?? []
  let src = '^'
  lits.forEach((lit, i) => {
    let l = lit
    // Trecho vazio no começo, no fim ou entre espaços: o espaço ao lado também pode faltar.
    const before = holes[i - 1]
    const after = holes[i]
    if (before) {
      // "ativo{}{}": o primeiro é o "s" do plural.
      const plural = lit === '' && !!after && /\p{L}$/u.test(lits[i - 1])
      const cap = before === '{n}' ? '(\\d[\\d.,]*)' : plural ? '(s?)' : '(.*?)'
      const lead = lits[i - 1]
      const spaceL = before === '{}' && / $/.test(lead) && (i - 1 > 0 || lead.length > 1)
      const spaceR = before === '{}' && i === 1 && !lead && l.startsWith(' ')
      if (spaceL) src += l === '' || l.startsWith(' ') ? `(?:\\s${cap})?` : `\\s${cap}`
      else if (spaceR) {
        src += `(?:${cap}\\s)?`
        l = l.slice(1)
      } else src += cap
    }
    if (after === '{}' && / $/.test(l) && (i > 0 || l.length > 1)) l = l.slice(0, -1)
    src += esc(l).replace(/ /g, '\\s+')
  })
  const probe = lits.map((l) => l.trim()).sort((a, b) => b.length - a.length)[0]
  return { re: new RegExp(src + '$', 'is'), to, probe: probe.toLowerCase(), weight: lits.join('').length + holes.filter((h) => h === '{n}').length }
}

/** Palavras soltas nos filtros de carta montados pelo app ("Alabasta Personagem ou Evento, poder ≤ 5000"). */
const WORDS: [RegExp, string][] = [
  [/\bPersonagens\b/g, 'Characters'],
  [/\bPersonagem\b/g, 'Character'],
  [/\bEvento\b/g, 'Event'],
  [/\bEstágio\b/g, 'Stage'],
  [/\bLíder\b/g, 'Leader'],
  [/ exceto /g, ' other than '],
  [/ ou /g, ' or '],
  [/\btipo com "/g, 'type including "'],
  [/\bcom \[/g, 'with ['],
  [/\bpoder ([≤≥])/g, 'power $1'],
  [/\bcusto ([≤≥])/g, 'cost $1'],
]
/** Onde separar frases emendadas, do corte mais forte ao mais fraco. */
const SEPS = [/\n+/, /(?<!K\.O|DON!|DON)[.!?…] | · | × |→|—/, /: /, / ?\([^()]*\)/, /; /, /, | \+ | \/ /]

export function makeTranslator(dict: Record<string, string>): Translator {
  const exact = new Map<string, string>()
  const patterns: Pattern[] = []
  for (const [k, v] of Object.entries(dict)) {
    if (HOLE.test(k)) patterns.push(compile(k, v))
    else exact.set(k, v)
  }
  patterns.sort((a, b) => b.weight - a.weight)
  const cache = new Map<string, string>()

  /** Tradução da frase inteira, ou null. */
  const whole = (t: string, depth: number): string | null => {
    const e = exact.get(t)
    if (e !== undefined) return e
    const f = exact.get(flip(t))
    if (f !== undefined) return flip(f)
    const low = t.toLowerCase()
    for (const p of patterns) {
      if (!low.includes(p.probe)) continue
      const m = p.re.exec(t)
      if (!m) continue
      const got = m.slice(1).map((x) => (x ? hole(x, depth + 1) : ''))
      // Modelo curto pegando uma frase que ainda não tem tradução: melhor deixar em português do que misturar.
      if (p.weight < 14 && m.slice(1).some((x, i) => x && got[i] === x && (PT.test(x) || /^\p{Ll}/u.test(x)) && x.trim().split(/\s+/).length > 2)) continue
      let i = 0
      const out = p.to.replace(/\{(\d?)\}/g, (_, n: string) => got[n ? Number(n) - 1 : i++] ?? '')
      return out.replace(/ {2,}/g, ' ').replace(/ +([.,;:!?])/g, '$1').trim()
    }
    return null
  }
  const hole = (t: string, depth: number): string => {
    const r = run(t, depth)
    return r === t ? WORDS.reduce((s, [re, to]) => s.replace(re, to), t) : r
  }
  const run = (text: string, depth: number): string => {
    if (depth > 20 || !/\p{L}{2}/u.test(text)) return text
    // O nome da carta no fim pode ter ponto e parênteses ("Mr.0(Crocodile)"): sai antes de tudo.
    const tag = /^(.*\S)( \(efeito de )(?!.*, virou 1 vida)(.+)(\)[^\p{L}\p{N}]*)$/su.exec(text)
    if (tag) return run(tag[1], depth + 1) + ' (effect of ' + tag[3] + tag[4]
    const [lead, mid, tail] = split(text)
    const rest = mid + tail
    const a = whole(mid.replace(/\s+/g, ' '), depth)
    if (a !== null) return lead + a + tail
    // A pontuação do fim às vezes faz parte do modelo ("… Clique em Salvar.{}").
    if (tail.trim()) {
      const b = whole(rest.trim().replace(/\s+/g, ' '), depth)
      if (b !== null) return lead + b + (/\s+$/.exec(rest)?.[0] ?? '')
    }
    // Frases emendadas: cada pedaço por si.
    for (const sep of SEPS) {
      const m = sep.exec(text)
      const after = m ? text.slice(m.index + m[0].length) : ''
      if (!m || (!m.index && !after)) continue
      // O resto volta inteiro para a busca: pode ser uma frase que tem esse mesmo separador.
      return run(text.slice(0, m.index), depth + 1) + (m[0].includes('(') ? run(m[0], depth + 1) : m[0]) + run(after, depth + 1)
    }
    // "(efeito de Nami)" sozinho: tenta o que está dentro.
    const inner = /^(\s*\()([^()]+)(\)\s*)$/.exec(text)
    return inner ? inner[1] + run(inner[2], depth + 1) + inner[3] : text
  }

  return (text) => {
    if (!text) return text
    const hit = cache.get(text)
    if (hit !== undefined) return hit
    const out = run(text, 0)
    if (cache.size > 5000) cache.clear()
    cache.set(text, out)
    return out
  }
}
