/** Cartas e regras de Riftbound. Regras: Core Rules e Tournament Rules de 09/10/2026 e lista de banidas de 23/11/2026 (playriftbound.com/en-us/rules-hub). */
import { pick } from '../../i18n'
import type { RiftCard, RiftCatalog } from '../../../shared/riftbound'
import type { Card } from '../../features/decks/cards'
import { assetUrl, fold } from '../kit'
import type { DeckList, GameData } from '../types'

const MAIN = 40
const RUNES = 12
const FIELDS = 3
const SIDE = 10
const COPIES = 3
const SIGNATURES = 3

/** Banidas no Construído e nas duplas. */
const BANNED = new Set(
  [
    'Called Shot', 'Ekko, Recurrent', 'Draven, Vanquisher', 'Fight or Flight', 'Scrapheap', 'Stealthy Pursuer', 'Stacked Deck', 'Riven, Broken Blade', "Zhonya's Hourglass",
    'Stellacorn Herder', 'Nocturne, Horrifying', 'Rhasa the Sunderer', 'Brynhir Thundersong', 'Dazzling Aurora', 'Baited Hook',
    "The Arena's Greatest", "Aspirant's Climb", 'The Dreaming Tree', 'Obelisk of Power', "Reaver's Row", 'Star Spring', "Emperor's Dais",
  ].map(fold),
)
/** Só nas duplas. */
const BANNED_2V2 = new Set(['Master Yi, Wuju Bladesman'].map(fold))
const FORMATS = [
  { id: 'construido', label: 'Construído', hint: 'Um contra um, com a lista de banidas de 23/11/2026.' },
  { id: 'duplas', label: 'Duplas (2v2)', hint: 'A lista do Construído e mais a lenda Master Yi, Wuju Bladesman.' },
  { id: 'livre', label: 'Livre (sem banidas)', hint: 'Todas as cartas valem.' },
]
const DOMAINS: [string, string, string][] = [
  ['Fury', 'Fúria', '#d8432f'],
  ['Calm', 'Calma', '#4fa86a'],
  ['Mind', 'Mente', '#3a7fd6'],
  ['Body', 'Corpo', '#e08a2b'],
  ['Chaos', 'Caos', '#8a4fc0'],
  ['Order', 'Ordem', '#d9b92c'],
]
const KIND_PT: Record<string, string> = { Unit: 'Unidade', Spell: pick('Feitiço', 'Spell'), Gear: 'Equipamento', Legend: 'Lenda', Battlefield: 'Campo de batalha', Rune: 'Runa', Token: 'Ficha' }
const GROUPS: Record<string, string> = { Champion: 'Campeões', Unit: 'Unidades', Spell: pick('Feitiços', 'Spells'), Gear: 'Equipamentos', Legend: 'Lendas', Battlefield: 'Campos de batalha', Rune: 'Runas', Token: 'Fichas' }

const isChampion = (c: Card) => c.category === 'Unit' && !!c.more?.champion
const isSignature = (c: Card) => !!c.more?.signature
const isUnique = (c: Card) => !!c.effect?.includes('[Unique]')
const code = (c: Card) => `${c.packId}-${c.more?.num}`

let setNames: RiftCatalog['sets'] = []
/** Exportado para testes. */
export function readCatalog(d: RiftCatalog): Card[] {
  setNames = d.sets
  // "Ekko" sai de "Ekko, Recurrent": é a marca que liga a lenda ao campeão e às cartas de assinatura.
  const champs = new Set(d.cards.filter((c) => c.champion).map((c) => c.name.split(',')[0]))
  return d.cards.map((c: RiftCard) => {
    const champ = c.tags.find((t) => champs.has(t))
    const name = c.kind === 'Legend' && champ && !fold(c.name).startsWith(fold(champ)) ? `${champ}, ${c.name}` : c.name
    return {
      id: c.id,
      baseId: c.id,
      name,
      category: c.kind,
      colors: c.domains,
      cost: c.energy,
      power: null,
      counter: null,
      rarity: c.rarity,
      types: c.tags,
      packId: c.set,
      img: '',
      effect: c.text || null,
      same: `${c.kind} ${fold(name)}`,
      more: { num: c.num, champ, power: c.power ?? undefined, might: c.might ?? undefined, champion: c.champion && 1, signature: c.signature && 1 },
    }
  })
}

let catalog: Promise<Card[]> | null = null
const loadCatalog = () =>
  (catalog ??= fetch(assetUrl('/api/riftbound/cards'))
    .then((r) => {
      if (!r.ok) throw new Error(r.status === 503 ? 'As cartas de Riftbound ainda não foram liberadas pela Riot.' : `HTTP ${r.status}`)
      return r.json() as Promise<RiftCatalog>
    })
    .then(readCatalog)
    .catch((e) => {
      catalog = null
      throw e
    }))

