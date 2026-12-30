import type { Card } from '../../features/decks/cards'
import { LANG } from '../../i18n'
import { assetUrl, fold, setCardPt } from '../kit'
import type { DeckList, Filter, GameData } from '../types'

/** Catálogo gerado por scripts/pokemon-cards.ts (formato explicado lá). */
type Raw = {
  sets: [id: string, code: string, name: string, pt: string, date: string, printed: number | null][]
  rarities: string[]
  subtypes: string[]
  types: string[]
  cards: [id: string, name: string, cat: number, types: number[], subs: number[], hp?: number, rarity?: number, legal?: number, same?: string | 0, pt?: string | 0, from?: string | 0][]
}
const CATS = ['Pokémon', 'Trainer', 'Energy']
const COPIES = 4
const SIZE = 60

const setId = (id: string) => id.slice(0, id.indexOf('-'))
const num = (id: string) => id.slice(id.indexOf('-') + 1)
const kindOf = (c: Card) => (c.category !== 'Trainer' ? c.category : (['Supporter', 'Stadium', 'Pokémon Tool'].find((t) => c.types.includes(t)) ?? 'Item'))
export const isBasicEnergy = (c: Card) => c.category === 'Energy' && c.types.includes('Basic')
export const isBasic = (c: Card) => c.category === 'Pokémon' && c.types.includes('Basic')
const isAce = (c: Card) => c.types.includes('ACE SPEC')
const isRadiant = (c: Card) => c.types.includes('Radiant')
const isPrism = (c: Card) => c.types.includes('Prism Star')
/** O limite de 4 é pelo nome em inglês: "Pikachu" e "Pikachu ex" são cartas diferentes. */
const nameOf = (c: Card) => c.enName ?? c.name

let raw: Promise<Raw> | null = null
const loadRaw = () =>
  (raw ??= fetch(assetUrl('/pokemon/cards.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.json() as Promise<Raw>
    })
    .catch((e) => {
      raw = null
      throw e
    }))

let codes = new Map<string, string>()

/** Exportado para testes. */
export function readCatalog(d: Raw, pt = LANG === 'pt'): Card[] {
  codes = new Map(d.sets.map((s) => [s[0], s[1]]))
  // Reimpressão sem nome em português na fonte: usa o de outra impressão da mesma carta.
  const ptOf = new Map<string, string>()
  for (const c of d.cards) if (c[9]) ptOf.set(c[1], c[9])
  return d.cards.map(([id, name, cat, types, subs, hp, rarity, legal, same, , from]) => {
    const local = pt ? (ptOf.get(name) ?? name) : name
    return {
      id,
      baseId: id,
      name: local,
      ...(local !== name && { enName: name }),
      category: CATS[cat],
      colors: types.map((t) => d.types[t]),
      cost: null,
      power: null,
      counter: null,
      rarity: d.rarities[rarity ?? 0] ?? '',
      types: subs.map((s) => d.subtypes[s]),
      packId: setId(id),
      img: '',
      same: same || id,
      more: { hp: hp || undefined, legal: legal ?? 0, from: from || undefined },
    }
  })
}

let catalog: Promise<Card[]> | null = null
const texts = new Map<string, Promise<Record<string, [string, string?]>>>()
function loadTexts(set: string) {
  let p = texts.get(set)
  if (!p) {
    p = fetch(assetUrl(`/pokemon/text/${set}.json`)).then((r) => (r.ok ? r.json() : {}))
    p.catch(() => texts.delete(set))
    texts.set(set, p)
  }
  return p
}

const ENERGY: [string, string, string][] = [
  ['Grass', 'Planta', '#4fa83d'],
  ['Fire', 'Fogo', '#e0532b'],
  ['Water', 'Água', '#3a8fd6'],
  ['Lightning', 'Raios', '#e8b91f'],
  ['Psychic', 'Psíquico', '#9a4fb8'],
  ['Fighting', 'Luta', '#b5622e'],
  ['Darkness', 'Escuridão', '#3b4454'],
  ['Metal', 'Metal', '#8a97a3'],
  ['Dragon', 'Dragão', '#b09a2c'],
  ['Fairy', 'Fada', '#d86aa3'],
  ['Colorless', 'Incolor', '#cfd4d9'],
]
export const SUBTYPE_PT: Record<string, string> = {
  Basic: 'Básico', 'Stage 1': 'Estágio 1', 'Stage 2': 'Estágio 2', Supporter: 'Apoiador', Stadium: 'Estádio', 'Pokémon Tool': 'Ferramenta Pokémon', Special: 'Especial', Radiant: 'Radiante',
  Ancient: 'Ancestral', Future: 'Futuro', 'Rapid Strike': 'Golpe Fluido', 'Single Strike': 'Golpe Decisivo', 'Fusion Strike': 'Golpe Fusão', 'Ultra Beast': 'Ultracriatura', Restored: 'Restaurado',
}
const GROUPS: Record<string, string> = { Pokémon: 'Pokémon', Supporter: 'Apoiadores', Item: 'Itens', 'Pokémon Tool': 'Ferramentas', Stadium: 'Estádios', Energy: 'Energias' }

