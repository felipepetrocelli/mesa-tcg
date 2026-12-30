import type { Card } from '../../features/decks/cards'
import { LANG, pick, tr } from '../../i18n'
import { assetUrl, fold, mainPrint, setCardPt } from '../kit'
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
/** `Card.category` é o botão do filtro: Treinador vira Apoiador, Item, Ferramenta ou Estádio. */
const kindOf = (cat: string, subs: string[]) => (cat !== 'Trainer' ? cat : (['Supporter', 'Stadium', 'Pokémon Tool'].find((t) => subs.includes(t)) ?? 'Item'))
const sectionOf = (c: Card) => (c.category === 'Pokémon' || c.category === 'Energy' ? c.category : 'Trainer')
export const isBasicEnergy = (c: Card) => c.category === 'Energy' && c.types.includes('Basic')
/** Pokémon Bebê também é Básico. */
export const isBasic = (c: Card) => c.category === 'Pokémon' && (c.types.includes('Basic') || c.types.includes('Baby'))
const isAce = (c: Card) => c.types.includes('ACE SPEC')
const isRadiant = (c: Card) => c.types.includes('Radiant')
const isStar = (c: Card) => c.types.includes('Star')
const isPrism = (c: Card) => c.types.includes('Prism Star')
const enOf = (c: Card) => c.enName ?? c.name
/** O limite de 4 é pelo nome em inglês: "Pikachu" e "Pikachu ex" são cartas diferentes. O sinal δ não faz parte do nome. */
const nameOf = (c: Card) => enOf(c).replace(/ δ$/, '')
/** Única carta sem limite de cópias além da Energia Básica: os Arceus da coleção Arceus. */
const isFree = (c: Card) => isBasicEnergy(c) || (c.packId === 'pl4' && c.name === 'Arceus')

