import { LEGAL_ORDER, type FormatId, type MagicCard, type MagicColor, type MagicDeck } from './types.ts'

/** Regras de montagem de deck de Magic. Sem rede nem tela. */

export type FormatInfo = {
  name: string
  /** Cartas no deck principal, contando os comandantes. */
  size: number
  /** true = tem que ter exatamente `size`; senão, `size` é o mínimo. */
  exact: boolean
  /** Máximo de cartas na reserva. */
  side: number
  /** Cópias da mesma carta (terreno básico não conta). */
  copies: number
  life: number
  commander: boolean
}

const sixty = (name: string): FormatInfo => ({ name, size: 60, exact: false, side: 15, copies: 4, life: 20, commander: false })

export const FORMAT_INFO: Record<FormatId, FormatInfo> = {
  commander: { name: 'Commander', size: 100, exact: true, side: 0, copies: 1, life: 40, commander: true },
  standard: sixty('Standard'),
  pioneer: sixty('Pioneer'),
  modern: sixty('Modern'),
  legacy: sixty('Legacy'),
  vintage: sixty('Vintage'),
  pauper: sixty('Pauper'),
  casual: sixty('Casual'),
}

/** Só a frente de um nome ou tipo com duas faces ("Frente // Verso"). */
export const front = (s: string) => s.split('//')[0].trim()

