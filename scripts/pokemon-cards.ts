// Gera o catálogo de Pokémon (public/pokemon/cards.json e public/pokemon/text/<coleção>.json).
// Uso: npx tsx scripts/pokemon-cards.ts <pasta do PokemonTCG/pokemon-tcg-data> <pasta do tcgdex/cards-database>
// O primeiro dá os códigos das cartas (os mesmos das fotos); o segundo, licença MIT, dá os nomes e textos em português.
// Saiu coleção nova: baixe os dois de novo, rode este e depois scripts/pokemon-index.ts.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [ptcg, dex] = process.argv.slice(2)
const OUT = 'public/pokemon'

/** Lê um literal de objeto do TypeScript (só dados: textos, números, listas e objetos), sem executar nada. */
function literal(s: string, i: number): unknown {
  const ws = () => {
    for (;;) {
      while (/\s/.test(s[i])) i++
      if (s.startsWith('//', i)) i = s.indexOf('\n', i)
      else if (s.startsWith('/*', i)) i = s.indexOf('*/', i) + 2
      else return
    }
  }
  const str = () => {
    const q = s[i++]
    let out = ''
    while (s[i] !== q) {
      if (s[i] !== '\\') out += s[i++]
      else {
        const e = s[i + 1]
        if (e === 'u') {
          out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16))
          i += 6
        } else {
          out += e === 'n' ? '\n' : e === 't' ? ' ' : e
          i += 2
        }
      }
      if (i > s.length) throw new Error('texto sem fim')
    }
    i++
    return out
  }
  const word = () => {
    const m = /^[\w$.-]+/.exec(s.slice(i, i + 80))
    if (!m) throw new Error(`não entendi: ${s.slice(i, i + 40)}`)
    i += m[0].length
    return m[0]
  }
  const value = (): unknown => {
    ws()
    const c = s[i]
    if (c === '"' || c === "'" || c === '`') {
      let out = str()
      for (ws(); s[i] === '+'; ws()) {
        i++
        ws()
        out += str()
      }
      return out
    }
    if (c === '[' || c === '{') {
      const end = c === '[' ? ']' : '}'
      const list: unknown[] = []
      const obj: Record<string, unknown> = {}
      i++
      for (;;) {
        ws()
        if (s[i] === ',') i++
        else if (s[i] === end) {
          i++
          return c === '[' ? list : obj
        } else if (c === '[') list.push(value())
        else {
          const k = /["']/.test(s[i]) ? str() : word()
          ws()
          if (s[i] === ':') {
            i++
            obj[k] = value()
          } else obj[k] = undefined
        }
      }
    }
    const w = word()
    return /^-?[\d.]+$/.test(w) ? Number(w) : w === 'true' ? true : w === 'false' ? false : undefined
  }
  return value()
}
const readTs = (file: string) => {
  const s = readFileSync(file, 'utf8')
  const m = /const \w+\s*:\s*\w+\s*=\s*/.exec(s)
  if (!m) throw new Error(file)
  return literal(s, m.index + m[0].length) as never
}

type L = { en?: string; pt?: string; 'pt-br'?: string }
type DexSet = { id: string; name: L; abbreviations?: { official?: string }; releaseDate: string }
type DexCard = { name: L; abilities?: { type?: string; name: L; effect: L }[]; attacks?: { name: L; effect?: L }[]; effect?: L; item?: { name: L; effect: L } }
type Raw = {
  id: string; name: string; supertype: string; subtypes?: string[]; hp?: string; types?: string[]; evolvesFrom?: string; rules?: string[]
  abilities?: { name: string; text: string; type: string }[]
  attacks?: { name: string; cost?: string[]; damage?: string; text?: string }[]
  weaknesses?: { type: string; value: string }[]; resistances?: { type: string; value: string }[]
  retreatCost?: string[]; number: string; rarity?: string; regulationMark?: string; legalities?: Record<string, string>
}
type RawSet = { id: string; name: string; ptcgoCode?: string; releaseDate: string; printedTotal: number }

const pt = (l?: L) => l?.['pt-br'] ?? l?.pt
const key = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '')