type Row = { c: Card; n: number }
const rows = (cards: Record<string, number> | undefined, byId: Map<string, Card>): Row[] => Object.entries(cards ?? {}).flatMap(([id, n]) => (n > 0 && byId.has(id) ? [{ c: byId.get(id)!, n }] : []))
const total = (cards: Record<string, number> | undefined) => Object.values(cards ?? {}).reduce((a, b) => a + b, 0)
const count = (list: Row[], test: (c: Card) => boolean) => list.reduce((t, r) => t + (test(r.c) ? r.n : 0), 0)
const names = (list: Row[]) => [...new Set(list.map((r) => r.c.name))].join(', ')
const split = (d: DeckList, byId: Map<string, Card>) => ({
  legend: d.leader ? byId.get(d.leader) : undefined,
  main: rows(d.cards, byId),
  runes: rows(d.parts?.runes, byId),
  fields: rows(d.parts?.battlefields, byId),
  side: rows(d.parts?.side, byId),
})

function cardIssue(c: Card, format: string): string | null {
  if (c.category === 'Token') return 'Ficha não entra no deck'
  if (format === 'livre') return null
  if (BANNED.has(fold(c.name)) || (format === 'duplas' && BANNED_2V2.has(fold(c.name)))) return 'Banida'
  return null
}
const partOf = (c: Card) => ({ Legend: 'lead', Rune: 'runes', Battlefield: 'battlefields' })[c.category] ?? 'main'
/** O campeão escolhido é uma unidade campeã com a marca da lenda, e não pode ser de assinatura. */
const fitsLegend = (c: Card, legend: Card) => isChampion(c) && !isSignature(c) && !!legend.more?.champ && c.types.includes(String(legend.more.champ))

const sizeIssue = (what: string, n: number, want: number) => (n === want ? [] : [`${what}: ${n < want ? `faltam ${want - n}` : `${n - want} a mais`}`])

const LINE = /^(\d{1,2})\s*[xX×]?\s+(.+)$/
const CODE = /\b([A-Z]{3})[\s-]?((?:SP|R|T)?\d{1,3}[a-z]?)\b/i
const plainNum = (n: string) => n.toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1')
const HEAD: [RegExp, string][] = [
  [/^(legend|lenda)/i, 'lead'],
  [/^(side|reserva)/i, 'side'],
  [/^(rune|runa)/i, 'runes'],
  [/^(battlefield|campos? de batalha)/i, 'battlefields'],
  [/^(champion|campe|chosen|main|deck|units?|unidades|spells?|feiti|gear|equipamento)/i, 'main'],
]

let lookup: { key: object; code: Map<string, Card>; name: Map<string, Card> } | null = null
function tables(key: object, all: Iterable<Card>) {
  if (lookup?.key === key) return lookup
  lookup = { key, code: new Map(), name: new Map() }
  for (const c of all) {
    const k = `${c.packId} ${plainNum(String(c.more?.num))}`
    if (!lookup.code.has(k)) lookup.code.set(k, c)
    // A primeira impressão de cada nome é a comum. A lenda também vale pelo nome impresso, sem o campeão.
    for (const n of [c.name, ...(c.category === 'Legend' ? [c.name.slice(c.name.indexOf(',') + 1)] : [])]) if (!lookup.name.has(fold(n)) && c.category !== 'Token') lookup.name.set(fold(n), c)
  }
  return lookup
}
const byCode = (t: { code: Map<string, Card> }, text: string) => {
  const m = CODE.exec(text)
  return m ? t.code.get(`${m[1].toUpperCase()} ${plainNum(m[2])}`) : undefined
}

