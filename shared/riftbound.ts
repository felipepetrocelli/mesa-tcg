/**
 * Cartas de Riftbound: do formato da API oficial da Riot (riftbound-content-v1) para o nosso.
 * A regra da Riot só aceita cartas e fotos vindas da API dela, com o app aprovado (docs/riftbound.md).
 */
export type RiftCard = {
  /** "rift:ogn-007a-298" */
  id: string
  /** Nome completo em inglês, como aparece nas listas: "Ekko, Recurrent". */
  name: string
  /** Unit, Spell, Gear, Legend, Battlefield, Rune ou Token. */
  kind: string
  domains: string[]
  tags: string[]
  energy: number | null
  power: number | null
  might: number | null
  rarity: string
  set: string
  /** Número impresso: "007a". */
  num: string
  text: string
  champion?: true
  signature?: true
}
export type RiftCatalog = { sets: { id: string; name: string }[]; cards: RiftCard[] }

const KINDS = ['Legend', 'Battlefield', 'Rune', 'Gear', 'Spell', 'Unit']
const DOMAINS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order']

type RawCard = {
  id?: unknown; name?: unknown; description?: unknown; type?: unknown; rarity?: unknown; faction?: unknown; set?: unknown; collectorNumber?: unknown
  stats?: { energy?: unknown; power?: unknown; might?: unknown }
  tags?: unknown; keywords?: unknown
  art?: { fullURL?: unknown; thumbnailURL?: unknown }
  media?: { type?: unknown; url?: unknown }[]
}
export type RiotContent = { sets?: { id?: unknown; name?: unknown; cards?: RawCard[] }[] }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const list = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : str(v).split(/[,;/|]/).map((s) => s.trim()).filter(Boolean))
const numOf = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
/** ":rb_energy_2:" → "[2]", ":rb_might:" → "[Might]"; tira as marcas de HTML. */
const plain = (s: string) =>
  s
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/:rb_(?:energy_|rune_)?([a-z0-9]+):/gi, (_, x: string) => `[${x[0].toUpperCase()}${x.slice(1)}]`)
    .trim()

/**
 * Lê a resposta da API. As cartas saem com o endereço da foto à parte: ele fica no servidor.
 * O formato veio da documentação e de quem já usa a API (a foto aparece em `art` ou em `media`); confira com a chave na mão.
 */
export function readRiot(d: RiotContent): { catalog: RiftCatalog; photos: Record<string, string> } {
  const photos: Record<string, string> = {}
  const catalog: RiftCatalog = { sets: [], cards: [] }
  for (const s of Array.isArray(d.sets) ? d.sets : []) {
    const set = str(s.id).toUpperCase()
    if (!set || !Array.isArray(s.cards)) continue
    catalog.sets.push({ id: set, name: str(s.name) || set })
    for (const c of s.cards) {
      const code = (str(c.id) || `${set}-${str(c.collectorNumber).padStart(3, '0')}`).toLowerCase().replace(/[^a-z0-9.-]+/g, '-').slice(0, 32)
      const type = `${str(c.type)} ${list(c.keywords).join(' ')}`
      const id = `rift:${code}`
      const name = str(c.name).replace(/\s+[-–—]\s+/, ', ')
      if (!code || !name) continue
      const url = str(c.art?.fullURL) || str(c.art?.thumbnailURL) || str((Array.isArray(c.media) ? c.media : []).find((m) => /^https:/.test(str(m?.url)))?.url)
      if (url) photos[id] = url
      const factions = list(c.faction).map((f) => f.toLowerCase())
      catalog.cards.push({
        id,
        name,
        kind: /\btoken\b/i.test(type) ? 'Token' : (KINDS.find((k) => new RegExp(`\\b${k}\\b`, 'i').test(str(c.type))) ?? 'Unit'),
        domains: DOMAINS.filter((x) => factions.includes(x.toLowerCase())),
        tags: list(c.tags),
        energy: numOf(c.stats?.energy),
        power: numOf(c.stats?.power),
        might: numOf(c.stats?.might),
        rarity: str(c.rarity),
        set,
        num: /-(\d+[a-z]?)(?:-|$)/.exec(code)?.[1] ?? str(c.collectorNumber).padStart(3, '0'),
        text: plain(str(c.description)),
        ...(/\bchampion\b/i.test(type) && { champion: true as const }),
        ...(/\bsignature\b/i.test(type) && { signature: true as const }),
      })
    }
  }
  return { catalog, photos }
}