// ------------------------------------------------- TCGdex: coleções pelo nome e pela sigla
const dexSets: { set: DexSet; dir: string }[] = []
for (const serie of readdirSync(join(dex, 'data'))) {
  const d = join(dex, 'data', serie)
  if (!statSync(d).isDirectory() || serie.includes('Pocket')) continue
  for (const f of readdirSync(d)) if (f.endsWith('.ts') && existsSync(join(d, f.slice(0, -3)))) dexSets.push({ set: readTs(join(d, f)), dir: join(d, f.slice(0, -3)) })
}
const ALIAS: Record<string, string> = { base1: 'Base Set', hgss1: 'HeartGold SoulSilver', svp: 'SVP Black Star Promos', mep: 'MEP Black Star Promos', sve: 'Scarlet & Violet Energy', mee: 'Mega Evolution Energy', base6: 'Legendary Collection', me55c: '30th Classic Collection', sv3pt5: '151', basep: 'Wizards Black Star Promos', cel25c: 'Celebrations' }
/** Galerias que no TCGdex ficam dentro da coleção principal. */
const PARENT: [RegExp, string][] = [[/(tg|gg)$/, ''], [/sv$/, '']]
const norm = (n: string) => n.replace(/^0+(?=\d)/, '').toUpperCase()

const rawSets = (JSON.parse(readFileSync(join(ptcg, 'sets/en.json'), 'utf8')) as RawSet[]).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.id.localeCompare(b.id))
const byName = new Map(dexSets.map((x) => [key(x.set.name.en ?? ''), x]))
function dexOf(s: RawSet) {
  const hit = byName.get(key(ALIAS[s.id] ?? s.name)) ?? byName.get(key(s.name.replace(/^(HS|EX)\W+/, '')))
  if (hit) return hit
  for (const [re, to] of PARENT) {
    const p = re.test(s.id) && rawSets.find((x) => x.id === s.id.replace(re, to))
    if (p) return byName.get(key(p.name))
  }
}

// ------------------------------------------------- textos
const TYPE_PT: Record<string, string> = { Grass: 'Planta', Fire: 'Fogo', Water: 'Água', Lightning: 'Raios', Psychic: 'Psíquico', Fighting: 'Luta', Darkness: 'Escuridão', Metal: 'Metal', Dragon: 'Dragão', Fairy: 'Fada', Colorless: 'Incolor', Free: 'Sem custo' }
const typeName = (t: string, br: boolean) => (br ? (TYPE_PT[t] ?? t) : t)
const costText = (cost: string[] = [], br: boolean) => {
  const n = new Map<string, number>()
  for (const c of cost) n.set(c, (n.get(c) ?? 0) + 1)
  return [...n].map(([t, k]) => (t === 'Free' ? typeName(t, br) : `${k} ${typeName(t, br)}`)).join(' + ')
}
/** Texto da carta numa língua. Em português, o que a fonte não tem fica em inglês. */
function cardText(c: Raw, d: DexCard | undefined, br: boolean): string {
  const out: string[] = []
  const say = (l: L | undefined, en: string | undefined) => (br ? pt(l) : undefined) ?? en ?? ''
  c.abilities?.forEach((a, i) => out.push(`[${br && /ability/i.test(a.type) ? 'Habilidade' : a.type}] ${say(d?.abilities?.[i]?.name, a.name)}: ${say(d?.abilities?.[i]?.effect, a.text)}`))
  c.attacks?.forEach((a, i) => {
    const same = d?.attacks?.length === c.attacks!.length ? d.attacks[i] : undefined
    const head = [say(same?.name, a.name), costText(a.cost, br) && `(${costText(a.cost, br)})`, a.damage].filter(Boolean).join(' ')
    const text = a.text ? say(same?.effect, a.text) : ''
    out.push(text ? `${head}: ${text}` : head)
  })
  if (c.supertype !== 'Pokémon' && c.rules?.length) {
    // A última linha é a regra geral do tipo de carta ("You may play any number of Item cards…"), igual em todas.
    const own = c.rules.filter((r) => !/^(You (may|can) play|Attach a Pokémon Tool|This card stays in play)/.test(r))
    const ptx = br ? pt(d?.effect) : undefined
    out.push(...(ptx ? [ptx] : own.length ? own : c.rules))
  }
  if (c.supertype === 'Pokémon') {
    const w = c.weaknesses?.map((x) => `${typeName(x.type, br)} ${x.value}`).join(', ')
    const r = c.resistances?.map((x) => `${typeName(x.type, br)} ${x.value}`).join(', ')
    out.push([w && `${br ? 'Fraqueza' : 'Weakness'}: ${w}`, r && `${br ? 'Resistência' : 'Resistance'}: ${r}`, `${br ? 'Recuo' : 'Retreat'}: ${c.retreatCost?.length ?? 0}`].filter(Boolean).join(' · '))
  }
  return out.join('\n')
}

// ------------------------------------------------- cartas
type Row = { c: Raw; set: string; id: string; ptName?: string; sig: string; std: boolean; exp: boolean }
const rows: Row[] = []
const texts: Record<string, Record<string, [string, string?]>> = {}
const sets: unknown[] = []
/** Marcas de regulamentação que valem no Standard (rotação de 2026). */
const STANDARD = new Set(['H', 'I', 'J'])
const basicEnergy = (c: Raw) => c.supertype === 'Energy' && c.subtypes?.includes('Basic')
const cleanName = (c: Raw) => (basicEnergy(c) ? c.name.replace(/^Basic /, '') : c.name)