/** Nome sem acento, apóstrofo, pontuação nem maiúscula, para comparar o que a pessoa digitou. */
export const plainName = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/æ/g, 'ae').replace(/œ/g, 'oe')
    .replace(/['’‘ʼ`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

/** Tipos da frente, sem os subtipos: "Basic Snow Land". */
const mainTypes = (c: MagicCard) => front(c.type).split(/[—–]/)[0]
const isLand = (c: MagicCard) => /\bLand\b/.test(mainTypes(c))
export const isBasicLand = (c: MagicCard) => /\bBasic\b/.test(mainTypes(c)) && isLand(c)

/** Únicas cartas com a habilidade Companion. No Commander, o companion fica fora das 100 cartas. */
const COMPANIONS = new Set([
  'Gyruda, Doom of Depths', 'Jegantha, the Wellspring', 'Kaheera, the Orphanguard', 'Keruga, the Macrosage', 'Lurrus of the Dream-Den',
  'Lutri, the Spellchaser', 'Obosh, the Preypiercer', 'Umori, the Collector', 'Yorion, Sky Nomad', 'Zirda, the Dawnwaker',
])

/** As duas cartas podem ser comandantes juntas? */
export function canPair(a: MagicCard, b: MagicCard): boolean {
  if (a.id === b.id) return false
  const ways = (c: MagicCard) => (c.pair ?? '').toLowerCase().split('|').filter(Boolean)
  return ways(a).some((p) => ways(b).some((q) => pairs(a, p, b, q)))
}
function pairs(a: MagicCard, p: string, b: MagicCard, q: string): boolean {
  const both = (x: string, y: string) => (p === x && q === y) || (p === y && q === x)
  if (both('background', 'is-background') || both('doctor', 'companion-doctor')) return true
  const names = (pair: string, c: MagicCard) => {
    const who = pair.match(/^partner with (.+)/)?.[1]
    return !!who && plainName(front(who)) === plainName(front(c.name))
  }
  if (p.startsWith('partner with ') || q.startsWith('partner with ')) return names(p, b) && names(q, a)
  // "partner", "friends forever" e os parceiros de grupo ("partner—survivors") só combinam com o igual
  return p === q && !/background|doctor/.test(p)
}

/** O que há de errado com a zona de comando ('' = nada). */
export function commanderProblem(cards: MagicCard[]): string {
  if (!cards.length) return 'Escolha o comandante do deck.'
  if (cards.length > 2) return 'O deck pode ter no máximo 2 comandantes.'
  const isBackground = (c: MagicCard) => c.pair === 'is-background'
  const cannot = cards.find((c) => !c.commander && !isBackground(c))
  if (cannot) return `${cannot.name} não pode ser comandante.`
  if (cards.length === 1) return isBackground(cards[0]) ? `${cards[0].name} só pode ser comandante junto com uma criatura que escolhe um Background.` : ''
  return canPair(cards[0], cards[1]) ? '' : `${cards[0].name} e ${cards[1].name} não podem ser comandantes juntos.`
}

export type DeckCheck = { ok: boolean; errors: string[]; warnings: string[]; count: number }

const entries = (list: Record<string, number>) => Object.entries(list).filter(([, n]) => n > 0)
const total = (list: Record<string, number>) => entries(list).reduce((s, [, n]) => s + n, 0)
const cards = (n: number) => (n === 1 ? '1 carta' : `${n} cartas`)

/** Confere o deck. `count`: cartas do principal com os comandantes, sem a reserva. */
export function checkDeck(deck: MagicDeck, byId: Map<string, MagicCard>): DeckCheck {
  const info = FORMAT_INFO[deck.format]
  const errors: string[] = [], warnings: string[] = []
  // no casual quem decide é a mesa: tudo vira aviso
  const problems = deck.format === 'casual' ? warnings : errors
  const count = total(deck.main) + deck.commanders.length

  if (count < info.size) problems.push(`O deck tem ${cards(count)} e precisa de ${info.exact ? '' : 'pelo menos '}${info.size}.`)
  else if (info.exact && count > info.size) problems.push(`O deck tem ${cards(count)} e precisa de ${info.size}.`)

  const side = total(deck.side)
  const sideCards = entries(deck.side).map(([id]) => byId.get(id))
  if (info.commander && side === 1 && sideCards[0] && COMPANIONS.has(sideCards[0].name)) {
    warnings.push(`${sideCards[0].name} é o companion: confira se o deck cumpre a condição escrita na carta.`)
    if (sideCards[0].name.startsWith('Lutri')) errors.push(`${sideCards[0].name} não pode ser companion no Commander.`)
  } else if (side > info.side) {
    problems.push(info.side ? `A reserva tem ${cards(side)} e o máximo é ${info.side}.` : `${info.name} não usa reserva.`)
  }

  const copies = new Map<string, number>()
  for (const [id, n] of [...entries(deck.main), ...entries(deck.side), ...deck.commanders.map((id) => [id, 1] as const)]) copies.set(id, (copies.get(id) ?? 0) + n)

  const leaders = deck.commanders.map((id) => byId.get(id)).filter((c) => c !== undefined)
  const knowLeaders = leaders.length === deck.commanders.length
  if (info.commander) {
    const problem = knowLeaders ? commanderProblem(leaders) : ''
    if (problem) errors.push(problem)
  } else if (deck.commanders.length) warnings.push(`${info.name} não usa comandante: ele conta como carta do deck.`)
  // sem saber quem é o comandante, não dá para julgar as cores
  const identity = info.commander && leaders.length && knowLeaders ? new Set(leaders.flatMap((c) => c.identity)) : null

  const at = LEGAL_ORDER.findIndex((f) => f === deck.format)
  let unknown = 0
  for (const [id, n] of copies) {
    const card = byId.get(id)
    if (!card) { unknown += n; continue }
    const legal = at < 0 ? 'l' : card.legal[at]
    if (legal === 'b') errors.push(`${card.name} é banida no ${info.name}.`)
    else if (legal === 'n') errors.push(`${card.name} não vale no ${info.name}.`)
    else if (legal === 'r' && n > 1) errors.push(`${card.name} é restrita: só 1 cópia (tem ${n}).`)
    else if (!isBasicLand(card)) {
      const max = card.max ?? info.copies
      if (n > max) problems.push(`${card.name}: tem ${n} cópias e o máximo é ${max}.`)
    }
    if (identity && card.identity.some((c) => !identity.has(c))) errors.push(`${card.name} tem cor fora da identidade do comandante.`)
  }
  if (unknown) warnings.push(`Não deu para conferir ${cards(unknown)} que o app não conhece.`)
  return { ok: !errors.length, errors, warnings, count }
}

/** Do mais específico para o mais geral: cada carta conta em um tipo só (criatura artefato = Criatura). */
export const TYPES = [
  ['Terreno', /\bLand\b/], ['Criatura', /\bCreature\b/], ['Planeswalker', /\bPlaneswalker\b/], ['Batalha', /\bBattle\b/],
  ['Mágica instantânea', /\bInstant\b/], ['Feitiço', /\bSorcery\b/], ['Artefato', /\bArtifact\b/], ['Encantamento', /\bEnchantment\b/],
] as const
export type TypeName = (typeof TYPES)[number][0]

export type DeckStats = {
  /** Cartas por valor de mana, sem terrenos: posições 0 a 6 e a 7 vale "7 ou mais". */
  curve: number[]
  /** Símbolos de cada cor nos custos (híbrido conta nas duas cores). */
  colors: Record<MagicColor, number>
  types: Record<TypeName, number>
}

/** Números do deck principal com os comandantes (a reserva fica de fora). */
export function deckStats(deck: MagicDeck, byId: Map<string, MagicCard>): DeckStats {
  const curve = Array<number>(8).fill(0)
  const colors: Record<MagicColor, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  const types = Object.fromEntries(TYPES.map(([name]) => [name, 0])) as Record<TypeName, number>
  for (const [id, n] of [...entries(deck.main), ...deck.commanders.map((id) => [id, 1] as const)]) {
    const card = byId.get(id)
    if (!card) continue
    const type = TYPES.find(([, re]) => re.test(mainTypes(card)))
    if (type) types[type[0]] += n
    if (!isLand(card)) curve[Math.min(7, Math.max(0, Math.floor(card.mv)))] += n
    for (const symbol of card.mana.match(/\{[^}]+\}/g) ?? [])
      for (const c of symbol.match(/[WUBRG]/g) ?? []) colors[c as MagicColor] += n
  }
  return { curve, colors, types }
}
