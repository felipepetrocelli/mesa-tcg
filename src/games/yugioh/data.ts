import type { Card } from '../../features/decks/cards'
import { LANG, pick } from '../../i18n'
import { assetUrl, fold } from '../kit'
import type { DeckList, GameData, ImportResult } from '../types'

/** Catálogo gerado por scripts/yugioh-catalog.ts, a partir do YAML Yugi. */
export type RawYgo = {
  cards: [
    /** Código de 8 números impresso na carta, sem zeros à esquerda; "k123" (id da Konami) se ela não tem. */
    id: string,
    konami: number,
    name: string,
    pt: string | 0,
    kind: 'M' | 'S' | 'T',
    /** "Spellcaster/Effect", "Quick-Play", "Counter". */
    line: string,
    attribute: string | 0,
    /** Nível, Classe (Xyz) ou setas (Link). */
    level: number,
    /** -1 = "?". */
    atk: number,
    def: number,
    /** Escala de Pêndulo; -1 = não é Pêndulo. */
    scale: number,
    /** 1 = saiu no TCG, 2 = saiu no OCG. */
    region: number,
    /** Conta como esta outra carta no limite de cópias ("Harpie Lady 1" é "Harpie Lady"). */
    same: string | 0,
    /** Códigos das coleções, sem o idioma: "LOB-005 SYE-001". */
    prints: string,
  ][]
  /** Código de arte alternativa → id. */
  alts: Record<string, string>
  /** Código → nome e dia do lançamento no TCG ('' = não se sabe). */
  sets: Record<string, [name: string, date: string]>
}
/** Limite de cópias (0 a 2) ou pontos do Genesys, pelo id da Konami. */
export type RawLimits = { format: 'tcg' | 'ocg' | 'genesys'; date: string; regulation: Record<string, number> }

const SOURCE = 'https://raw.githubusercontent.com/DawnbrandBots'
const COPIES = 3
export const GENESYS_CAP = 100
/** Proibidas só no duelo por câmera (Remote Duel), porque revelam cartas que o oponente não pode conferir. Konami, 11/03/2022. */
const REMOTE = new Set(
  [
    'Ancient Telescope', 'Blizzard Warrior', 'Contact with the Aquamirror', 'Dark Scorpion - Chick the Yellow', 'Destiny HERO - Dominance', 'Diabolos, King of the Abyss',
    'Flower Cardian Peony with Butterfly', "Goddess Skuld's Oracle", 'Parasite Paracide', 'Senri Eye', 'Spell Vanishing', 'SPYRAL GEAR - Drone', 'Transmission Gear',
  ].map(fold),
)

/** Coleção anunciada que ainda não saiu fica no fim da lista, sem data; no dia do lançamento vira novidade. */
const released = (date: string) => (date <= new Date().toISOString().slice(0, 10) ? date : '')

const nameOf = (c: Card) => c.enName ?? c.name
const has = (c: Card, t: string) => c.types.includes(t)
const isLink = (c: Card) => c.category === 'Monster' && has(c, 'Link')
const isPendulum = (c: Card) => c.more?.scale !== undefined
const isExtra = (c: Card) => c.category === 'Monster' && ['Fusion', 'Synchro', 'Xyz', 'Link'].some((t) => has(c, t))

let alts: Record<string, string> = {}
let limits: Partial<Record<RawLimits['format'], RawLimits>> = {}

/** Exportado para testes. */
export function readCatalog(d: RawYgo, l: RawLimits[], pt = LANG === 'pt'): Card[] {
  alts = d.alts
  limits = Object.fromEntries(l.map((x) => [x.format, x]))
  return d.cards.map(([code, konami, name, ptName, kind, line, attribute, level, atk, def, scale, region, same, prints]) => {
    const id = `ygo:${code}`
    const local = pt && ptName ? ptName : name
    const monster = kind === 'M'
    const types = line ? line.split('/') : []
    return {
      id,
      baseId: id,
      name: local,
      ...(local !== name && { enName: name }),
      category: monster ? 'Monster' : kind === 'S' ? 'Spell' : 'Trap',
      colors: attribute ? [attribute] : [],
      cost: monster ? level : null,
      power: monster && atk >= 0 ? atk : null,
      counter: null,
      rarity: '',
      types,
      packId: prints.split('-')[0],
      img: '',
      same: id,
      more: {
        konami,
        region,
        prints,
        ...(ptName && { ptName }),
        ...(same && { copyOf: `ygo:${same}` }),
        ...(monster && { atk: atk < 0 ? '?' : atk, ...(!types.includes('Link') && { def: def < 0 ? '?' : def }) }),
        ...(scale >= 0 && { scale }),
      },
    }
  })
}