const riftboundData: GameData = {
  catalog: loadCatalog,
  async text() {
    /* o texto já vem no catálogo */
  },
  official: { name: 'playriftbound.com', url: () => 'https://playriftbound.com/en-us/card-gallery/' },
  categories: ['Legend', 'Unit', 'Spell', 'Gear', 'Battlefield', 'Rune'].map((k) => [k, KIND_PT[k]]),
  colors: { label: 'Domínio', list: DOMAINS },
  filters: (all) => {
    const opts = (get: (c: Card) => (string | number | null | undefined)[]) => [...new Set(all.flatMap(get).filter((x) => x !== null && x !== undefined && x !== '').map(String))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((x) => [x, x] as [string, string])
    return [
      { id: 'energy', label: 'Energia', options: opts((c) => [c.cost]), test: (c, v) => String(c.cost) === v },
      { id: 'might', label: 'Força (Might)', options: opts((c) => [c.more?.might]), test: (c, v) => String(c.more?.might) === v },
      {
        id: 'class',
        label: 'Classe',
        options: [['champion', 'Campeão'], ['signature', 'Assinatura']],
        test: (c, v) => (v === 'champion' ? isChampion(c) : isSignature(c)),
      },
      { id: 'tag', label: 'Marca', options: opts((c) => c.types), test: (c, v) => c.types.includes(v) },
      { id: 'rar', label: 'Raridade', options: opts((c) => [c.rarity]), test: (c, v) => c.rarity === v },
    ]
  },
  sets: async () => {
    await loadCatalog()
    return setNames.map((s) => ({ code: s.id, name: `${s.name} (${s.id})`, date: '' }))
  },
  setOf: (c) => c.packId,
  formats: FORMATS,
  cardIssue,
  issues(d, byId, format) {
    const { legend, main, runes, fields, side } = split(d, byId)
    const deck = [...main, ...side]
    const all = [...deck, ...runes, ...fields]
    const out: string[] = []
    if (legend?.category !== 'Legend') out.push('Falta a lenda')
    out.push(...sizeIssue('Deck principal', total(d.cards), MAIN))
    out.push(...sizeIssue('Runas', total(d.parts?.runes), RUNES))
    out.push(...sizeIssue('Campos de batalha', total(d.parts?.battlefields), FIELDS))
    if (total(d.parts?.side) > SIDE) out.push(`Reserva: ${total(d.parts?.side) - SIDE} a mais`)
    if (legend && !main.some((r) => fitsLegend(r.c, legend))) out.push(`Falta um campeão ${legend.more?.champ ?? 'da lenda'} no deck principal`)
    const misplaced = [...main, ...side].filter((r) => partOf(r.c) !== 'main').concat(runes.filter((r) => r.c.category !== 'Rune'), fields.filter((r) => r.c.category !== 'Battlefield'))
    if (misplaced.length) out.push(`Na parte errada do deck: ${names(misplaced)}`)
    if (legend) {
      const off = all.filter((r) => r.c.colors.some((x) => !legend.colors.includes(x)))
      if (off.length) out.push(`Fora dos domínios da lenda: ${names(off)}`)
      const sig = deck.filter((r) => isSignature(r.c) && !r.c.types.includes(String(legend.more?.champ)))
      if (sig.length) out.push(`Assinatura de outro campeão: ${names(sig)}`)
    }
    if (count(deck, isSignature) > SIGNATURES) out.push('Mais de 3 cartas de assinatura')
    const same = (list: Row[], c: Card) => count(list, (x) => x.same === c.same)
    const over = deck.filter((r) => !isUnique(r.c) && same(deck, r.c) > COPIES)
    if (over.length) out.push(`Mais de 3 cópias: ${names(over)}`)
    const uniq = deck.filter((r) => isUnique(r.c) && same(deck, r.c) > 1)
    if (uniq.length) out.push(`Só cabe 1 cópia: ${names(uniq)}`)
    const twice = fields.filter((r) => same(fields, r.c) > 1)
    if (twice.length) out.push(`Campo de batalha repetido: ${names(twice)}`)
    const bad = [...(legend ? [{ c: legend, n: 1 }] : []), ...all].filter((r) => cardIssue(r.c, format) === 'Banida')
    if (bad.length) out.push(`Banidas: ${names(bad)}`)
    return out
  },
  room(d, c, byId) {
    const { main, side, runes, fields } = split(d, byId)
    if (c.category === 'Token') return 0
    if (c.category === 'Legend') return d.leader ? 0 : 1
    if (c.category === 'Rune') return RUNES - count(runes, () => true)
    if (c.category === 'Battlefield') return Math.min(FIELDS - count(fields, () => true), 1 - count(fields, (x) => x.same === c.same))
    const deck = [...main, ...side]
    const left = [MAIN + SIDE - count(deck, () => true), (isUnique(c) ? 1 : COPIES) - count(deck, (x) => x.same === c.same)]
    if (isSignature(c)) left.push(SIGNATURES - count(deck, isSignature))
    return Math.min(...left)
  },
  partOf,
  canLead: (c) => c.category === 'Legend',
  group: (c) => GROUPS[isChampion(c) ? 'Champion' : c.category] ?? c.category,
  search(all, q, limit) {
    const hit = byCode(tables(all, all), q)
    const fq = fold(q)
    if (!fq) return []
    const scored: [number, number, Card][] = []
    all.forEach((c, i) => {
      if (c === hit) return
      const n = fold(c.name)
      const s = n === fq ? 4 : n.startsWith(fq) ? 3 : n.includes(fq) ? 2 : c.types.some((t) => fold(t) === fq) ? 1 : 0
      if (s) scored.push([s, i, c])
    })
    scored.sort((a, b) => b[0] - a[0] || a[1] - b[1])
    return [...(hit ? [hit] : []), ...scored.map((x) => x[2])].slice(0, limit)
  },
  parse(text, byId) {
    const t = tables(byId, byId.values())
    const parts: Record<string, Record<string, number>> = {}
    const deck: DeckList = { leader: null, cards: {}, parts }
    const unknown: string[] = []
    let where = 'main'
    for (const raw of text.split(/\r?\n|;/)) {
      const line = raw.replace(/^[\s*•-]+/, '').trim()
      if (!line || /^(\/\/|#)/.test(line)) continue
      const m = LINE.exec(line)
      if (!m) {
        const head = /:|^\D+$/.test(line) ? HEAD.find(([re]) => re.test(line)) : undefined
        const rest = head && line.includes(':') ? line.slice(line.indexOf(':') + 1).trim() : ''
        if (head) where = head[1]
        if (!rest) {
          // "Fury Rune" sem quantidade não é título de parte.
          const c = t.name.get(fold(line))
          if (c?.category === 'Legend') deck.leader ??= c.id
          else if (!head) unknown.push(line)
          continue
        }
        const c = byCode(t, rest) ?? t.name.get(fold(rest))
        if (c?.category === 'Legend') deck.leader ??= c.id
        else if (c) deck.cards[c.id] = (deck.cards[c.id] ?? 0) + 1
        else if (!/^\d+$/.test(rest)) unknown.push(rest)
        continue
      }
      const n = Number(m[1])
      const name = m[2].replace(/\s*[([]?[A-Z]{3}-[A-Za-z0-9]+(?:\/\d+)?[)\]]?\s*$/, '').replace(/\s+[-–]\s+/, ', ')
      const c = byId.get(m[2]) ?? byCode(t, m[2]) ?? t.name.get(fold(name))
      if (!c || !n) {
        unknown.push(m[2])
        continue
      }
      const p = partOf(c)
      if (p === 'lead') deck.leader ??= c.id
      else {
        const id = p === 'main' && where === 'side' ? 'side' : p
        const to = id === 'main' ? deck.cards : (parts[id] ??= {})
        to[c.id] = (to[c.id] ?? 0) + n
      }
    }
    return { deck, unknown, guessed: [] }
  },
  toText(d, byId) {
    const { legend, main, runes, fields, side } = split(d, byId)
    const part = (title: string, list: Row[]) => (list.length ? [`${title}:`, ...list.map((r) => `${r.n} ${r.c.name} (${code(r.c)})`), ''] : [])
    return [...part('Legend', legend ? [{ c: legend, n: 1 }] : []), ...part('MainDeck', main), ...part('Battlefields', fields), ...part('Runes', runes), ...part('Sideboard', side)].join('\n').trim()
  },
  importHint: '3 Fight or Flight (OGN-168)',
  stats(d, byId) {
    const { legend, main } = split(d, byId)
    const n = count(main, () => true)
    const cost = main.reduce((t, r) => t + (r.c.cost ?? 0) * r.n, 0)
    return [
      ['Unidades', `${count(main, (c) => c.category === 'Unit')}`],
      [pick('Feitiços', 'Spells'), `${count(main, (c) => c.category === 'Spell')}`],
      ['Equipamentos', `${count(main, (c) => c.category === 'Gear')}`],
      ['Campeões da lenda', `${legend ? count(main, (c) => fitsLegend(c, legend)) : 0}`],
      ['Energia média', n ? (cost / n).toFixed(1).replace('.', ',') : '0'],
    ]
  },
  hand: {
    mulligans: 0,
    firstDraws: true,
    hint: 'No Riftbound você troca até 2 cartas da mão, e o Campeão escolhido começa fora do deck: aqui ele entra na conta junto com as outras.',
  },
  tag: code,
  facts: (c) =>
    [
      ['Tipo', `${KIND_PT[c.category] ?? c.category}${isChampion(c) ? ' · Campeão' : ''}${isSignature(c) ? ' · Assinatura' : ''}`],
      ['Energia', c.cost],
      ['Poder (Power)', c.more?.power],
      ['Força (Might)', c.more?.might],
      ['Domínio', c.colors.map((x) => DOMAINS.find((e) => e[0] === x)?.[1] ?? x).join(', ')],
      ['Marcas', c.types.join(', ')],
      ['Raridade', c.rarity],
    ].flatMap(([k, v]) => (v !== null && v !== undefined && v !== '' ? [[String(k), String(v)] as [string, string]] : [])),
}
export default riftboundData
