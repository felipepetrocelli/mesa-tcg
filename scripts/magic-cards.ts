// Gera o catálogo de Magic (public/magic/cards.json e public/magic/text/*.json) e a lista de fotos do reconhecimento (public/magic não a recebe).
// Fonte: Scryfall, arquivos diários "default_cards" (impressões) e "all_cards" (nome e texto em português).
// Regras deles: baixar no máximo uma vez por dia e se identificar no User-Agent. https://scryfall.com/docs/api
// Uso: npx tsx scripts/magic-cards.ts [pasta de trabalho, padrão .cache/magic]
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createGunzip } from 'node:zlib'
import { LEGAL_ORDER } from '../src/games/magic/types.ts'
import type { Raw, RawCard, RawPrint } from '../src/games/magic/data.ts'

const HEAD = { 'User-Agent': 'PlaymatLive/1.0', Accept: 'application/json;q=0.9,*/*;q=0.8' }
const work = process.argv[2] ?? '.cache/magic'
mkdirSync(work, { recursive: true })

type Face = { name: string; oracle_text?: string; type_line?: string; mana_cost?: string; colors?: string[]; power?: string; toughness?: string; loyalty?: string; image_uris?: object; printed_name?: string; printed_text?: string; oracle_id?: string; illustration_id?: string }
type Sc = Face & {
  id: string; lang: string; layout: string; set: string; set_name: string; set_type: string; released_at: string; collector_number: string; rarity: string
  digital: boolean; oversized: boolean; games: string[]; cmc?: number; color_identity: string[]; legalities: Record<string, string>; card_faces?: Face[]; image_status: string; promo: boolean; promo_types?: string[]; border_color: string; frame_effects?: string[]; full_art: boolean; textless: boolean
}

async function download(type: string): Promise<string> {
  const file = join(work, `${type}.jsonl.gz`)
  if (existsSync(file)) return file
  const list = (await (await fetch('https://api.scryfall.com/bulk-data', { headers: HEAD })).json()) as { data: { type: string; jsonl_download_uri: string }[] }
  const uri = list.data.find((x) => x.type === type)!.jsonl_download_uri
  console.log('baixando', uri)
  const r = await fetch(uri, { headers: HEAD })
  if (!r.ok || !r.body) throw new Error(`${uri}: HTTP ${r.status}`)
  await pipeline(Readable.fromWeb(r.body as never), createWriteStream(`${file}.part`))
  renameSync(`${file}.part`, file)
  return file
}

/** Uma carta por linha, sem carregar o arquivo inteiro na memória. */
async function* bulk(type: string): AsyncGenerator<Sc> {
  const file = await download(type)
  for await (const line of createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity })) {
    const s = line.trim().replace(/,$/, '')
    if (s.startsWith('{')) yield JSON.parse(s) as Sc
  }
}

const NOT_CARDS = new Set(['token', 'double_faced_token', 'emblem', 'art_series', 'planar', 'scheme', 'vanguard'])
const isCard = (c: Sc) => !NOT_CARDS.has(c.layout) && !c.digital && !c.oversized && c.games.includes('paper') && c.set_type !== 'memorabilia' && c.set_type !== 'token' && c.set_type !== 'minigame'
/** Arte especial, promoção ou outra língua: não é a impressão que o app mostra quando a pessoa só escreve o nome. */
const PLAIN = new Set(['core', 'expansion', 'masters', 'draft_innovation', 'commander', 'starter', 'duel_deck', 'planechase', 'archenemy', 'funny'])
const isAlt = (c: Sc) =>
  !PLAIN.has(c.set_type) || c.promo || c.textless || c.lang !== 'en' || c.border_color === 'borderless' || (c.promo_types ?? []).some((x) => x !== 'universesbeyond') ||
  (c.full_art && !/^Basic/.test(c.type_line ?? '')) || (c.frame_effects ?? []).some((x) => /inverted|extendedart|showcase|etched/.test(x)) || !/^\d+$/.test(c.collector_number.replace(/^[A-Z0-9]+-/, ''))
