import { commanderProblem, front, plainName } from './deckRules.ts'
import type { MagicCard, MagicDeck } from './types.ts'

/** Lista de deck em texto: Magic Arena, MTGO, Moxfield, Archidekt ou digitada à mão. */

type Zone = 'main' | 'side' | 'commander' | 'companion' | 'skip'
type Entry = { card?: MagicCard; n: number; zone: Zone; part: number }

const HEADERS: Record<string, Zone | 'about'> = { about: 'about' }
const header = (zone: Zone, words: string) => words.split(',').forEach((w) => { HEADERS[w] = zone })
header('main', 'deck,main,mainboard,main deck,maindeck,principal,creature,creatures,land,lands,instant,instants,sorcery,sorceries,artifact,artifacts,enchantment,enchantments,planeswalker,planeswalkers,battle,battles,spells,other,criaturas,terrenos,magicas instantaneas,feiticos,artefatos,encantamentos')
header('side', 'sideboard,side,reserva')
header('commander', 'commander,commanders,comandante,comandantes')
header('companion', 'companion')
header('skip', 'maybeboard,maybe,considering,tokens,token')

/** "Sideboard (15):", "// Commander" e "DECK" são cabeçalhos; linha que começa com número é carta. */
const headerOf = (line: string) => (/^\d/.test(line) ? undefined : HEADERS[plainName(line.replace(/[\s:([]*\d+[\s)\]:]*$/, ''))])

function nameIndex(cards: MagicCard[]) {
  const full = new Map<string, MagicCard>(), faces = new Map<string, MagicCard>(), local = new Map<string, MagicCard>()
  const add = (map: Map<string, MagicCard>, name: string, card: MagicCard) => {
    const key = plainName(name)
    if (key && !map.has(key)) map.set(key, card)
  }
  for (const card of cards) {
    add(full, card.name, card)
    if (card.name.includes('//')) add(faces, front(card.name), card)
    if (card.local) {
      add(local, card.local, card)
      add(local, front(card.local), card)
    }
  }
  return (name: string) => {
    const key = plainName(name)
    return full.get(key) ?? faces.get(key) ?? local.get(key)
  }
}

/** Tira o que vem junto do nome: *F*, ^tag^, [categoria], <arte>, #tag, |coleção. */
const dropTags = (s: string) => s.replace(/\*[^*]*\*|\^[^^]*\^|\[[^\]]*\]|<[^>]*>|\s#.*$|\|.*$/g, ' ').replace(/\s+/g, ' ').trim()
/** Tira a coleção e o número do fim: "(LEA) 161". */
const dropSet = (s: string) => s.replace(/\s+\([A-Za-z0-9_]{1,6}\)(\s+\S+)?$/, '')

/** Zona escrita na própria linha: categoria do Archidekt ("[Commander{top}]") ou marca do Deckstats ("#!Commander"). */
function zoneOfTags(s: string): Zone | undefined {
  if (/#\s*!commander/i.test(s)) return 'commander'
  const category = s.match(/\[([^\]]*)\]/)?.[1].split(',')[0]
  if (category === undefined) return undefined
  const zone = HEADERS[plainName(category.replace(/\{[^}]*\}/g, ''))]
  if (zone && zone !== 'main' && zone !== 'about') return zone
  return /\{noDeck\}/i.test(category) ? 'skip' : undefined
}

const size = (list: Entry[]) => list.reduce((s, e) => s + e.n, 0)
/** Uma ou duas cartas que valem como zona de comando. */
const canCommand = (list: Entry[]) => size(list) <= 2 && list.every((e) => e.card && e.n === 1) && !commanderProblem(list.map((e) => e.card!))