for (const s of rawSets) {
  const cards = JSON.parse(readFileSync(join(ptcg, 'cards/en', `${s.id}.json`), 'utf8')) as Raw[]
  const d = dexOf(s)
  const dexCards = new Map<string, DexCard>()
  if (d)
    for (const f of readdirSync(d.dir)) {
      if (!f.endsWith('.ts')) continue
      try {
        dexCards.set(norm(f.slice(0, -3)), readTs(join(d.dir, f)))
      } catch (e) {
        console.warn('texto ignorado', d.dir, f, String(e))
      }
    }
  let hits = 0
  const text: Record<string, [string, string?]> = {}
  for (const c of cards) {
    // "cel25c-2_A": o sublinhado separa arte alternativa no app, então sai do código (a foto o recoloca, em pokemon.ts).
    const id = c.id.replace('_', '')
    if (!/^[a-z0-9]+-[A-Za-z0-9]+$/.test(id)) continue
    const x = dexCards.get(norm(c.number)) ?? dexCards.get(norm(c.number.replace(/^[A-Z]+0*/, '')))
    // Confere que é a mesma carta: a numeração das duas fontes pode diferir.
    const ok = x && key(x.name.en ?? '').slice(0, 5) === key(cleanName(c)).slice(0, 5) ? x : undefined
    if (ok) hits++
    const en = cardText(c, undefined, false)
    const br = cardText(c, ok, true)
    text[id.slice(s.id.length + 1)] = br === en ? [en] : [en, br]
    const ptName = pt(ok?.name)
    const sig = c.supertype === 'Pokémon' ? [c.name, c.hp, ...(c.attacks ?? []).map((a) => `${a.name}${a.cost?.join('')}${a.damage ?? ''}`), ...(c.abilities ?? []).map((a) => a.name)].join('|') : `${c.supertype}|${cleanName(c)}`
    rows.push({ c, set: s.id, id, sig, ...(ptName && ptName !== cleanName(c) && { ptName }), std: STANDARD.has(c.regulationMark ?? ''), exp: s.releaseDate >= '2011/04/25' })
  }
  texts[s.id] = text
  sets.push([s.id, s.ptcgoCode ?? s.id.toUpperCase(), s.name, pt(d?.set.name) ?? '', s.releaseDate.replaceAll('/', '-'), s.printedTotal])
  if (hits < cards.length * 0.9) console.log(`${s.id} ${s.name}: ${hits}/${cards.length} com português${d ? '' : ' (coleção não achada)'}`)
}

// Mesma carta em coleções diferentes: conta junto na coleção e na legalidade; a referência é a primeira impressão.
const groups = new Map<string, Row[]>()
for (const r of rows) groups.set(r.sig, [...(groups.get(r.sig) ?? []), r])
const RARE = [...new Set(rows.map((r) => r.c.rarity ?? ''))]
const SUB = [...new Set(rows.flatMap((r) => r.c.subtypes ?? []))]
const TYPES = Object.keys(TYPE_PT).slice(0, 11)
const CAT = ['Pokémon', 'Trainer', 'Energy']
const energyType = (c: Raw) => (c.supertype === 'Energy' ? TYPES.filter((t) => cleanName(c).startsWith(t)) : [])
const table = rows.map((r) => {
  const g = groups.get(r.sig)!
  const legal = g.some((x) => x.std) || basicEnergy(r.c) ? 2 : g.some((x) => x.exp) ? 1 : 0
  const row: unknown[] = [
    r.id, cleanName(r.c), CAT.indexOf(r.c.supertype), (r.c.types ?? energyType(r.c)).map((t) => TYPES.indexOf(t)), (r.c.subtypes ?? []).map((x) => SUB.indexOf(x)),
    Number(r.c.hp) || 0, RARE.indexOf(r.c.rarity ?? ''), legal, g[0].id === r.id ? 0 : g[0].id, r.ptName ?? 0, r.c.evolvesFrom ?? 0,
  ]
  while (row.at(-1) === 0) row.pop()
  return row
})
mkdirSync(join(OUT, 'text'), { recursive: true })
writeFileSync(join(OUT, 'cards.json'), JSON.stringify({ sets, rarities: RARE, subtypes: SUB, types: TYPES, cards: table }))
for (const [id, t] of Object.entries(texts)) writeFileSync(join(OUT, 'text', `${id}.json`), JSON.stringify(t))
console.log(rows.length, 'cartas,', groups.size, 'diferentes,', rows.filter((r) => r.ptName).length, 'com nome em português,', sets.length, 'coleções')