const hex = (s: string) => s.replaceAll('-', '')
const oracleOf = (c: Sc) => hex(c.oracle_id ?? c.card_faces?.[0].oracle_id ?? '')
const join2 = (c: Sc, f: (x: Face) => string | undefined, sep: string) => (c.card_faces && c.layout !== 'reversible_card' ? c.card_faces.map((x) => f(x) ?? '').filter(Boolean).join(sep) : f(c.card_faces?.[0] ?? c)) ?? ''
const textOf = (c: Sc) => join2(c, (x) => x.oracle_text, '\n//\n')
const WUBRG = 'WUBRG'
const order = (l: string[]) => [...WUBRG].filter((x) => l.includes(x)).join('')

const NUM: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
function maxOf(text: string) {
  if (/A deck can have any number of cards named/i.test(text)) return -1
  const m = /A deck can have up to (\w+) cards named/i.exec(text)
  return m ? (NUM[m[1].toLowerCase()] ?? 0) : 0
}
/** Comandante: criatura lendária, veículo ou espaçonave lendários com poder e resistência, ou o que a própria carta diz. */
function commanderOf(c: Sc, type: string, text: string): 0 | 1 {
  const f = type.split('//')[0]
  const face = c.card_faces?.[0] ?? c
  return /can be your commander/i.test(text) || (/Legendary/.test(f) && (/Creature/.test(f) || (/Vehicle|Spacecraft/.test(f) && (face.power ?? c.power) !== undefined))) ? 1 : 0
}
function pairOf(type: string, text: string): string {
  const out: string[] = []
  for (const line of text.split('\n')) {
    const w = /^Partner with ([^(]+?)\s*(?:\(|$)/.exec(line)
    const group = /^Partner\s*[—–-]\s*([^(]+?)\s*(?:\(|$)/.exec(line)
    if (w) out.push(`partner with ${w[1]}`)
    else if (group) out.push(`partner—${group[1].toLowerCase()}`)
    else if (/^Partner\s*(\(|$)/.test(line)) out.push('partner')
    if (/^Friends forever/i.test(line)) out.push('friends forever')
    if (/^Choose a Background/i.test(line)) out.push('background')
    if (/^Doctor[’']s companion/i.test(line)) out.push('companion-doctor')
  }
  if (/\bBackground\b/.test(type)) out.push('is-background')
  // Só os Time Lord Doctor sem outro tipo de criatura.
  if (/Legendary Creature — Time Lord Doctor$/.test(type.split('//')[0].trim())) out.push('doctor')
  return out.join('|')
}

type Build = { row: Omit<RawCard, never>; date: string; text: string; prints: { p: RawPrint; date: string }[] }
const sets = new Map<string, [string, string, string]>()
const rarities: string[] = []
const types: string[] = []
const at = (list: string[], v: string) => (list.includes(v) ? list.indexOf(v) : list.push(v) - 1)
const typeAt = new Map<string, number>()
const byOracle = new Map<string, Build>()
/** Fotos do reconhecimento: uma por ilustração e face, da impressão mais nova. */
const art = new Map<string, { id: string; face: 'front' | 'back'; card: string; date: string }>()

await Promise.all(['default_cards', 'all_cards'].map(download))
for await (const c of bulk('default_cards')) {
  if (!isCard(c)) continue
  const oracle = oracleOf(c)
  if (!oracle) continue
  const back = !!c.card_faces?.[1]?.image_uris && c.layout !== 'reversible_card'
  const s = sets.get(c.set)
  if (!s || c.released_at < s[2]) sets.set(c.set, [c.set, c.set_name, c.released_at])
  let b = byOracle.get(oracle)
  // Nome, texto e situação vêm da impressão mais nova.
  if (!b || c.released_at >= b.date) {
    const type = join2(c, (x) => x.type_line, ' // ')
    const text = textOf(c)
    const f = c.card_faces?.[0] ?? c
    if (!typeAt.has(type)) typeAt.set(type, types.push(type) - 1)
    const row: RawCard = [
      c.layout === 'reversible_card' ? f.name : c.name,
      f.mana_cost || c.mana_cost?.split(' // ')[0] || '',
      c.cmc ?? 0,
      typeAt.get(type)!,
      order([...(c.colors ?? []), ...(c.colors ? [] : (c.card_faces?.[0].colors ?? []))]),
      order(c.color_identity),
      LEGAL_ORDER.map((x) => ({ legal: 'l', banned: 'b', restricted: 'r' })[c.legalities[x]] ?? 'n').join(''),
      f.power !== undefined ? `${f.power}/${f.toughness}` : (f.loyalty ?? (c.power !== undefined ? `${c.power}/${c.toughness}` : '')),
      oracle.slice(0, 12),
      0,
      maxOf(text),
      commanderOf(c, type, text),
      pairOf(type, text),
      [],
    ]
    b = { row, date: c.released_at, text, prints: b?.prints ?? [] }
    byOracle.set(oracle, b)
  }
  b.prints.push({ p: [hex(c.id), c.set as never, c.collector_number, at(rarities, c.rarity), +back + 2 * +isAlt(c)], date: c.released_at })
  if (c.image_status !== 'missing' && c.image_status !== 'placeholder')
    for (const face of back ? (['front', 'back'] as const) : (['front'] as const)) {
      const ill = (face === 'back' ? c.card_faces?.[1].illustration_id : (c.illustration_id ?? c.card_faces?.[0].illustration_id)) ?? c.id
      const k = `${oracle}:${face}:${ill}`
      const x = art.get(k)
      if (!x || c.released_at > x.date) art.set(k, { id: `mtg:${hex(c.id)}`, face, card: oracle, date: c.released_at })
    }
}
console.log(byOracle.size, 'cartas,', [...byOracle.values()].reduce((t, b) => t + b.prints.length, 0), 'impressões,', art.size, 'ilustrações')

const pt = new Map<string, { name: string; text: string; date: string }>()
for await (const c of bulk('all_cards')) {
  if (c.lang !== 'pt') continue
  const oracle = oracleOf(c)
  const old = pt.get(oracle)
  const name = join2(c, (x) => x.printed_name, ' // ')
  if (!name || (old && old.date > c.released_at)) continue
  pt.set(oracle, { name, text: join2(c, (x) => x.printed_text, '\n//\n') || (old?.text ?? ''), date: c.released_at })
}
console.log(pt.size, 'cartas com nome em português')

const setList = [...sets.values()].sort((a, b) => a[2].localeCompare(b[2]) || a[0].localeCompare(b[0]))
const setAt = new Map(setList.map((s, i) => [s[0], i]))
const texts = new Map<string, Record<string, [string, string?]>>()
const cards: RawCard[] = []
for (const [oracle, b] of byOracle) {
  const local = pt.get(oracle)
  b.row[9] = local && local.name !== b.row[0] ? local.name : 0
  b.row[13] = b.prints.sort((x, y) => x.date.localeCompare(y.date) || (x.p[0] < y.p[0] ? -1 : 1)).map(({ p }) => [p[0], setAt.get(p[1] as never)!, p[2], p[3], ...(p[4] ? [p[4]] : [])] as RawPrint)
  cards.push(b.row)
  if (b.text) {
    const file = oracle.slice(0, 2)
    if (!texts.has(file)) texts.set(file, {})
    texts.get(file)![oracle.slice(0, 12)] = local?.text ? [b.text, local.text] : [b.text]
  }
}
cards.sort((a, b) => (a[0] < b[0] ? -1 : 1))
rmSync('public/magic/text', { recursive: true, force: true })
mkdirSync('public/magic/text', { recursive: true })
writeFileSync('public/magic/cards.json', JSON.stringify({ sets: setList, rarities, types, cards } satisfies Raw))
for (const [f, t] of texts) writeFileSync(`public/magic/text/${f}.json`, JSON.stringify(t))
writeFileSync(join(work, 'art.json'), JSON.stringify([...art.values()].map(({ id, face, card }) => ({ id, face, card }))))
console.log('ok')