const FORMATS = [
  { id: 'standard', label: 'Padrão', hint: 'Marcas de regulamentação H, I e J, em vigor desde 10/04/2026.' },
  { id: 'expandido', label: 'Expandido', hint: 'Cartas de Black & White em diante.' },
  { id: 'livre', label: 'Livre (sem restrições)', hint: 'Todas as cartas valem.' },
]
const cardIssue = (c: Card, format: string) => {
  const l = Number(c.more?.legal ?? 0)
  if (format === 'standard' && l < 2) return 'Fora do Padrão'
  if (format === 'expandido' && l < 1) return 'Fora do Expandido'
  return null
}

const total = (cards: Record<string, number>) => Object.values(cards).reduce((a, b) => a + b, 0)
type Row = { c: Card; n: number }
const rows = (d: DeckList, byId: Map<string, Card>): Row[] => Object.entries(d.cards).flatMap(([id, n]) => (byId.has(id) && n > 0 ? [{ c: byId.get(id)!, n }] : []))
const count = (list: Row[], test: (c: Card) => boolean) => list.reduce((t, r) => t + (test(r.c) ? r.n : 0), 0)

/** "Charizard ex OBF 125", "OBF 125", "4 Nest Ball SVI 181 PH" → coleção e número. */
const CODE = /(?:^|\s)([A-Za-z0-9]{2,4}(?:-[A-Za-z0-9]{2,4})?)\s+#?((?:[A-Z]{1,5})?\d{1,3}[a-z]?)(?:\s+[A-Z]{1,3})?\s*$/
const plainNum = (n: string) => n.toUpperCase().replace(/(^|[A-Z])0+(?=\d)/, '$1')
/** Códigos que o Pokémon TCG Live usa e que são diferentes dos do catálogo. */
const ALIAS: Record<string, string> = { SVP: 'PR-SV', SWSH: 'PR-SW', SP: 'PR-SW', SMP: 'PR-SM', XYP: 'PR-XY', BWP: 'PR-BLW', ENERGY: 'SVE', PAF: 'PAF' }
/** Energia básica nas listas do Live: "Basic {G} Energy SVE 1". */
const SYMBOL: Record<string, string> = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', Y: 'Fairy' }

let lookup: { all: object; code: Map<string, Card>; name: Map<string, Card[]> } | null = null
/** Índices de busca, montados na primeira importação ou pesquisa. `key` só evita refazer com o mesmo catálogo. */
function tables(key: object, all: Iterable<Card>) {
  if (lookup?.all === key) return lookup
  const code = new Map<string, Card>()
  const name = new Map<string, Card[]>()
  for (const c of all) {
    const k = `${codes.get(c.packId)?.toUpperCase()} ${plainNum(num(c.id))}`
    if (!code.has(k)) code.set(k, c)
    for (const n of new Set([fold(c.name), fold(nameOf(c))])) name.set(n, [...(name.get(n) ?? []), c])
  }
  return (lookup = { all: key, code, name })
}
const byCode = (t: { code: Map<string, Card> }, set: string, n: string) => {
  const s = set.toUpperCase()
  return t.code.get(`${s} ${plainNum(n)}`) ?? t.code.get(`${ALIAS[s] ?? s} ${plainNum(n)}`)
}
/** A impressão comum mais nova: é a que o jogador mais provavelmente tem. */
function newest(list: Card[]): Card {
  const set = list[list.length - 1].packId
  return list.find((c) => c.packId === set)!
}

const isRare = (c: Card) => c.more?.hp !== undefined && /^(ex|EX|GX|V|VMAX|VSTAR|MEGA)$/.test(c.types.at(-1) ?? '')

