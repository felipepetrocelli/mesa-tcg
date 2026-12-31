import type { Card } from '../../features/decks/cards'
import { LANG } from '../../i18n'
import { assetUrl, fold, mainPrint, setCardPt } from '../kit'
import type { DeckList, Filter, GameData } from '../types'
import { magicListText, parseMagicList } from './deckText'
import { checkDeck, deckStats, FORMAT_INFO, isBasicLand, TYPES } from './deckRules'
import { FORMATS, LEGAL_ORDER, type FormatId, type MagicCard, type MagicColor, type MagicDeck } from './types'

/** Catálogo gerado por scripts/magic-cards.ts. Uma linha por carta, com as impressões dentro. */
export type RawPrint = [sid: string, set: number, num: string, rarity: number, /** 1 = tem foto do verso; 2 = arte especial ou promocional. */ flags?: number]
export type RawCard = [
  name: string,
  mana: string,
  mv: number,
  /** Posição em `types`. */
  type: number,
  colors: string,
  identity: string,
  legal: string,
  /** "3/3" ou lealdade. */
  stats: string,
  /** Primeiros dois caracteres = arquivo do texto (public/magic/text/xx.json). */
  oracle: string,
  pt: string | 0,
  /** -1 = quantas cópias quiser; 0 = regra normal. */
  max: number,
  commander: 0 | 1,
  pair: string,
  prints: RawPrint[],
]
export type Raw = { sets: [code: string, name: string, date: string][]; rarities: string[]; types: string[]; cards: RawCard[] }

const RARITY_PT: Record<string, string> = { common: 'Comum', uncommon: 'Incomum', rare: 'Rara', mythic: 'Mítica', special: 'Especial', bonus: 'Bônus' }
const COLORS: [MagicColor | 'C', string, string][] = [
  ['W', 'Branco', '#e9e2c4'],
  ['U', 'Azul', '#2f7fc1'],
  ['B', 'Preto', '#3d3a40'],
  ['R', 'Vermelho', '#d2452f'],
  ['G', 'Verde', '#2f8a4c'],
  ['C', 'Incolor', '#a9a7a3'],
]
const GROUPS: Record<string, string> = {
  Terreno: 'Terrenos', Criatura: 'Criaturas', Planeswalker: 'Planeswalkers', Batalha: 'Batalhas',
  'Mágica instantânea': 'Mágicas instantâneas', Feitiço: 'Feitiços', Artefato: 'Artefatos', Encantamento: 'Encantamentos',
}
const HINTS: Record<FormatId, string> = {
  commander: '100 cartas com o comandante, 1 cópia de cada, nas cores dele.',
  standard: '60 cartas ou mais e reserva de até 15. Só as coleções mais novas.',
  pioneer: 'Cartas de Return to Ravnica (2012) em diante.',
  modern: 'Cartas da 8ª Edição (2003) em diante.',
  legacy: 'Quase todas as cartas, com lista de banidas.',
  vintage: 'Todas as épocas; as mais fortes são restritas a 1 cópia.',
  pauper: 'Só cartas que já saíram como comuns.',
  casual: 'A mesa decide: todas as cartas valem.',
}
const asFormat = (f: string): FormatId => FORMATS.find((x) => x === f) ?? 'casual'

let cards = new Map<string, MagicCard>()
let setNames: Raw['sets'] = []
let raw: Promise<Raw> | null = null
const loadRaw = () =>
  (raw ??= fetch(assetUrl('/magic/cards.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.json() as Promise<Raw>
    })
    .catch((e) => {
      raw = null
      throw e
    }))

/** Todas as impressões, da mais antiga para a mais nova; antes delas, as que ainda não saíram. Exportado para testes. */
export function readCatalog(d: Raw, pt = LANG === 'pt', today = new Date().toISOString().slice(0, 10)): Card[] {
  cards = new Map()
  setNames = d.sets
  const out: [string, Card][] = []
  for (const [name, mana, mv, type, colors, identity, legal, stats, oracle, local, max, commander, pair, prints] of d.cards) {
    const id = `mtg:${prints[0][0]}`
    const line = d.types[type]
    const m: MagicCard = {
      id, name, mana, mv, type: line, legal,
      colors: [...colors] as MagicColor[],
      identity: [...identity] as MagicColor[],
      ...(local && { local }),
      ...(max && { max: max < 0 ? Infinity : max }),
      ...(commander && { commander: true as const }),
      ...(pair && { pair }),
      prints: prints.map((p) => ({ sid: p[0], set: d.sets[p[1]][0], num: p[2], ...((p[4] ?? 0) & 1 && { back: true as const }) })),
    }
    cards.set(id, m)
    const shown = pt && local ? local : name
    const words = line.replace(/\/\/|[—–]/g, ' ').split(/\s+/).filter(Boolean)
    for (const p of prints) {
      const date = d.sets[p[1]][2], soon = date > today
      out.push([
        soon ? '' : date,
        {
          id: `mtg:${p[0]}`,
          baseId: `mtg:${p[0]}`,
          name: shown,
          ...(shown !== name && { enName: name }),
          category: TYPES.find(([, re]) => re.test(line.split('//')[0].split(/[—–]/)[0]))?.[0] ?? 'Outra',
          colors: colors ? [...colors] : ['C'],
          cost: mv,
          power: null,
          counter: null,
          rarity: d.rarities[p[3]],
          types: words,
          packId: d.sets[p[1]][0],
          img: '',
          same: id,
          more: { num: p[2], mana, stats: stats || undefined, oracle, alt: soon || (p[4] ?? 0) & 2 ? 1 : undefined },
        },
      ])
    }
  }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1])
}

