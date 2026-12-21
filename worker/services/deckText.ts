/** Extrai a lista de cartas ("N ID" por linha) do HTML de uma página de deck de outro site. */

const ID = '(?:OP|ST|EB|PRB|P)\\d{0,2}-\\d{3}'

/** Tira as tags do HTML, mantendo uma linha por bloco. */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|\/div|\/li|\/tr|\/p|\/h\d|\/a)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
}

const total = (lines: string[]) => lines.reduce((a, l) => a + Number(l.match(/^\d+/)?.[0] ?? 0), 0)
const okSize = (lines: string[]) => lines.length >= 3 && total(lines) >= 30 && total(lines) <= 70

export function extractDeckText(html: string): string | null {
  // 1. Atributos de quantidade e código no mesmo elemento (Limitless: data-count="4" data-id="EB02-017").
  const attr: string[] = []
  for (const m of html.matchAll(/<[^>]*\bdata-(?:count|qty|quantity|amount)="(\d{1,2})"[^>]*>/gi)) {
    const id = m[0].match(new RegExp(`data-(?:id|card-id|card|code)="(${ID})"`, 'i'))
    if (id) attr.push(`${m[1]} ${id[1]}`)
  }
  if (okSize(attr)) return attr.join('\n')
  // 2. Lista no formato do simulador embutida na página ("4xOP01-016").
  const sim = [...html.matchAll(new RegExp(`(?<![\\w-])(\\d{1,2})x(${ID})(?![\\w-])`, 'g'))].map((m) => `${m[1]}x${m[2]}`)
  if (okSize(sim)) return sim.join('\n')
  // 3. Texto da página: linhas com quantidade e código (ex.: "4 Nami (EB02-017)").
  const lines = htmlToText(html).split('\n')
  const out: string[] = []
  const seen = new Set<string>()
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    let line: string | null = null
    if (new RegExp(ID).test(l) && /^\d{1,2}\b/.test(l)) line = l
    else if (/^\d{1,2}$/.test(l) && i + 1 < lines.length) {
      const near = lines.slice(i + 1, i + 3).join(' ')
      if (new RegExp(ID).test(near)) line = `${l} ${near}`
    }
    if (!line) continue
    // A mesma carta aparece de novo (galeria de imagens etc.): fica só a primeira vez.
    const id = line.match(new RegExp(ID))![0]
    if (seen.has(id)) continue
    seen.add(id)
    out.push(line)
  }
  return okSize(out) ? out.join('\n') : null
}