const getJson = async <T>(url: string): Promise<T> => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json() as Promise<T>
}
/** A lista que vale hoje, direto da fonte. "current" lá é um atalho: o conteúdo é o nome do arquivo. */
async function liveLimits(old: RawLimits): Promise<RawLimits> {
  try {
    const dir = `${SOURCE}/yaml-yugi-limit-regulation/HEAD/data/${old.format}`
    const r = await fetch(`${dir}/current.vector.json`, { signal: AbortSignal.timeout(4000) })
    const file = r.ok ? (await r.text()).trim() : ''
    if (!/^\d{4}-\d\d-\d\d\.vector\.json$/.test(file) || file.slice(0, 10) <= old.date) return old
    const x = await getJson<Omit<RawLimits, 'format'>>(`${dir}/${file}`)
    return x.regulation && typeof x.regulation === 'object' ? { ...x, format: old.format } : old
  } catch {
    return old // Sem internet para a fonte: vale a lista que veio com o app.
  }
}

let raw: Promise<RawYgo> | null = null
const loadRaw = () => (raw ??= getJson<RawYgo>(assetUrl('/yugioh/cards.json')).catch((e) => ((raw = null), Promise.reject(e))))
let catalog: Promise<Card[]> | null = null

const RACE_PT: Record<string, string> = {
  Warrior: 'Guerreiro', Machine: 'Máquina', Fiend: 'Demônio', Dragon: 'Dragão', Spellcaster: 'Mago', Fairy: 'Fada', Beast: 'Besta', 'Winged Beast': 'Besta Alada', Cyberse: 'Ciberso', Insect: 'Inseto',
  Zombie: 'Zumbi', Rock: 'Rocha', 'Beast-Warrior': 'Besta-Guerreira', Plant: 'Planta', Psychic: 'Psíquico', Reptile: 'Réptil', Pyro: 'Piro', Thunder: 'Trovão', Dinosaur: 'Dinossauro', Fish: 'Peixe',
  'Sea Serpent': 'Serpente Marinha', Illusion: 'Ilusão', 'Divine-Beast': 'Besta Divina', Aqua: 'Aqua', Wyrm: 'Wyrm',
}
const TYPE_PT: Record<string, string> = {
  Effect: 'Efeito', Normal: 'Normal', Fusion: 'Fusão', Synchro: 'Sincro', Xyz: 'Xyz', Link: 'Link', Ritual: 'Ritual', Pendulum: 'Pêndulo', Tuner: 'Regulador', Flip: 'Virar', Gemini: 'Gêmeos', Union: 'União', Spirit: 'Espírito', Toon: 'Toon',
}
const PROP_PT: Record<string, string> = { Normal: 'Normal', Continuous: 'Contínua', 'Quick-Play': pick('Rápida', 'Quick-Play'), Equip: 'de Equipamento', Field: 'de Campo', Ritual: 'de Ritual', Counter: 'de Resposta' }
const ATTR: [string, string, string][] = [
  ['LIGHT', 'LUZ', '#d8b21a'],
  ['DARK', 'TREVAS', '#5b3b7a'],
  ['EARTH', 'TERRA', '#8a6a3a'],
  ['WATER', 'ÁGUA', '#2f7fc0'],
  ['FIRE', 'FOGO', '#cf3d2a'],
  ['WIND', 'VENTO', '#3f9a55'],
  ['DIVINE', 'DIVINO', '#c79a2b'],
]
const typePt = (c: Card) => c.types.map((t) => (c.category === 'Monster' ? (RACE_PT[t] ?? TYPE_PT[t] ?? t) : (PROP_PT[t] ?? t)))

const FORMATS = [
  { id: 'tcg', label: 'Avançado (TCG)', hint: 'O dos torneios no Brasil, com a lista oficial de proibidas e limitadas.' },
  { id: 'genesys', label: 'Genesys', hint: `Sem lista de proibidas: as cartas fortes custam pontos, até ${GENESYS_CAP} no deck todo. Sem monstros Link e Pêndulo.` },
  { id: 'ocg', label: 'OCG (Japão)', hint: 'Cartas e lista de proibidas do Japão e da Ásia.' },
  { id: 'livre', label: 'Livre (sem restrições)', hint: 'Todas as cartas valem, até 3 cópias de cada.' },
]

