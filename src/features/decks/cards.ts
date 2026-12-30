/**
 * Catálogo de cartas de One Piece Card Game.
 * Fonte: punk-records (dados do site oficial, gerados pelo vegapull), servido pelo
 * raw.githubusercontent.com, que libera CORS e funciona até com o app aberto como arquivo.
 */
const BASE = 'https://raw.githubusercontent.com/buhbbl/punk-records/HEAD/english'

export type Card = {
  id: string // ex.: OP01-001 ou OP01-001_p1 (arte alternativa)
  baseId: string // ex.: OP01-001
  name: string
  category: string
  colors: string[]
  cost: number | null
  power: number | null
  counter: number | null
  rarity: string
  types: string[]
  /** Atributos (<Slash>, <Wisdom>…). */
  attributes?: string[]
  /** Palavras-chave do texto ([Blocker], [Rush], [Trigger], [Counter]…). */
  keywords?: string[]
  packId: string
  img: string
  /** Texto do efeito e do [Trigger], preenchidos quando a carta entra numa partida (loadDetail). */
  effect?: string | null
  trigger?: string | null
  /** Outros jogos: a mesma carta em outra impressão tem o mesmo `same` (limite de cópias, coleção). */
  same?: string
  /** Outros jogos: nome em inglês, quando `name` está em português. */
  enName?: string
  /** Outros jogos: o que só faz sentido lá (HP, evolui de…), para os filtros e a janela da carta. */
  more?: Record<string, string | number | undefined>
}

export type CardDetail = Card & { effect: string | null; trigger: string | null }

type RawCard = {
  card_id: string
  name: string
  category: string
  colors?: string[]
  cost?: number | null
  power?: number | null
  counter?: number | null
  rarity?: string
  types?: string[]
  attributes?: string[]
  keywords?: string[]
  pack_id: string
  img_url: string
}

let catalog: Promise<Card[]> | null = null

export function loadCatalog(): Promise<Card[]> {
  if (!catalog) {
    catalog = fetch(`${BASE}/index/cards_by_id.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<Record<string, RawCard>>
      })
      .then((data) =>
        Object.values(data).map((c) => ({
          id: c.card_id,
          baseId: c.card_id.split('_')[0],
          name: c.name,
          category: c.category,
          colors: c.colors ?? [],
          cost: c.cost ?? null,
          power: c.power ?? null,
          counter: c.counter ?? null,
          rarity: c.rarity ?? '',
          types: c.types ?? [],
          attributes: c.attributes ?? [],
          keywords: c.keywords ?? [],
          packId: c.pack_id,
          img: c.img_url,
        })),
      )
      .catch((e) => {
        catalog = null
        throw e
      })
  }
  return catalog
}

const details = new Map<string, Promise<CardDetail>>()

export function loadDetail(card: Card): Promise<CardDetail> {
  let p = details.get(card.id)
  if (!p) {
    p = fetch(`${BASE}/cards/${card.packId}/${card.id}.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { effect?: string | null; trigger?: string | null }) => ({
        ...card,
        effect: d.effect ?? null,
        trigger: d.trigger ?? null,
      }))
      .then((d) => {
        // O catálogo também guarda o texto: filtros como "no base effect" e "with a [Trigger]" precisam dele.
        card.effect = d.effect
        card.trigger = d.trigger
        return d
      })
      .catch(() => ({ ...card, effect: null, trigger: null }))
    details.set(card.id, p)
  }
  return p
}

type RawText = { id: string; effect?: string | null; trigger?: string | null }
const packs = new Map<string, Promise<Map<string, RawText>>>()

/** Texto de uma coleção inteira num pedido só (loadDetail baixa carta por carta). */
export async function loadPackTexts(packId: string, cards: Card[]): Promise<void> {
  let p = packs.get(packId)
  if (!p) {
    p = fetch(`${BASE}/data/${packId}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<RawText[] | Record<string, RawText>>
      })
      .then((d) => new Map(Object.values(d).map((c) => [c.id, c])))
    p.catch(() => packs.delete(packId))
    packs.set(packId, p)
  }
  const texts = await p
  const rest: Card[] = []
  for (const c of cards) {
    const t = texts.get(c.id)
    if (!t) rest.push(c)
    else {
      c.effect = t.effect ?? null
      c.trigger = t.trigger ?? null
    }
  }
  await Promise.all(rest.map(loadDetail))
}

let packNames: Promise<Record<string, string>> | null = null
/** Nome de cada coleção pelo `packId` ("THE DOMINANCE OF GOD"). Sem rede, vem vazio. */
export function loadPackNames(): Promise<Record<string, string>> {
  packNames ??= fetch(`${BASE}/packs.json`)
    .then((r) => (r.ok ? r.json() : {}) as Promise<Record<string, { title_parts?: { title?: string } }>>)
    .then((d) => Object.fromEntries(Object.entries(d).map(([id, x]) => [id, x.title_parts?.title ?? ''])))
    .catch(() => {
      packNames = null
      return {}
    })
  return packNames
}

/** Imagem em inglês principal (dotgg libera CORS, então também serve para o reconhecimento). */
export function englishImg(id: string): string {
  const tpl = (import.meta.env.VITE_IMG_TEMPLATE as string | undefined) ?? 'https://static.dotgg.gg/onepiece/card/{id}.webp'
  return tpl.replace('{id}', id).replace('{set}', id.split('-')[0])
}

/** Imagens em inglês, em ordem de preferência. */
export function fallbackImgs(id: string): string[] {
  const set = id.split('-')[0]
  const [base, alt] = id.split('_')
  return [
    englishImg(id),
    `https://optcgapi.com/media/static/Card_Images/${id}.jpg`,
    `https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/${set}/${base}${alt ? '_' + alt.toUpperCase() : ''}_EN.webp`,
  ]
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/** "op01001", "OP01 001", "op1-1" → "OP01-001" quando der para entender como código. */
export function normalizeId(q: string): string | null {
  const m = q.trim().toUpperCase().match(/^([A-Z]{2,3})[\s-]?(\d{1,2})[\s-]?(\d{1,3})$/)
  if (!m) return null
  return `${m[1]}${m[2].padStart(2, '0')}-${m[3].padStart(3, '0')}`
}

export function searchCards(all: Card[], query: string, limit = 40): Card[] {
  const q = query.trim()
  if (!q) return []
  const asId = normalizeId(q)
  const fq = fold(q)
  const scored: [number, Card][] = []
  for (const c of all) {
    let s = -1
    const fid = fold(c.id)
    if (asId && c.baseId === asId) s = 100
    else if (fid.startsWith(fq)) s = 80
    else {
      const fn = fold(c.name)
      if (fn === fq) s = 70
      else if (fn.startsWith(fq)) s = 60
      else if (fn.includes(fq)) s = 40
      else if (c.types.some((t) => fold(t).includes(fq))) s = 10
    }
    if (s >= 0) {
      if (c.id !== c.baseId) s -= 1 // arte normal antes da alternativa
      scored.push([s, c])
    }
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].id.localeCompare(b[1].id))
  return scored.slice(0, limit).map(([, c]) => c)
}