/** Lê a lista. `unknown`: nomes que não estão em `cards`, como foram escritos. `prints`: impressão pedida na lista ("(LEA) 161"), por carta. */
export function parseMagicList(text: string, cards: MagicCard[]): { deck: MagicDeck; unknown: string[]; prints: Map<string, { set: string; num: string }> } {
  const find = nameIndex(cards)
  const list: Entry[] = []
  const unknown = new Set<string>()
  const prints = new Map<string, { set: string; num: string }>()
  let zone: Zone = 'main', about = false, headers = false, part = 0

  for (const raw of text.split(/\r\n|\r|\n/)) {
    let line = raw.replace(/[\u200b\ufeff]/g, '').trim()
    if (!line) {
      about = false
      if (list.length) part = list[list.length - 1].part + 1
      // "Commander", a carta e uma linha em branco: o resto é o deck, mesmo sem o cabeçalho "Deck"
      if (zone === 'commander' || zone === 'companion') { if (list.some((e) => e.zone === zone)) zone = 'main' }
      continue
    }
    const head = headerOf(line)
    if (head) {
      about = head === 'about'
      zone = head === 'about' ? 'main' : head
      headers ||= !about
      continue
    }
    if (/^(\/\/|#)/.test(line) || (about && !/^\d/.test(line))) continue
    let here = zone
    if (/^sb:/i.test(line)) { here = 'side'; headers = true; line = line.slice(3).trim() }

    // o nome inteiro vem primeiro: há cartas que começam com número
    const whole = find(line)
    const [, qty, rest] = (!whole && line.match(/^(\d{1,3})\s*[xX]?\s+(.+)$/)) || [null, '1', line]
    const n = Number(qty)
    if (!n) continue
    const tagged = zoneOfTags(rest)
    if (tagged) { here = tagged; headers = true }
    if (here === 'skip') continue
    const name = dropTags(rest), short = dropSet(name)
    // "A-" na frente é a versão rebalanceada do Arena
    const card = whole ?? find(name) ?? find(short) ?? find(short.replace(/^A-/, ''))
    if (!card) unknown.add(short || rest)
    const print = /\(([A-Za-z0-9]{2,6})\)\s+(\S+)$/.exec(name)
    if (card && !whole && print && !prints.has(card.id)) prints.set(card.id, { set: print[1].toLowerCase(), num: print[2].toLowerCase() })
    list.push({ card, n, zone: here, part })
  }

  const inZone = (z: Zone) => list.filter((e) => e.zone === z)
  const move = (es: Entry[], z: Zone) => es.forEach((e) => { e.zone = z })
  if (!headers && new Set(list.map((e) => e.part)).size === 2) {
    const first = list.filter((e) => e.part === list[0].part), second = list.filter((e) => e.part !== list[0].part)
    if (size(list) === 100 && canCommand(first)) move(first, 'commander')
    else if (size(second) <= 15) move(second, 'side')
  }
  // lista no formato do MTGO: o comandante vem no lugar da reserva
  if (!inZone('commander').length && size(inZone('main')) + size(inZone('side')) === 100 && canCommand(inZone('side'))) move(inZone('side'), 'commander')

  const deck: MagicDeck = { format: 'casual', commanders: [], main: {}, side: {} }
  for (const { card, n, zone: z } of list) {
    if (!card) continue
    if (z === 'main') deck.main[card.id] = (deck.main[card.id] ?? 0) + n
    else if (z === 'side') deck.side[card.id] = (deck.side[card.id] ?? 0) + n
    else if (z === 'commander' && !deck.commanders.includes(card.id)) deck.commanders.push(card.id)
  }
  // o Arena repete o companion na reserva: só entra se ainda não estiver lá
  for (const { card } of inZone('companion')) if (card) deck.side[card.id] ??= 1
  if (inZone('commander').length || size(inZone('main')) === 100) deck.format = 'commander'
  return { deck, unknown: [...unknown], prints }
}

/** O Arena só aceita o nome completo em carta dividida ("Fire // Ice") e sala; nas outras, o nome da frente. */
function listName(card: MagicCard): string {
  const split = !card.prints.some((p) => p.back) && /\b(Instant|Sorcery|Room)\b/.test(front(card.type))
  return split ? card.name : front(card.name)
}

/** Texto para colar no Arena, Moxfield e afins. Carta que o app não conhece fica de fora. */
export function magicListText(deck: MagicDeck, byId: Map<string, MagicCard>): string {
  const block = (title: string, items: [string, number][]) => {
    const lines = items.flatMap(([id, n]) => {
      const card = byId.get(id)
      return card && n > 0 ? [`${n} ${listName(card)}`] : []
    })
    return lines.length ? [[title, ...lines].join('\n')] : []
  }
  return [
    ...block('Commander', deck.commanders.map((id) => [id, 1])),
    ...block('Deck', Object.entries(deck.main)),
    ...block('Sideboard', Object.entries(deck.side)),
  ].join('\n\n')
}
