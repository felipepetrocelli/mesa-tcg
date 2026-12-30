// Gera o catálogo de Yu-Gi-Oh! (public/yugioh/) a partir do YAML Yugi, um banco aberto de cartas TCG e OCG.
// Uso: npx tsx scripts/yugioh-catalog.ts <pasta data/cards do yaml-yugi> [artes.json] [colecoes.json]
//   Baixe https://codeload.github.com/DawnbrandBots/yaml-yugi/zip/refs/heads/master e extraia só data/cards.
//   artes.json: cardinfo.php do YGOPRODeck, para os códigos das artes alternativas. colecoes.json: cardsets.php, para o dia em que cada coleção saiu.
// O texto das cartas não entra no app, por regra da Konami (docs/yugioh.md).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RawLimits, RawYgo } from '../src/games/yugioh/data.ts'

const [dir, artsFile, setsFile] = process.argv.slice(2)
const OUT = 'public/yugioh'
const LIMITS = 'https://raw.githubusercontent.com/DawnbrandBots/yaml-yugi-limit-regulation/HEAD/data'

type Print = { set_number: string; set_name: string }
type Src = {
  konami_id: number | null
  password: number | null
  yugipedia_page_id: number
  name: Record<string, string | null>
  text: Record<string, string | null>
  card_type: 'Monster' | 'Spell' | 'Trap'
  property?: string
  monster_type_line?: string
  attribute?: string
  level?: number
  rank?: number
  link_arrows?: string[]
  atk?: number | string
  def?: number | string
  pendulum_scale?: number
  sets: Record<string, Print[]> | null
  limit_regulation: { tcg?: string | null; ocg?: string | null } | null
  is_translation_unofficial?: { name?: Record<string, boolean> }
}

const src: Src[] = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
const released = (v?: string | null) => !!v && v !== 'Not yet released'
const idOf = (c: Src) => (c.password ? String(c.password) : c.konami_id ? `k${c.konami_id}` : `y${c.yugipedia_page_id}`)
/** "LOB-EN005" e "LOB-PT005" são a mesma impressão: guarda sem o idioma ("LOB-005"). */
const print = (n: string) => n.replace(/-(EN|PT|E|P)(?=[A-Z]{0,2}\d)/, '-')

/** Código da coleção → primeiro lançamento no TCG. */
const dates: Record<string, string> = {}
if (setsFile && existsSync(setsFile))
  for (const s of JSON.parse(readFileSync(setsFile, 'utf8')) as { set_code: string; tcg_date?: string }[])
    if (/^(19|20)\d\d-\d\d-\d\d$/.test(s.tcg_date ?? '') && s.tcg_date! >= '1999' && !(dates[s.set_code] <= s.tcg_date!)) dates[s.set_code] = s.tcg_date!
const dateOf = (code: string) => dates[code.split('-')[0]] ?? ''

const cards = src
  .filter((c) => c.name.en && (released(c.limit_regulation?.tcg) || released(c.limit_regulation?.ocg)))
  .sort((a, b) => (a.name.en! < b.name.en! ? -1 : a.name.en! > b.name.en! ? 1 : (b.sets?.en?.length ?? 0) - (a.sets?.en?.length ?? 0)))
const byName = new Map(cards.map((c) => [c.name.en!, idOf(c)]))

const rows = cards.map((c): RawYgo['cards'][number] => {
  const same = c.text.en?.match(/card's name is always treated as "([^"]+)"/)?.[1]
  const codes = [...new Set([...(c.sets?.en ?? []), ...(c.sets?.pt ?? [])].map((p) => print(p.set_number)).filter(Boolean))]
    // A primeira é a coleção em que a carta saiu; sem data conhecida, vai para o fim.
    .sort((a, b) => (dateOf(a) || '9').localeCompare(dateOf(b) || '9'))
  return [
    idOf(c),
    c.konami_id ?? 0,
    c.name.en!,
    c.name.pt && !c.is_translation_unofficial?.name?.pt ? c.name.pt : 0,
    c.card_type[0] as 'M' | 'S' | 'T',
    ((c.card_type === 'Monster' ? c.monster_type_line : c.property) ?? '').split('/').map((x) => x.trim()).join('/'),
    c.attribute ?? 0,
    c.level ?? c.rank ?? c.link_arrows?.length ?? 0,
    // "?" vira -1.
    Number.isFinite(Number(c.atk)) ? Number(c.atk) : -1,
    Number.isFinite(Number(c.def)) ? Number(c.def) : -1,
    c.pendulum_scale ?? -1,
    (released(c.limit_regulation?.tcg) ? 1 : 0) + (released(c.limit_regulation?.ocg) ? 2 : 0),
    // Conta como outra carta no limite de cópias ("Harpie Lady 1" é "Harpie Lady").
    (same && same !== c.name.en && byName.get(same)) || 0,
    codes.join(' '),
  ]
})

/** Código de arte alternativa → carta. As listas .ydk usam qualquer um deles. */
const alts: Record<string, string> = {}
if (artsFile && existsSync(artsFile)) {
  const info = JSON.parse(readFileSync(artsFile, 'utf8')) as { data: { id: number; name: string; card_images: { id: number }[] }[] }
  const have = new Set(rows.map((r) => r[0]))
  for (const c of info.data) {
    const id = have.has(String(c.id)) ? String(c.id) : byName.get(c.name)
    if (!id) continue
    for (const i of [c.id, ...c.card_images.map((x) => x.id)]) if (!have.has(String(i))) alts[i] = id
  }
}

const setNames: RawYgo['sets'] = {}
for (const c of cards) for (const p of c.sets?.en ?? []) if (p.set_number) setNames[p.set_number.split('-')[0]] ??= [p.set_name, dateOf(p.set_number)]

const limits: RawLimits[] = []
for (const f of ['tcg', 'ocg', 'genesys']) {
  const get = async (n: string) => {
    const r = await fetch(`${LIMITS}/${f}/${n}`)
    if (!r.ok) throw new Error(`${f}/${n}: HTTP ${r.status}`)
    return r.text()
  }
  // "current.vector.json" é um atalho do git: o conteúdo é o nome do arquivo que vale.
  limits.push({ format: f as RawLimits['format'], ...JSON.parse(await get((await get('current.vector.json')).trim())) })
}

writeFileSync(join(OUT, 'cards.json'), JSON.stringify({ cards: rows, alts, sets: setNames } satisfies RawYgo))
writeFileSync(join(OUT, 'limits.json'), JSON.stringify(limits))
console.log('cartas', rows.length, 'artes', Object.keys(alts).length, 'coleções', Object.keys(setNames).length, limits.map((l) => `${l.format} ${l.date}`).join(', '))