const CLASSIC = new Set(['cel25c', 'me55c'])
const EXPANDED_FROM = '2011-04-25'
const STAGES = new Set(['Basic', 'Baby', 'Stage 1', 'Stage 2', 'VMAX', 'VSTAR', 'V-UNION', 'LEGEND', 'Level-Up', 'LEVEL-UP', 'BREAK', 'MEGA', 'Restored'])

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
  const printed = new Map(d.sets.map((s) => [s[0], s[5]]))
  // Reimpressão sem nome em português na fonte: usa o de outra impressão da mesma carta.
  const ptOf = new Map<string, string>()
  for (const c of d.cards) if (c[9]) ptOf.set(c[1], c[9])
  // Coleções comemorativas repetem cartas antigas sem mudar o formato delas: a carta só vale no Expandido se tem outra impressão de lá.
  const dates = new Map(d.sets.map((s) => [s[0], s[4]]))
  const expanded = new Set(d.cards.flatMap((c) => (!CLASSIC.has(setId(c[0])) && dates.get(setId(c[0]))! >= EXPANDED_FROM ? [c[8] || c[0]] : [])))
  return d.cards.map(([id, name, cat, types, subs, hp, rarity, legal, same, , from]) => {
    const set = setId(id)
    const stages = subs.map((s) => d.subtypes[s])
    // A fonte esqueceu o estágio: quem não evolui de ninguém é Básico.
    if (!cat && !stages.some((s) => STAGES.has(s)) && !from) stages.unshift('Basic')
    const local = pt ? (ptOf.get(name) ?? name) : name
    return {
      id,
      baseId: id,
      name: local,
      ...(local !== name && { enName: name }),
      category: kindOf(CATS[cat], stages),
      colors: types.map((t) => d.types[t]),
      cost: null,
      power: null,
      counter: null,
      rarity: d.rarities[rarity ?? 0] ?? '',
      types: stages,
      packId: set,
      img: '',
      same: same || id,
      more: { hp: hp || undefined, legal: legal === 1 && !expanded.has(same || id) ? 0 : (legal ?? 0), from: from || undefined, alt: !/^\d+$/.test(num(id)) || d.rarities[rarity ?? 0] === 'Promo' || Number(num(id)) > (printed.get(set) ?? 0) ? 1 : undefined },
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
const RARITY_PT: Record<string, string> = {
  Common: 'Comum', Uncommon: 'Incomum', Rare: 'Rara', 'Rare Holo': 'Rara Holo', 'Double Rare': 'Rara Dupla', 'Ultra Rare': 'Ultra Rara', 'Illustration Rare': 'Ilustração Rara',
  'Special Illustration Rare': 'Ilustração Rara Especial', 'Hyper Rare': 'Hiper Rara', 'Mega Hyper Rare': 'Mega Hiper Rara', 'Rare Secret': 'Rara Secreta', 'Shiny Rare': 'Rara Brilhante', 'Shiny Ultra Rare': 'Ultra Rara Brilhante',
  'Radiant Rare': 'Rara Radiante', 'ACE SPEC Rare': 'Rara ÁS TÁTICO', Promo: 'Promocional',
}
const GROUPS: Record<string, string> = { Pokémon: 'Pokémon', Supporter: 'Apoiadores', Item: 'Itens', 'Pokémon Tool': 'Ferramentas', Stadium: 'Estádios', Energy: 'Energias' }

/** Proibidas no Expandido, pela primeira impressão de cada carta (`Card.same`). Lista oficial em pokemon.com, "Banned Card List". */
const BANNED = new Set([
  ...['bw3-67', 'sm10-165', 'xy9-98', 'sm12-83', 'sm6-83', 'xy7-74', 'bw9-101', 'xy7-75', 'sm12-194', 'sm115-58', 'sm10-178', 'sm4-96', 'xy4-99'],
  ...['smp-SM85', 'xy5-133', 'swsh7-83', 'xy2-23', 'sm10-78', 'sm5-114', 'xy9-109', 'xy1-124', 'sm11-206', 'bw5-62', 'swsh2-165', 'xy6-77', 'sm8-90', 'sm8-91'],
])
const FORMATS = [
  { id: 'standard', label: pick('Padrão', 'Standard'), hint: 'Marcas de regulamentação H, I e J, em vigor desde 10/04/2026.' },
  { id: 'expandido', label: 'Expandido', hint: 'Cartas de Black & White em diante, sem as proibidas.' },
  { id: 'livre', label: 'Livre (sem restrições)', hint: 'Todas as cartas valem.' },
]
const cardIssue = (c: Card, format: string) => {
  const l = Number(c.more?.legal ?? 0)
  if (format === 'standard' && l < 2) return 'Fora do Padrão'
  if (format === 'expandido' && l < 1) return 'Fora do Expandido'
  if (format === 'expandido' && BANNED.has(c.same ?? c.id)) return 'Proibida'
  return null
}

const total = (cards: Record<string, number>) => Object.values(cards).reduce((a, b) => a + b, 0)
type Row = { c: Card; n: number }
const rows = (d: DeckList, byId: Map<string, Card>): Row[] => Object.entries(d.cards).flatMap(([id, n]) => (byId.has(id) && n > 0 ? [{ c: byId.get(id)!, n }] : []))
const count = (list: Row[], test: (c: Card) => boolean) => list.reduce((t, r) => t + (test(r.c) ? r.n : 0), 0)

/** "Charizard ex OBF 125", "OBF 125", "4 Nest Ball SVI 181 PH" → coleção e número. */
const CODE = /(?:^|\s)([A-Za-z0-9]{1,6}(?:-[A-Za-z0-9]{2,4})?)\s+#?([A-Za-z]{0,5}\d{1,3}[A-Za-z]?\d?|[A-Z]|ONE|TWO|THREE|FOUR)(?:\s+(?:PH|RH|H|F))?\s*$/
const plainNum = (n: string) => n.toUpperCase().replace(/(^|[A-Z])0+(?=\d)/, '$1')
/** Códigos que outros sites e o Pokémon TCG Live usam e que são diferentes dos do catálogo. */
const ALIAS: Record<string, string> = { SVP: 'PR-SV', SWSH: 'PR-SW', SP: 'PR-SW', SMP: 'PR-SM', XYP: 'PR-XY', BWP: 'PR-BLW', 'PR-BW': 'PR-BLW', 'PR-SWSH': 'PR-SW', ENERGY: 'SVE' }
/** Energia básica nas listas do Live: "Basic {G} Energy SVE 1". */
const SYMBOL: Record<string, string> = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', Y: 'Fairy' }

type Tables = { code: Map<string, Card[]>; name: Map<string, Card[]>; folded: Map<Card, [string, string]> }
const tableCache = new WeakMap<object, Tables>()
/** Índices de busca, montados na primeira importação ou pesquisa e guardados junto com a lista de onde saíram. */
function tables(key: object, all: Iterable<Card>): Tables {
  const old = tableCache.get(key)
  if (old) return old
  const t: Tables = { code: new Map(), name: new Map(), folded: new Map() }
  const add = (m: Map<string, Card[]>, k: string, c: Card) => {
    const l = m.get(k)
    if (l) l.push(c)
    else m.set(k, [c])
  }
  for (const c of all) {
    const set = codes.get(c.packId)?.toUpperCase() ?? ''
    const n = plainNum(num(c.id))
    add(t.code, `${set} ${n}`, c)
    // Promocionais: "PR-SW SWSH45" também é "PR-SW 45".
    if (set.startsWith('PR-') && /^[A-Z]+\d/.test(n)) add(t.code, `${set} ${n.replace(/^[A-Z]+/, '')}`, c)
    const [a, b] = [fold(c.name), fold(enOf(c))]
    t.folded.set(c, [a, b])
    for (const x of new Set([a, b])) add(t.name, x, c)
  }
  tableCache.set(key, t)
  return t
}
const byCode = (t: Tables, set: string, n: string): Card[] => {
  const s = set.toUpperCase()
  return t.code.get(`${s} ${plainNum(n)}`) ?? t.code.get(`${ALIAS[s] ?? s} ${plainNum(n)}`) ?? []
}
/** Títulos das listas: "Pokémon: 18", "18 Pokémon", "Total Cards: 60". */
const TITLE = /^(pok[eé]mon|trainers?|trainer cards|treinador(?:es)?|energ(?:y|ies|ias?)|total(?: cards| de cartas)?)$/i
const energyName = (s: string) =>
  s
    .replace(/\{([A-Z])\}/, (_, x: string) => SYMBOL[x] ?? x)
    .replace(/^basic\s+(?=\w+ energy)/i, '')
    .trim()

const isRare = (c: Card) => c.more?.hp !== undefined && c.types.some((t) => /^(ex|EX|GX|V|VMAX|VSTAR|MEGA)$/.test(t))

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
      { id: 'rar', label: 'Raridade', options: rar.map((r) => [r, RARITY_PT[r] ?? r]), test: (c, v) => c.rarity === v },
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
    if (size !== SIZE) out.push(size === SIZE - 1 ? 'Falta 1 carta' : size === SIZE + 1 ? '1 carta a mais' : size < SIZE ? `Faltam ${SIZE - size} cartas` : `${size - SIZE} cartas a mais`)
    if (size && !count(list, isBasic)) out.push('Falta um Pokémon Básico')
    const names = new Map<string, Row>()
    for (const { c, n } of list) {
      if (isFree(c)) continue
      const x = names.get(nameOf(c))
      names.set(nameOf(c), { c, n: n + (x?.n ?? 0) })
    }
    const over = [...names.values()].filter((x) => x.n > COPIES)
    if (over.length) out.push(`Mais de 4 cópias: ${over.map((x) => x.c.name).join(', ')}`)
    if (count(list, isAce) > 1) out.push('Só cabe 1 carta ÁS TÁTICO (ACE SPEC)')
    if (count(list, isRadiant) > 1) out.push('Só cabe 1 Pokémon Radiante')
    if (count(list, isStar) > 1) out.push('Só cabe 1 Pokémon Estrela (★)')
    const prism = [...names.values()].filter((x) => isPrism(x.c) && x.n > 1)
    if (prism.length) out.push(`Só cabe 1 cópia de cada Estrela Prisma: ${prism.map((x) => x.c.name).join(', ')}`)
    const off = new Map<string, Set<string>>()
    for (const { c } of list) {
      const why = cardIssue(c, format)
      if (why) off.set(why, (off.get(why) ?? new Set()).add(c.name))
    }
    for (const [why, cards] of off) out.push(`${why}: ${[...cards].join(', ')}`)
    return out
  },
  room(d, c, byId) {
    const list = rows(d, byId)
    const left = SIZE - total(d.cards)
    if (isFree(c)) return left
    if (isAce(c)) return Math.min(left, 1 - count(list, isAce))
    if (isRadiant(c)) return Math.min(left, 1 - count(list, isRadiant))
    if (isStar(c)) return Math.min(left, 1 - count(list, isStar))
    return Math.min(left, (isPrism(c) ? 1 : COPIES) - count(list, (x) => nameOf(x) === nameOf(c)))
  },
  partOf: () => 'main',
  canLead: (c) => c.category === 'Pokémon',
  group: (c) => GROUPS[c.category],
  search(all, q, limit) {
    const text = q.trim()
    const fq = fold(text)
    if (!fq) return []
    const t = tables(all, all)
    const m = CODE.exec(text.toUpperCase())
    const exact = m ? byCode(t, m[1], m[2]) : all.filter((c) => c.id === text)
    const words = text.split(/\s+/).map(fold).filter(Boolean)
    const has = (n: string) => words.every((w) => n.includes(w))
    const scored: [number, number, Card][] = []
    all.forEach((c, i) => {
      if (exact.includes(c)) return
      const [a, b] = t.folded.get(c)!
      const s = a === fq || b === fq ? 4 : a.startsWith(fq) || b.startsWith(fq) ? 3 : a.includes(fq) || b.includes(fq) ? 2 : has(a) || has(b) ? 1 : 0
      if (s) scored.push([s, i, c])
    })
    scored.sort((x, y) => y[0] - x[0] || y[1] - x[1])
    return [...exact, ...scored.map((x) => x[2])].slice(0, limit)
  },
  parse(text, byId) {
    const t = tables(byId, byId.values())
    const deck: DeckList = { leader: null, cards: {} }
    const unknown: string[] = []
    const guessed: string[] = []
    for (const raw of text.split(/\r?\n|;/)) {
      // "* 4 Nest Ball SVI 181": alguns sites põem um asterisco na frente.
      const line = raw.replace(/^[\s*•-]+/, '').trim()
      if (!line || /^(\/\/|#)/.test(line)) continue
      const lead = /^(\d{1,2})\s*[xX×]?\s+/.exec(line)
      const tail = lead ? null : /\s[xX×]\s?(\d{1,2})$/.exec(line)
      if (!lead && !tail) continue
      const n = Number(lead?.[1] ?? tail?.[1])
      const rest = (lead ? line.slice(lead[0].length) : line.slice(0, -tail![0].length)).trim()
      if (!n || n > SIZE || TITLE.test(rest)) continue
      const code = CODE.exec(rest)
      const before = code ? energyName(rest.slice(0, code.index)) : ''
      const prints = code ? byCode(t, code[1], code[2]) : []
      // Duas coleções podem ter a mesma sigla: o nome desempata.
      let c = byId.get(rest) ?? prints.find((x) => t.folded.get(x)!.includes(fold(before)))
      if (!c) {
        // O código não bate com o nome (ou não existe aqui): vale o nome, com a impressão comum mais nova.
        const name = [before, energyName(rest), energyName(rest.replace(/\s+\S+$/, ''))].find((x) => x && t.name.has(fold(x)))
        if (name) {
          const same = t.name.get(fold(name))!
          c = mainPrint(same)
          const g = `${name} → ${pokemonData.tag(c)}`
          if ((prints.length || same.some((x) => x.same !== c!.same)) && !guessed.includes(g)) guessed.push(g)
          // Nome que a gente não tem ("Boss's Orders (Ghetsis)", carta em outra língua): vale o código.
        } else c = prints[0]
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
      const l = list.filter((r) => sectionOf(r.c) === cat)
      return l.length ? [`${title}: ${count(l, () => true)}`, ...l.map((r) => `${r.n} ${enOf(r.c)} ${pokemonData.tag(r.c)}`), ''] : []
    }
    return [...part('Pokémon', 'Pokémon'), ...part('Trainer', 'Trainer'), ...part('Energy', 'Energy'), `Total Cards: ${total(d.cards)}`].join('\n')
  },
  importHint: '4 Nest Ball SVI 181',
  stats(d, byId) {
    const list = rows(d, byId)
    return [
      ['Pokémon', `${count(list, (c) => c.category === 'Pokémon')}`],
      ['Básicos', `${count(list, isBasic)}`],
      ['Treinadores', `${count(list, (c) => sectionOf(c) === 'Trainer')}`],
      ['Energias', `${count(list, (c) => c.category === 'Energy')}`],
    ]
  },
  hand: {
    needs: { label: 'Pokémon Básico', test: isBasic },
    mulligans: 0,
    firstDraws: true,
    hint: 'Não dá para trocar a mão por vontade própria. Sem Pokémon Básico, você mostra a mão, embaralha e compra 7 de novo; a cada vez, o oponente pode comprar 1 carta a mais.',
  },
  tag: (c) => `${codes.get(c.packId) || c.packId} ${num(c.id)}`,
  facts: (c) =>
    [
      ['PS', c.more?.hp],
      ['Tipo', c.colors.map((x) => ENERGY.find((e) => e[0] === x)?.[1] ?? x).map(tr).join(', ')],
      ['Classe', c.types.map((x) => SUBTYPE_PT[x] ?? x).map(tr).join(', ')],
      ['Evolui de', c.more?.from],
      ['Raridade', tr(RARITY_PT[c.rarity] ?? c.rarity)],
    ].flatMap(([k, v]) => (v ? [[String(k), String(v)] as [string, string]] : [])),
  price: { name: 'Liga Pokémon', url: (c) => `https://www.ligapokemon.com.br/?${new URLSearchParams({ view: 'cards/search', card: enOf(c), tipo: '1' })}` },
}
export default pokemonData

/** Pokémon que representa o deck quando o jogador ainda não escolheu: o "ex"/V com mais cópias; sem nenhum, o de mais PS. */
export function coverOf(d: DeckList, byId: Map<string, Card>): string | null {
  const list = rows(d, byId).filter((r) => r.c.category === 'Pokémon')
  const score = (r: Row) => (isRare(r.c) ? 10_000 + r.n * 1000 : 0) + Number(r.c.more?.hp ?? 0)
  return list.sort((a, b) => score(b) - score(a))[0]?.c.id ?? null
}