const cardOf = (c: Card) => cards.get(c.same ?? c.id)
const enName = (c: Card) => c.enName ?? c.name
const add = (to: Record<string, number>, id: string, n: number) => void (to[id] = (to[id] ?? 0) + n)

/** Deck do app (por impressão) → deck das regras (por carta). Fora do Commander, `leader` não existe na regra: conta como carta do deck. */
export function toMagicDeck(d: DeckList, byId: Map<string, Card>, format: FormatId): MagicDeck {
  const key = (id: string) => byId.get(id)?.same ?? id
  const sum = (list: Record<string, number> | undefined) => {
    const out: Record<string, number> = {}
    for (const [id, n] of Object.entries(list ?? {})) if (n > 0) add(out, key(id), n)
    return out
  }
  const partner = Object.entries(d.parts?.partner ?? {}).filter(([, n]) => n > 0).map(([id]) => key(id))
  return { format, commanders: [...(d.leader ? [key(d.leader)] : []), ...partner], main: sum(d.cards), side: sum(d.parts?.side) }
}

const texts = new Map<string, Promise<Record<string, [string, string?]>>>()
function loadTexts(file: string) {
  let p = texts.get(file)
  if (!p) {
    p = fetch(assetUrl(`/magic/text/${file}.json`)).then((r) => (r.ok ? r.json() : {}))
    p.catch(() => texts.delete(file))
    texts.set(file, p)
  }
  return p
}

let catalog: Promise<Card[]> | null = null
/** Nomes já preparados para a busca: são 100 mil impressões, e refazer isso a cada letra digitada trava o celular. */
const folded = new Map<string, string>()
const foldName = (s: string) => {
  let f = folded.get(s)
  if (f === undefined) folded.set(s, (f = fold(s)))
  return f
}
const total = (l?: Record<string, number>) => Object.values(l ?? {}).reduce((a, b) => a + b, 0)