const pokemonData: GameData = {
  catalog: () => (catalog ??= loadRaw().then((d) => readCatalog(d), (e) => ((catalog = null), Promise.reject(e)))),
  async text(c) {
    if (c.effect !== undefined) return
    const t = (await loadTexts(c.packId))[num(c.id)]
    c.effect = t?.[0] ?? null
    if (t?.[1]) setCardPt(t[0], t[1])
  },
  categories: [
    ['Pokémon', 'Pokémon'],
    ['Supporter', 'Apoiador'],
    ['Item', 'Item'],
    ['Pokémon Tool', 'Ferramenta'],
    ['Stadium', 'Estádio'],
    ['Energy', 'Energia'],
  ],
  colors: { label: 'Tipo', list: ENERGY },
  filters: (all) => {
    const subs = [...new Set(all.filter((c) => c.category === 'Pokémon').flatMap((c) => c.types))].sort()
    const rar = [...new Set(all.map((c) => c.rarity).filter(Boolean))].sort()
    const hp: [string, string, number, number][] = [['1', 'até 70', 1, 70], ['2', '80 a 120', 80, 120], ['3', '130 a 190', 130, 190], ['4', '200 a 280', 200, 280], ['5', '290 ou mais', 290, 999]]
    return [
      { id: 'sub', label: 'Estágio ou classe', options: subs.map((s) => [s, SUBTYPE_PT[s] ?? s]), test: (c, v) => c.types.includes(v) },
      {
        id: 'hp',
        label: 'PS',
        options: hp.map(([v, l]) => [v, l]),
        test: (c, v) => {
          const r = hp.find((x) => x[0] === v)!
          const n = Number(c.more?.hp ?? 0)
          return n >= r[2] && n <= r[3]
        },
      },
      { id: 'rar', label: 'Raridade', options: rar.map((r) => [r, r]), test: (c, v) => c.rarity === v },
    ] satisfies Filter[]
  },
  sets: async () => {
    const d = await loadRaw()
    return d.sets.map((s) => ({ code: s[0], name: `${LANG === 'pt' && s[3] ? s[3] : s[2]}${s[1] ? ` (${s[1]})` : ''}`, date: s[4] }))
  },
  setOf: (c) => c.packId,
  formats: FORMATS,
  cardIssue,
  issues(d, byId, format) {
    const list = rows(d, byId)
    const size = total(d.cards)
    const out: string[] = []
    if (size !== SIZE) out.push(size < SIZE ? `Faltam ${SIZE - size} cartas` : `${size - SIZE} cartas a mais`)
    if (size && !count(list, isBasic)) out.push('Falta um Pokémon Básico')
    const names = new Map<string, Row>()
    for (const { c, n } of list) {
      if (isBasicEnergy(c)) continue
      const x = names.get(nameOf(c))
      names.set(nameOf(c), { c, n: n + (x?.n ?? 0) })
    }
    const over = [...names.values()].filter((x) => x.n > COPIES)
    if (over.length) out.push(`Mais de 4 cópias: ${over.map((x) => x.c.name).join(', ')}`)
    if (count(list, isAce) > 1) out.push('Só cabe 1 carta ÁS TÁTICO (ACE SPEC)')
    if (count(list, isRadiant) > 1) out.push('Só cabe 1 Pokémon Radiante')
    const prism = [...names.values()].filter((x) => isPrism(x.c) && x.n > 1)
    if (prism.length) out.push(`Só cabe 1 cópia de cada Estrela Prisma: ${prism.map((x) => x.c.name).join(', ')}`)
    const off = new Map(list.flatMap(({ c }) => (cardIssue(c, format) ? [[nameOf(c), c.name] as const] : [])))
    if (off.size) out.push(`${format === 'standard' ? 'Fora do Padrão' : 'Fora do Expandido'}: ${[...off.values()].join(', ')}`)
    return out
  },
  room(d, c, byId) {
    const list = rows(d, byId)
    const left = SIZE - total(d.cards)
    if (isBasicEnergy(c)) return left
    if (isAce(c)) return Math.min(left, 1 - count(list, isAce))
    if (isRadiant(c)) return Math.min(left, 1 - count(list, isRadiant))
    return Math.min(left, (isPrism(c) ? 1 : COPIES) - count(list, (x) => nameOf(x) === nameOf(c)))
  },
  partOf: () => 'main',
  canLead: (c) => c.category === 'Pokémon',
  group: (c) => GROUPS[kindOf(c)],
  search(all, q, limit) {
    const text = q.trim()
    const t = tables(all, all)
    const m = CODE.exec(text.toUpperCase())
    const hit = m ? byCode(t, m[1], m[2]) : undefined
    const exact = hit ?? all.find((c) => c.id === text)
    const fq = fold(text)
    if (!fq) return []
    const scored: [number, number, Card][] = []
    all.forEach((c, i) => {
      if (c === exact) return
      const a = fold(c.name)
      const b = c.enName ? fold(c.enName) : a
      const s = a === fq || b === fq ? 3 : a.startsWith(fq) || b.startsWith(fq) ? 2 : a.includes(fq) || b.includes(fq) ? 1 : 0
      if (s) scored.push([s, i, c])
    })
    scored.sort((x, y) => y[0] - x[0] || y[1] - x[1])
    return [...(exact ? [exact] : []), ...scored.map((x) => x[2])].slice(0, limit)
  },
  parse(text, byId) {
    const t = tables(byId, byId.values())
    const deck: DeckList = { leader: null, cards: {} }
    const unknown: string[] = []
    const guessed: string[] = []
    for (const raw of text.split(/\r?\n|;/)) {
      // "* 4 Nest Ball SVI 181": alguns sites põem um asterisco na frente.
      const line = raw.replace(/^[\s*•-]+/, '').trim()
      if (!line || /^(\/\/|#)/.test(line) || /^(pok[eé]mon|trainers?|treinador(?:es)?|energ(?:y|ies|ias?)|total(?: cards)?|total de cartas)\s*(?:\(\d+\)|[:-]\s*\d*|\s\d+)?$/i.test(line)) continue
      const lead = /^(\d{1,2})\s*[xX×]?\s+/.exec(line)
      const tail = lead ? null : /\s[xX×]\s?(\d{1,2})$/.exec(line)
      if (!lead && !tail) continue
      const n = Number(lead?.[1] ?? tail?.[1])
      const rest = (lead ? line.slice(lead[0].length) : line.slice(0, -tail![0].length)).trim()
      if (!n || n > SIZE) continue
      const code = CODE.exec(rest)
      let c = byId.get(rest) ?? (code ? byCode(t, code[1], code[2]) : undefined)
      if (!c) {
        const plain = (code ? rest.slice(0, code.index) : rest)
          .replace(/\{([A-Z])\}/, (_, s: string) => SYMBOL[s] ?? s)
          .replace(/^basic\s+(?=\w+ energy)/i, '')
          .trim()
        // Sem coleção que a gente conheça: vale o nome, com a impressão comum mais nova.
        const same = t.name.get(fold(plain))
        if (same) {
          c = newest(same)
          const g = `${plain} → ${pokemonData.tag(c)}`
          if (same.some((x) => x.same !== c!.same) && !guessed.includes(g)) guessed.push(g)
        }
      }
      if (!c) unknown.push(rest)
      else deck.cards[c.id] = (deck.cards[c.id] ?? 0) + n
    }
    deck.leader = coverOf(deck, byId)
    return { deck, unknown, guessed }
  },
  toText(d, byId) {
    const list = rows(d, byId)
    const part = (title: string, cat: string) => {
      const l = list.filter((r) => r.c.category === cat)
      return l.length ? [`${title}: ${count(l, () => true)}`, ...l.map((r) => `${r.n} ${nameOf(r.c)} ${codes.get(r.c.packId) ?? ''} ${num(r.c.id)}`.replace(/ {2,}/g, ' ')), ''] : []
    }
    return [...part('Pokémon', 'Pokémon'), ...part('Trainer', 'Trainer'), ...part('Energy', 'Energy'), `Total Cards: ${total(d.cards)}`].join('\n')
  },
  importHint: '4 Nest Ball SVI 181',
  stats(d, byId) {
    const list = rows(d, byId)
    return [
      ['Pokémon', `${count(list, (c) => c.category === 'Pokémon')}`],
      ['Básicos', `${count(list, isBasic)}`],
      ['Treinadores', `${count(list, (c) => c.category === 'Trainer')}`],
      ['Energias', `${count(list, (c) => c.category === 'Energy')}`],
    ]
  },
  tag: (c) => `${codes.get(c.packId) || c.packId} ${num(c.id)}`,
  facts: (c) =>
    [
      ['PS', c.more?.hp],
      ['Tipo', c.colors.map((x) => ENERGY.find((e) => e[0] === x)?.[1] ?? x).join(', ')],
      ['Classe', c.types.map((x) => SUBTYPE_PT[x] ?? x).join(', ')],
      ['Evolui de', c.more?.from],
      ['Raridade', c.rarity],
    ].flatMap(([k, v]) => (v ? [[String(k), String(v)] as [string, string]] : [])),
  price: { name: 'Liga Pokémon', url: (c) => `https://www.ligapokemon.com.br/?${new URLSearchParams({ view: 'cards/search', card: nameOf(c), tipo: '1' })}` },
}
export default pokemonData

/** Pokémon que representa o deck quando o jogador ainda não escolheu: o "ex"/V com mais cópias; sem nenhum, o de mais PS. */
export function coverOf(d: DeckList, byId: Map<string, Card>): string | null {
  const list = rows(d, byId).filter((r) => r.c.category === 'Pokémon')
  const score = (r: Row) => (isRare(r.c) ? 10_000 + r.n * 1000 : 0) + Number(r.c.more?.hp ?? 0)
  return list.sort((a, b) => score(b) - score(a))[0]?.c.id ?? null
}