const regulation = (c: Card, f: RawLimits['format']) => limits[f]?.regulation[String(c.more?.konami ?? 0)]
const points = (c: Card) => regulation(c, 'genesys') ?? 0
function maxCopies(c: Card, format: string): number {
  if (cardIssue(c, format)) return 0
  return format === 'tcg' || format === 'ocg' ? (regulation(c, format) ?? COPIES) : COPIES
}
function cardIssue(c: Card, format: string): string | null {
  if (format === 'livre') return null
  if (!(Number(c.more?.region) & (format === 'ocg' ? 2 : 1))) return format === 'ocg' ? 'Ainda não saiu no OCG' : 'Ainda não saiu no TCG'
  if (format === 'genesys') return isLink(c) || isPendulum(c) ? 'Link e Pêndulo não entram no Genesys' : null
  return regulation(c, format as 'tcg' | 'ocg') === 0 ? pick('Proibida', 'Forbidden') : null
}

type Row = { c: Card; n: number; part: string }
const cardsOf = (d: DeckList): [string, Record<string, number>][] => [['main', d.cards], ['extra', d.parts?.extra ?? {}], ['side', d.parts?.side ?? {}]]
const rows = (d: DeckList, byId: Map<string, Card>): Row[] => cardsOf(d).flatMap(([part, cards]) => Object.entries(cards).flatMap(([id, n]) => (byId.has(id) && n > 0 ? [{ c: byId.get(id)!, n, part }] : [])))
const total = (cards: Record<string, number> | undefined) => Object.values(cards ?? {}).reduce((a, b) => a + b, 0)
const sum = (list: Row[], test: (r: Row) => boolean) => list.reduce((t, r) => t + (test(r) ? r.n : 0), 0)
/** O limite de 3 vale pelo nome: há cartas com dois códigos ("Dark Magician") e cartas que contam como outra. */
const copyKey = (c: Card, byId: Map<string, Card>) => nameOf(byId.get(String(c.more?.copyOf ?? '')) ?? c)
const PARTS: [id: string, label: string, min: number, max: number][] = [['main', 'Principal', 40, 60], ['extra', 'Adicional', 0, 15], ['side', 'Auxiliar', 0, 15]]
const partOf = (c: Card) => (isExtra(c) ? 'extra' : 'main')

/** "LOB-EN005", "lob-pt005", "LOB-005" → "LOB-005", como no catálogo. */
export function printCode(q: string): string | null {
  const s = q.trim().toUpperCase()
  return /^[A-Z0-9]{2,5}-[A-Z]{0,4}\d{2,4}$/.test(s) ? s.replace(/-(EN|PT|E|P)(?=[A-Z]{0,2}\d)/, '-') : null
}
/** Carta pelo código de 8 números, com ou sem zeros à esquerda, inclusive o de arte alternativa. */
function byPasscode(byId: Map<string, Card>, code: string | number): Card | undefined {
  const n = String(code).replace(/^0+(?=\d)/, '')
  return byId.get(`ygo:${n}`) ?? byId.get(`ygo:${alts[n]}`)
}

let names: { key: object; map: Map<string, Card> } | null = null
/** Nome em inglês ou português → carta. */
function nameTable(byId: Map<string, Card>) {
  if (names?.key === byId) return names.map
  const map = new Map<string, Card>()
  const add = (n: unknown, c: Card) => {
    const k = n ? fold(String(n)) : ''
    const old = map.get(k)
    // Nome repetido: vale a que saiu no TCG.
    if (k && (!old || (!(Number(old.more?.region) & 1) && Number(c.more?.region) & 1))) map.set(k, c)
  }
  for (const c of byId.values()) add(nameOf(c), c)
  // Os nomes em inglês têm prioridade: um nome em português igual não troca a carta.
  for (const c of byId.values()) if (c.more?.ptName && !map.has(fold(String(c.more.ptName)))) add(c.more.ptName, c)
  names = { key: byId, map }
  return map
}

const HEADER = /^(main|extra|side|principal|adicional|auxiliar|deck principal|deck adicional|deck auxiliar|monstros?|monsters?|spells?|traps?|magias?|armadilhas?)(?: deck)?\s*(?:[:(-]?\s*\d*\s*\)?)$/i

