import type { Card } from './cards'
import { decodeDeckCode, encodeDeckCode } from './deckCode'
import { BASE } from '../account/account'
import type { GameId } from '../../../shared/games'
import type { Version } from './versions'

export type Deck = { name: string; /** Jogo do deck; sem isto = One Piece. */ game?: GameId; /** Partes além da principal (reserva, deck extra, runas): GameDef.parts. */ parts?: Record<string, Record<string, number>>; leader: string | null; cards: Record<string, number>; updated: number; preset?: boolean; /** Deck do modo selado: 40 cartas, qualquer cor, sem limite de cópias. Fica fora de "Meus decks". */ sealed?: true; /** Amigos podem ver e copiar. */ public?: boolean; /** Aparece na página pública do jogador (/j/nome), para qualquer pessoa. */ page?: boolean; /** Listas que o deck já teve, com o placar de cada uma (`versions.ts`). */ versions?: Version[] }

/** Montado e guardado pelo jogador (não é deck pronto nem selado). */
export const isMine = (d: Deck) => !d.preset && !d.sealed

const KEY = 'mesa.decks.v1'

export function loadDecks(): Deck[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]')
  } catch {
    return []
  }
}

export function saveDecks(decks: Deck[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(decks))
  } catch {
    // Navegador cheio: o deck vale mais que as versões antigas dele.
    localStorage.setItem(KEY, JSON.stringify(decks.map((d) => ({ ...d, versions: undefined }))))
  }
}

const ID_RE = '((?:OP|ST|EB|PRB|P)\\d{0,2}-\\d{3}(?:_[A-Za-z0-9]+)?)'
/** Ordem para escolher a versão pelo nome: coleções principais primeiro, mais recentes primeiro. */
const rank = (id: string) => {
  const m = id.match(/^([A-Z]+)(\d*)-(\d+)/)
  const fam = { OP: 0, EB: 0, ST: 1, PRB: 2, P: 3 }[m?.[1] ?? ''] ?? 4
  return fam * 1000 - Number(m?.[2] || 0)
}
const normId = (id: string) => id.toUpperCase().replace(/_([A-Z0-9]+)$/, (_, s: string) => '_' + s.toLowerCase())
const normName = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')

/**
 * Transforma o que veio de outros sites em linhas "N ID" ou "N Nome":
 * - JSON do Tabletop Simulator / OPTCGSim (lista de códigos repetidos);
 * - link do Egman (deck=1nOP01-001a4nOP01-016…);
 * - várias cartas na mesma linha separadas por vírgula ou ponto e vírgula.
 */