const magicData: GameData = {
  catalog: () => (catalog ??= loadRaw().then((d) => readCatalog(d), (e) => ((catalog = null), Promise.reject(e)))),
  async text(c) {
    if (c.effect !== undefined) return
    const oracle = String(c.more?.oracle ?? '')
    const t = (await loadTexts(oracle.slice(0, 2)))[oracle]
    c.effect = t?.[0] || null
    if (t?.[1]) setCardPt(t[0], t[1])
  },
  categories: [...TYPES.map(([t]): [string, string] => [t, t]), ['Outra', 'Outra']],
  colors: { label: 'Cor', list: COLORS },
  filters: (all) => {
    const rar = [...new Set(all.map((c) => c.rarity).filter(Boolean))]
    return [
      { id: 'mv', label: 'Valor de mana', options: [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [`${n}`, n === 7 ? '7 ou mais' : `${n}`]), test: (c, v) => (v === '7' ? (c.cost ?? 0) >= 7 : c.cost === Number(v)) },
      { id: 'cmd', label: 'Comandante', options: [['1', 'Pode ser comandante']], test: (c) => !!cardOf(c)?.commander },
      { id: 'rar', label: 'Raridade', options: rar.map((r) => [r, RARITY_PT[r] ?? r]), test: (c, v) => c.rarity === v },
    ] satisfies Filter[]
  },
  sets: async () => (await loadRaw()).sets.map(([code, name, date]) => ({ code, name: `${name} (${code.toUpperCase()})`, date })),
  setOf: (c) => c.packId,
  formats: FORMATS.map((id) => ({ id, label: FORMAT_INFO[id].name, hint: HINTS[id], ...(id === 'commander' && { main: FORMAT_INFO.commander.size - 1 }) })),
  cardIssue(c, format) {
    const f = asFormat(format)
    const l = cardOf(c)?.legal[LEGAL_ORDER.findIndex((x) => x === f)]
    return l === 'b' ? `Banida no ${FORMAT_INFO[f].name}` : l === 'n' ? `Não vale no ${FORMAT_INFO[f].name}` : null
  },
  issues(d, byId, format) {
    const r = checkDeck(toMagicDeck(d, byId, asFormat(format)), cards)
    return [...r.errors, ...r.warnings]
  },
  room(d, c, byId, format) {
    const m = cardOf(c)
    if (!m) return 0
    const f = asFormat(format)
    const info = FORMAT_INFO[f]
    const deck = toMagicDeck(d, byId, f)
    const left = (info.exact ? info.size : 250) - total(deck.main) - deck.commanders.length
    if (isBasicLand(m)) return Math.max(0, left)
    const limit = m.legal[LEGAL_ORDER.findIndex((x) => x === f)] === 'r' ? 1 : (m.max ?? info.copies)
    const have = (deck.main[m.id] ?? 0) + (deck.side[m.id] ?? 0) + deck.commanders.filter((x) => x === m.id).length
    return Math.max(0, Math.min(left, limit - have))
  },
  partOf: () => 'main',
  canLead: (c) => !!cardOf(c)?.commander,
  group: (c) => GROUPS[c.category] ?? 'Outras',
  search(all, q, limit) {
    const text = q.trim().toLowerCase()
    // "mh3 123": coleção e número
    const code = /^([a-z0-9]{2,6})\s+#?(\S+)$/.exec(text)
    const fq = fold(text)
    if (!fq) return []
    const best = new Map<string, [number, number, Card[]]>()
    all.forEach((c, i) => {
      const a = foldName(c.name)
      const b = c.enName ? foldName(c.enName) : a
      const s = code && c.packId === code[1] && c.more?.num === code[2] ? 4 : a === fq || b === fq ? 3 : a.startsWith(fq) || b.startsWith(fq) ? 2 : a.includes(fq) || b.includes(fq) ? 1 : 0
      if (!s) return
      // Uma linha por carta, com a impressão comum mais nova: há cartas com centenas delas.
      const k = s === 4 ? c.id : c.same!
      const x = best.get(k)
      if (x) x[2].push(c)
      best.set(k, [Math.max(s, x?.[0] ?? 0), i, x?.[2] ?? [c]])
    })
    return [...best.values()].sort((x, y) => y[0] - x[0] || y[1] - x[1]).slice(0, limit).map((x) => mainPrint(x[2]))
  },
  parse(text, byId) {
    const { deck: m, unknown, prints } = parseMagicList(text, [...cards.values()])
    const print = (id: string) => {
      const want = prints.get(id)
      const p = want && cards.get(id)?.prints.find((x) => x.set === want.set && x.num === want.num)
      if (p) return `mtg:${p.sid}`
      const known = cards.get(id)?.prints.flatMap((x) => byId.get(`mtg:${x.sid}`) ?? []) ?? []
      return known.length ? mainPrint(known).id : id
    }
    const list = (l: Record<string, number>) => Object.fromEntries(Object.entries(l).map(([id, n]) => [print(id), n]))
    const [leader, second] = m.commanders
    const parts: NonNullable<DeckList['parts']> = {}
    if (total(m.side)) parts.side = list(m.side)
    if (second) parts.partner = { [print(second)]: 1 }
    return { deck: { leader: leader ? print(leader) : null, cards: list(m.main), ...(Object.keys(parts).length && { parts }) }, unknown, guessed: [] }
  },
  toText: (d, byId) => magicListText(toMagicDeck(d, byId, 'casual'), cards),
  importHint: '4 Lightning Bolt',
  stats(d, byId) {
    const s = deckStats(toMagicDeck(d, byId, 'casual'), cards)
    const spells = s.curve.reduce((a, b) => a + b, 0)
    const deck = toMagicDeck(d, byId, 'casual')
    const mv = [...Object.entries(deck.main), ...deck.commanders.map((id) => [id, 1] as const)].reduce((t, [id, n]) => t + (cards.get(id) && !/\bLand\b/.test(cards.get(id)!.type.split('//')[0]) ? cards.get(id)!.mv * n : 0), 0)
    return [
      ['Terrenos', `${s.types.Terreno}`],
      ['Criaturas', `${s.types.Criatura}`],
      ['Outras mágicas', `${spells - s.types.Criatura}`],
      ['Valor de mana médio', spells ? (mv / spells).toFixed(1).replace('.', LANG === 'pt' ? ',' : '.') : '0'],
    ]
  },
  tag: (c) => `${c.packId.toUpperCase()} ${c.more?.num ?? ''}`,
  facts: (c) => {
    const m = cardOf(c)
    return (
      [
        ['Custo de mana', m?.mana.replace(/\{([^}]+)\}/g, '$1 ').trim()],
        ['Tipo', m?.type],
        [/Planeswalker/.test(m?.type ?? '') ? 'Lealdade' : 'Poder e resistência', c.more?.stats],
        ['Coleção', setNames.find((s) => s[0] === c.packId)?.[1]],
        ['Raridade', RARITY_PT[c.rarity] ?? c.rarity],
      ] as [string, string | undefined][]
    ).flatMap(([k, v]) => (v ? [[k, v] as [string, string]] : []))
  },
  hand: {
    mulligans: 6,
    hint: 'A cada troca, compre 7 de novo e, ao ficar com a mão, ponha no fundo do grimório 1 carta para cada troca que fez.',
  },
  price: { name: 'Liga Magic', url: (c) => `https://www.ligamagic.com.br/?${new URLSearchParams({ view: 'cards/search', card: enName(c).split(' // ')[0], tipo: '1' })}` },
}
export default magicData