function parse(text: string, byId: Map<string, Card>): ImportResult {
  const parts: Record<string, Record<string, number>> = { main: {}, extra: {}, side: {} }
  const unknown: string[] = []
  const put = (p: string, c: Card, n = 1) => (parts[p][c.id] = (parts[p][c.id] ?? 0) + n)
  const code = (side: boolean, v: string | number) => {
    const c = byPasscode(byId, v)
    if (c) put(side ? 'side' : partOf(c), c)
    else unknown.push(String(v))
  }
  const ydke = /ydke:\/\/([^!\s]*)!([^!\s]*)!([^!\s]*)/.exec(text)
  if (ydke) {
    for (const i of [1, 2, 3]) {
      let bin = ''
      try {
        bin = atob(ydke[i])
      } catch {
        unknown.push(ydke[i].slice(0, 40))
      }
      for (let k = 0; k + 3 < bin.length; k += 4) code(i === 3, new DataView(Uint8Array.from(bin.slice(k, k + 4), (x) => x.charCodeAt(0)).buffer).getUint32(0, true))
    }
  } else {
    const t = nameTable(byId)
    let side = false
    for (const line of text.split(/\r?\n/).map((l) => l.trim())) {
      const h = HEADER.exec(line.replace(/^[#!=\-\s]+/, '').replace(/[=\-\s]+$/, ''))
      if (h) {
        side = /side|auxiliar/i.test(h[1])
        continue
      }
      if (!line || /^(#|\/\/)/.test(line) || /^total\b/i.test(line)) continue
      if (/^\d{4,9}$/.test(line)) {
        code(side, line)
        continue
      }
      const whole = t.get(fold(line)) // "7 Colored Fish": o número é do nome.
      const lead = /^(\d{1,2})\s*[xX×]?\s+(.+)$|^(\d{1,2})[xX×](.+)$/.exec(line)
      const tail = lead ? null : /^(.+?)\s+[xX×]\s?(\d{1,2})$/.exec(line)
      const name = lead?.[2] ?? lead?.[4] ?? tail?.[1] ?? line
      const n = Number(lead?.[1] ?? lead?.[3] ?? tail?.[2] ?? 1)
      const c = whole ?? t.get(fold(name)) ?? t.get(fold(name.replace(/\s*[([][^)\]]*[)\]]\s*$/, '')))
      if (!c) unknown.push(line)
      else if (n) put(side ? 'side' : partOf(c), c, whole ? 1 : n)
    }
  }
  const { main: cards, ...rest } = parts
  const deck: DeckList = { leader: null, cards, parts: rest }
  deck.leader = coverOf(deck, byId)
  return { deck, unknown, guessed: [] }
}

/** Capa do deck enquanto o jogador não escolhe: o monstro do Principal com mais cópias e mais ATK. */
export function coverOf(d: DeckList, byId: Map<string, Card>): string | null {
  const list = rows(d, byId).filter((r) => r.part === 'main' && r.c.category === 'Monster')
  return list.sort((a, b) => b.n - a.n || (b.c.power ?? 0) - (a.c.power ?? 0))[0]?.c.id ?? null
}

/** Texto do deck para outros programas (.ydk). Carta sem código de 8 números não tem como entrar. */
const ydkPart = (cards: Record<string, number> | undefined) => Object.entries(cards ?? {}).flatMap(([id, n]) => (/^ygo:\d+$/.test(id) ? Array<string>(n).fill(id.slice(4)) : []))
export const toYdk = (d: DeckList) => ['#created by Playmat Live', '#main', ...ydkPart(d.cards), '#extra', ...ydkPart(d.parts?.extra), '!side', ...ydkPart(d.parts?.side), ''].join('\n')

/** A carta no banco oficial da Konami, com foto e texto. */
export const officialUrl = (c: Card): string | null =>
  c.more?.konami ? `https://www.db.yugioh-card.com/yugiohdb/card_search.action?ope=2&cid=${c.more.konami}&request_locale=${LANG === 'pt' ? 'pt' : 'en'}` : null

const byLine = (id: string, label: string, list: string[], pt: Record<string, string>, category?: string) => ({
  id,
  label,
  options: list.map((v): [string, string] => [v, pt[v] ?? v]),
  test: (c: Card, v: string) => (!category || c.category === category) && c.types.includes(v),
})
const range = (id: string, label: string, of: (c: Card) => unknown, steps: [string, number, number][]) => ({
  id,
  label,
  options: steps.map(([l], i): [string, string] => [String(i), l]),
  test: (c: Card, v: string) => {
    const n = of(c)
    return typeof n === 'number' && n >= steps[Number(v)][1] && n <= steps[Number(v)][2]
  },
})

const yugiohData: GameData = {
  catalog: () =>
    (catalog ??= Promise.all([loadRaw(), getJson<RawLimits[]>(assetUrl('/yugioh/limits.json')).then((l) => Promise.all(l.map(liveLimits)))]).then(
      ([d, l]) => readCatalog(d, l),
      (e) => ((catalog = null), Promise.reject(e)),
    )),
  // Sem `text`: o app não escreve o texto da carta, só leva ao site da Konami (docs/yugioh.md).
  official: { name: 'banco oficial da Konami', url: officialUrl },
  categories: [
    ['Monster', 'Monstro'],
    ['Spell', 'Magia'],
    ['Trap', 'Armadilha'],
  ],
  colors: { label: 'Atributo', list: ATTR },
  filters: (all) => {
    const races = Object.keys(RACE_PT).filter((r) => all.some((c) => c.types.includes(r)))
    return [
      byLine('kind', 'Categoria do monstro', Object.keys(TYPE_PT), TYPE_PT, 'Monster'),
      byLine('race', 'Tipo do monstro', races, RACE_PT, 'Monster'),
      { id: 'prop', label: 'Magia ou Armadilha', options: Object.entries(PROP_PT), test: (c, v) => c.category !== 'Monster' && c.types.includes(v) },
      range('level', 'Nível, Classe ou Link', (c) => c.cost, [['1 a 3', 1, 3], ['4', 4, 4], ['5 e 6', 5, 6], ['7 e 8', 7, 8], ['9 ou mais', 9, 13]]),
      range('atk', 'ATK', (c) => c.power, [['até 1000', 0, 1000], ['1001 a 1900', 1001, 1900], ['1901 a 2500', 1901, 2500], ['2501 a 3000', 2501, 3000], ['mais de 3000', 3001, 99999]]),
      { id: 'limit', label: 'Lista do TCG', options: [['0', pick('Proibida', 'Forbidden')], ['1', 'Limitada (1)'], ['2', 'Semilimitada (2)']], test: (c, v) => regulation(c, 'tcg') === Number(v) },
    ]
  },
  sets: async () => Object.entries((await loadRaw()).sets).map(([code, [name, date]]) => ({ code, name: `${name} (${code})`, date: released(date) })),
  setOf: (c) => c.packId,
  // Uma carta só no catálogo, com os códigos de todas as coleções em que ela saiu.
  inSet: (c, set) => ` ${c.more?.prints}`.includes(` ${set}-`),
  curve: { title: 'Monstros por Nível', each: 'Nível' },
  formats: FORMATS,
  cardIssue,
  issues(d, byId, format) {
    const list = rows(d, byId)
    const out: string[] = []
    for (const [part, cards] of cardsOf(d)) {
      const [, label, min, max] = PARTS.find((p) => p[0] === part)!
      const n = total(cards)
      if (n < min) out.push(`Faltam ${min - n} cartas no Deck ${label}`)
      if (n > max) out.push(`${n - max} cartas a mais no Deck ${label}`)
    }
    const wrong = list.filter((r) => r.part !== 'side' && r.part !== partOf(r.c))
    if (wrong.length) out.push(`Na parte errada do deck: ${wrong.map((r) => r.c.name).join(', ')}`)
    const off = new Map<string, string[]>()
    const copies = new Map<string, { c: Card; n: number; max: number }>()
    for (const { c, n } of list) {
      const why = cardIssue(c, format)
      if (why) off.set(why, [...new Set([...(off.get(why) ?? []), c.name])])
      const k = copyKey(c, byId)
      const x = copies.get(k) ?? { c, n: 0, max: COPIES }
      copies.set(k, { c, n: x.n + n, max: Math.min(x.max, why ? COPIES : maxCopies(c, format)) })
    }
    for (const [why, l] of off) out.push(`${why}: ${l.join(', ')}`)
    for (const max of [1, 2, 3]) {
      const over = [...copies.values()].filter((x) => x.max === max && x.n > max)
      if (over.length) out.push(`Mais de ${max === 1 ? '1 cópia' : `${max} cópias`}: ${over.map((x) => x.c.name).join(', ')}`)
    }
    const p = list.reduce((t, r) => t + points(r.c) * r.n, 0)
    if (format === 'genesys' && p > GENESYS_CAP) out.push(`${p} pontos: passou do limite de ${GENESYS_CAP}`)
    return out
  },
  room(d, c, byId, format) {
    const list = rows(d, byId)
    const key = copyKey(c, byId)
    const part = partOf(c)
    const left = PARTS.find((p) => p[0] === part)![3] - total(part === 'main' ? d.cards : d.parts?.extra)
    const side = 15 - total(d.parts?.side)
    return Math.max(0, Math.min(Math.max(left, side), maxCopies(c, format) - sum(list, (r) => copyKey(r.c, byId) === key)))
  },
  partOf,
  canLead: (c) => c.category === 'Monster',
  group: (c) => (isExtra(c) ? (TYPE_PT[c.types.find((t) => ['Fusion', 'Synchro', 'Xyz', 'Link'].includes(t))!] ?? 'Adicional') : c.category === 'Monster' ? 'Monstros' : c.category === 'Spell' ? 'Magias' : 'Armadilhas'),
  search(all, q, limit) {
    const text = q.trim()
    const n = /^\d{4,8}$/.test(text) ? text.replace(/^0+(?=\d)/, '') : ''
    const exact = n ? all.find((c) => c.id === `ygo:${n}` || c.id === `ygo:${alts[n]}`) : undefined
    if (exact) return [exact]
    const print = printCode(text)
    if (print) {
      const l = all.filter((c) => String(c.more?.prints).split(' ').includes(print))
      if (l.length) return l.slice(0, limit)
    }
    const fq = fold(text)
    if (!fq) return []
    const scored: [number, Card][] = []
    for (const c of all) {
      let s = 0
      for (const name of [nameOf(c), c.more?.ptName]) {
        const f = name ? fold(String(name)) : ''
        s = Math.max(s, f === fq ? 6 : f.startsWith(fq) ? 4 : f.includes(fq) ? 2 : 0)
      }
      // Quem joga aqui usa o TCG: carta que só saiu no Japão vem depois.
      if (s) scored.push([s + (Number(c.more?.region) & 1), c])
    }
    return scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).slice(0, limit).map((x) => x[1])
  },
  parse,
  toText(d, byId) {
    const list = rows(d, byId)
    return PARTS.flatMap(([id]) => {
      const l = list.filter((r) => r.part === id)
      return l.length ? [`${id === 'main' ? 'Main' : id === 'extra' ? 'Extra' : 'Side'} Deck: ${sum(l, () => true)}`, ...l.map((r) => `${r.n} ${nameOf(r.c)}`), ''] : []
    }).join('\n')
  },
  // Não há troca de mão no Yu-Gi-Oh!.
  hand: { mulligans: 0, hint: 'Quem começa não compra carta nem ataca no primeiro turno.' },
  importHint: '3 Ash Blossom & Joyous Spring',
  codeHint: 'LOB-005',
  stats(d, byId) {
    const list = rows(d, byId)
    const main = (cat: string) => String(sum(list, (r) => r.part === 'main' && r.c.category === cat))
    const p = list.reduce((t, r) => t + points(r.c) * r.n, 0)
    const remote = [...new Set(list.filter((r) => REMOTE.has(fold(nameOf(r.c)))).map((r) => r.c.name))]
    return [
      ['Monstros', main('Monster')],
      ['Magias', main('Spell')],
      ['Armadilhas', main('Trap')],
      ['Pontos no Genesys', String(p)],
      ...(remote.length ? [['Proibidas no duelo por câmera oficial', remote.join(', ')] as [string, string]] : []),
    ]
  },
  tag: (c) => String(c.more?.prints).split(' ').find((p) => p && !p.includes('?')) ?? c.id.slice(4),
  facts(c) {
    const lvl = isLink(c) ? 'Link' : has(c, 'Xyz') ? 'Classe' : 'Nível'
    const limit = regulation(c, 'tcg')
    return [
      ['Atributo', ATTR.find((a) => a[0] === c.colors[0])?.[1]],
      [c.category === 'Monster' ? 'Tipo' : c.category === 'Spell' ? 'Magia' : 'Armadilha', typePt(c).join(' / ')],
      [lvl, c.cost],
      ['ATK', c.more?.atk],
      ['DEF', c.more?.def],
      ['Escala de Pêndulo', c.more?.scale],
      ['TCG', limit === undefined ? '' : limit === 0 ? pick('Proibida', 'Forbidden') : limit === 1 ? 'Limitada (1 cópia)' : 'Semilimitada (2 cópias)'],
      ['Genesys', points(c) ? `${points(c)} pontos` : ''],
      ['Código', /^ygo:\d/.test(c.id) ? c.id.slice(4).padStart(8, '0') : ''],
    ].flatMap(([k, v]) => (v !== undefined && v !== null && v !== '' ? [[String(k), String(v)] as [string, string]] : []))
  },
}
export default yugiohData