function normalizeInput(text: string): string[] {
  const t = text.trim()
  // JSON: ["OP01-001","OP01-016",…] ou {"cards":[…]}
  if (/^[[{]/.test(t)) {
    try {
      const ids: string[] = []
      const walk = (v: unknown) => {
        if (typeof v === 'string') {
          const m = v.match(new RegExp('^' + ID_RE + '$', 'i'))
          if (m) ids.push(m[1])
        } else if (Array.isArray(v)) v.forEach(walk)
        else if (v && typeof v === 'object') Object.values(v).forEach(walk)
      }
      walk(JSON.parse(t))
      if (ids.length) {
        const count = new Map<string, number>()
        for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1)
        return [...count].map(([id, n]) => `${n}x${id}`)
      }
    } catch {
      /* não é JSON */
    }
  }
  // Link ou texto no formato do Egman: 1nOP01-001a4nOP01-016
  const eg = [...t.matchAll(new RegExp('(\\d+)n' + ID_RE + '(?=a|&|$|\\s)', 'gi'))]
  if (eg.length >= 2) return eg.map((m) => `${m[1]}x${m[2]}`)
  let s = t
  try {
    s = decodeURIComponent(t)
  } catch {
    /* mantém */
  }
  return s
    .split(/\r?\n|[;|]|,(?=\s*\d)/)
    .map((l) => l.trim())
    .filter(Boolean)
}

/**
 * Lê uma lista de deck nos formatos comuns de outros sites:
 * "4xOP01-016" (OPTCGSim/OPlayTCG), "4 OP01-016 Nami" (Egman), "4 Nami (EB02-017)" (Limitless),
 * "OP01-016 x4", "Nami x4", JSON do Tabletop Simulator, link do Egman e linhas só com o nome ("4 Nami").
 * O líder é a primeira carta da categoria Leader.
 */
export function parseDeckList(
  text: string,
  byId: Map<string, Card>,
): { deck: Omit<Deck, 'name' | 'updated'>; unknown: string[]; guessed: string[] } {
  const cards: Record<string, number> = {}
  let leader: string | null = null
  const unknown: string[] = []
  const guessed: string[] = []
  let byName: Map<string, Card[]> | null = null
  const lines = normalizeInput(text)
  const pending: { name: string; n: number; raw: string }[] = []
  const add = (c: Card, n: number) => {
    if (c.category === 'Leader' && !leader) {
      leader = c.id
      if (n > 1) cards[c.id] = (cards[c.id] ?? 0) + n - 1
      return
    }
    cards[c.id] = (cards[c.id] ?? 0) + n
  }
  for (const line of lines) {
    if (/^(\/\/|#)/.test(line)) continue
    const lead = line.match(/^(\d{1,2})\s*[xX×]?\s+|^(\d{1,2})[xX×]/)
    const idm = line.match(new RegExp(ID_RE, 'i'))
    const tail = line.match(/\s[xX×]\s?(\d{1,2})\s*$|\s\((\d{1,2})\)\s*$/)
    const n = Number(lead?.[1] ?? lead?.[2] ?? tail?.[1] ?? tail?.[2] ?? 1)
    if (!n || n > 50) continue
    if (idm) {
      const id = normId(idm[1])
      const c = byId.get(id) ?? byId.get(id.split('_')[0])
      if (c) add(c, n)
      else unknown.push(id)
      continue
    }
    // Sem código: tenta pelo nome ("4 Nami", "Nami x4").
    if (!lead && !tail) continue
    let name = line
    if (lead) name = name.slice(lead[0].length)
    if (tail) name = name.slice(0, name.length - tail[0].length)
    name = name.replace(/\s*\[[^\]]*\]\s*$/, '').trim()
    if (name.length < 2 || /^(leader|character|event|stage|líder|personagem|evento|estágio|total)/i.test(name)) continue
    pending.push({ name, n, raw: line })
  }
  if (pending.length) {
    byName = new Map()
    for (const c of byId.values()) {
      if (c.id !== c.baseId) continue
      const k = normName(c.name)
      const arr = byName.get(k)
      if (arr) arr.push(c)
      else byName.set(k, [c])
    }
    // Primeiro o líder (para escolher a versão na cor certa).
    pending.sort((a, b) => {
      const la = byName!.get(normName(a.name))?.every((c) => c.category === 'Leader') ? 0 : 1
      const lb = byName!.get(normName(b.name))?.every((c) => c.category === 'Leader') ? 0 : 1
      return la - lb
    })
    for (const p of pending) {
      let opts = byName.get(normName(p.name)) ?? []
      if (!opts.length) {
        unknown.push(p.raw)
        continue
      }
      if (opts.length > 1 && !leader) {
        const ld = opts.filter((c) => c.category === 'Leader')
        if (ld.length) opts = ld
      } else if (opts.length > 1 && leader) {
        const lc = byId.get(leader)?.colors ?? []
        const nonLeader = opts.filter((c) => c.category !== 'Leader')
        if (nonLeader.length) opts = nonLeader
        const inColor = opts.filter((c) => c.colors.some((x) => lc.includes(x)))
        if (inColor.length) opts = inColor
      }
      // Mais recente primeiro.
      opts = [...opts].sort((a, b) => rank(a.baseId) - rank(b.baseId))
      const c = opts[0]
      const g = `${p.name} → ${c.id}`
      if (opts.length > 1 && !guessed.includes(g)) guessed.push(g)
      add(c, p.n)
    }
  }
  return { deck: { leader, cards }, unknown, guessed }
}

export function deckToText(d: Deck): string {
  const lines = []
  if (d.leader) lines.push(`1x${d.leader}`)
  for (const [id, n] of Object.entries(d.cards)) lines.push(`${n}x${id}`)
  return lines.join('\n')
}

export { decksOf, mergeDecks, gameOfDeck, partCards, partSize, withPart, allCards, isFull } from './deckParts'

/** Cartas da parte principal. As outras partes: `partSize`. */
export const deckSize = (d: Pick<Deck, 'cards'>) => Object.values(d.cards).reduce((a, b) => a + b, 0)

const fixId = (id: string) => id.toUpperCase().replace(/_([A-Z0-9]+)$/, (_, x: string) => '_' + x.toLowerCase())

/** Importa um código de deck (ou link com ?d=) ou uma lista de texto. */
export function importDeck(
  text: string,
  byId: Map<string, Card>,
): { deck: Omit<Deck, 'name' | 'updated'>; unknown: string[]; guessed?: string[]; fromCode: boolean } {
  const code = decodeDeckCode(text)
  if (!code) return { ...parseDeckList(text, byId), fromCode: false }
  const cards: Record<string, number> = {}
  const unknown: string[] = []
  const find = (id: string) => byId.get(fixId(id)) ?? byId.get(fixId(id).split('_')[0])
  let leader: string | null = null
  if (code.leader) {
    const c = find(code.leader)
    if (c) leader = c.id
    else unknown.push(code.leader)
  }
  for (const e of code.entries) {
    const c = find(e.code)
    if (!c) {
      unknown.push(e.code)
      continue
    }
    cards[c.id] = (cards[c.id] ?? 0) + e.qty
  }
  return { deck: { leader, cards }, unknown, fromCode: true }
}

export function deckToCode(d: Pick<Deck, 'leader' | 'cards'>): string {
  return encodeDeckCode({ leader: d.leader, entries: Object.entries(d.cards).map(([code, qty]) => ({ code, qty })) })
}

/** Texto é só um link de página (não um código ?d= nem um link do Egman com a lista)? */
export function isDeckPageUrl(text: string) {
  const t = text.trim()
  if (!/^https?:\/\/\S+$/.test(t)) return false
  if (decodeDeckCode(t)) return false
  if (/\d+n[A-Za-z]{1,5}\d{0,2}-\d{3}a/.test(t)) return false
  return true
}

/** Busca a lista de um link de outro site pelo nosso servidor. */
export async function fetchDeckUrl(url: string): Promise<string> {
  if (BASE === null) throw new Error('Importar por link só funciona no site publicado. No arquivo local, use o botão de copiar lista do site e cole aqui.')
  const r = await fetch(`${BASE}/api/deckurl?u=${encodeURIComponent(url.trim())}`)
  const data = (await r.json().catch(() => ({}))) as { text?: string; error?: string }
  if (!r.ok || !data.text) throw new Error(data.error ?? `erro ${r.status}`)
  return data.text
}
