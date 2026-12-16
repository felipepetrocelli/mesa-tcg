/**
 * Leitura dos efeitos das cartas (texto oficial em inglês) para ajudar quem joga com deck digital.
 * Não é um motor de regras completo: reconhece os padrões mais comuns e vira botões de 1 clique.
 * O jogador sempre decide se usa (condições e custos aparecem no texto).
 */
import type { Card } from './cards'

export type Timing = 'onPlay' | 'whenAttacking' | 'onKO' | 'activateMain' | 'main' | 'counter' | 'trigger' | 'endOfTurn' | 'oppAttack' | 'continuous'

export const TIMING_NAME: Record<Timing, string> = {
  onPlay: 'Ao jogar [On Play]',
  whenAttacking: 'Ao atacar [When Attacking]',
  onKO: 'Ao ser KO [On K.O.]',
  activateMain: 'Ativar [Activate: Main]',
  main: 'Principal [Main]',
  counter: 'Counter',
  trigger: 'Trigger',
  endOfTurn: 'Fim do seu turno',
  oppAttack: 'No ataque do oponente',
  continuous: 'Contínuo',
}

/** Alvo de uma ação: cartas do oponente, minhas, ou de qualquer lado. */
export type Who = 'opp' | 'mine' | 'any'

export type Action =
  | { kind: 'draw'; n: number }
  | { kind: 'trashHand'; n: number }
  | { kind: 'look'; n: number; take: number; filter: string; rest: 'bottom' | 'trash' | 'manual' }
  | { kind: 'lifeFromDeck'; n: number }
  | { kind: 'oppLifeTrash' }
  | { kind: 'oppLifeToHand' }
  | { kind: 'target'; op: 'ko' | 'rest' | 'bounce' | 'bottom' | 'power' | 'label' | 'active'; who: Who; n: number; maxCost?: number; maxPower?: number; rested?: boolean; leader?: boolean; value?: number; label?: string; totalCost?: number }
  | { kind: 'restAllOpp' }
  | { kind: 'play'; from: 'hand' | 'trash'; n: number; maxCost?: number; filter: string; rested?: boolean; totalCost?: number }
  | { kind: 'giveDon'; n: number; each?: boolean }
  | { kind: 'donActive'; n: number }
  | { kind: 'donAdd' }
  | { kind: 'donMinus'; n: number }
  | { kind: 'restDon'; n: number }
  | { kind: 'playSelf' }
  | { kind: 'fromTrash'; n: number; filter: string }
  | { kind: 'oppTrashHand'; n: number }
  | { kind: 'handToLife'; n: number }
  | { kind: 'lifeToHand'; n: number }
  | { kind: 'setActive'; who: 'leader' | 'self' }
  | { kind: 'powerAll'; value: number; filter: string }

export type Segment = { timing: Timing; text: string; actions: Action[] }

const TAGS: [RegExp, Timing][] = [
  [/\[On Play\]/, 'onPlay'],
  [/\[When Attacking\]/, 'whenAttacking'],
  [/\[On K\.O\.\]/, 'onKO'],
  [/\[Activate: ?Main\]/, 'activateMain'],
  [/\[Main\]/, 'main'],
  [/\[Counter\]/, 'counter'],
  [/\[Trigger\]/, 'trigger'],
  [/\[End of Your Turn\]/, 'endOfTurn'],
  [/\[On Your Opponent's Attack\]/, 'oppAttack'],
]
const SPLIT = /(?<=^|[.)\]]\s*|\n)(\[(?:On Play|When Attacking|On K\.O\.|Activate: ?Main|Main|Counter|Trigger|End of Your Turn|On Your Opponent's Attack)\](?:\s*\/\s*\[(?:On Play|When Attacking|On K\.O\.|On Your Opponent's Attack)\])*)/

/** Separa o texto em partes por momento ([On Play], [Counter]…). Cada parte vira uma lista de ações. */
export function parseEffect(effect: string | null | undefined, trigger?: string | null): Segment[] {
  const out: Segment[] = []
  const add = (timing: Timing, text: string) => {
    const t = text.trim()
    if (!t) return
    out.push({ timing, text: t, actions: parseActions(t, timing) })
  }
  if (effect) {
    const parts = effect.split(SPLIT)
    // parts: [antes, tag, texto, tag, texto...]
    if (parts[0].trim()) add('continuous', parts[0])
    for (let i = 1; i < parts.length; i += 2) {
      const tag = parts[i]
      const text = parts[i + 1] ?? ''
      for (const [re, tm] of TAGS) if (re.test(tag)) add(tm, text)
    }
  }
  if (trigger) add('trigger', trigger.replace(/^\[Trigger\]\s*/, ''))
  // "Activate this card's [On Play] effect.": usa as ações daquela parte.
  for (const seg of out) {
    const m = /Activate this card's \[(On Play|Main|When Attacking)\] effect/.exec(seg.text)
    if (!m) continue
    const tm = ({ 'On Play': 'onPlay', Main: 'main', 'When Attacking': 'whenAttacking' } as const)[m[1] as 'On Play']
    const src = out.find((x) => x.timing === tm)
    if (src) seg.actions = [...seg.actions, ...src.actions]
  }
  return out
}

const num = (s: string | undefined) => (s ? Number(s) : undefined)

/** Reconhece as ações de uma parte do efeito, na ordem em que aparecem. */
export function parseActions(t: string, timing: Timing): Action[] {
  const found: { at: number; a: Action }[] = []
  const scan = (re: RegExp, f: (m: RegExpExecArray) => Action | null) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
    let m: RegExpExecArray | null
    while ((m = g.exec(t))) {
      const a = f(m)
      if (a) found.push({ at: m.index, a })
    }
  }
  // Custos
  scan(/DON!! [−-](\d+)/, (m) => ({ kind: 'donMinus', n: Number(m[1]) }))
  scan(/rest (\d+) of your DON!! cards?/i, (m) => ({ kind: 'restDon', n: Number(m[1]) }))
  // Comprar / descartar
  scan(/\bdraw (\d+) cards?/i, (m) => ({ kind: 'draw', n: Number(m[1]) }))
  scan(/\bdraw a card/i, () => ({ kind: 'draw', n: 1 }))
  scan(/trash (\d+) cards?(?: with [^:.]*?)? from your hand/i, (m) => ({ kind: 'trashHand', n: Number(m[1]) }))
  // Olhar o topo
  scan(/Look at (\d+) cards? from the top of your deck;? ?((?:\[[^\]]*\]|[^.[])*)\.(?: Then, ((?:\[[^\]]*\]|[^.[])*)\.)?/i, (m) => {
    const body = m[2] ?? ''
    const then = (m[3] ?? '').toLowerCase()
    // Só reorganizar (sem pegar carta): take = 0.
    const takes = /add|reveal|play/i.test(body) && !/top of your Life/i.test(body)
    const take = takes ? (/up to a total of (\d+)/i.exec(body)?.[1] ?? /up to (\d+)/i.exec(body)?.[1] ?? '1') : '0'
    const rest = then.includes('trash the rest') || /trash the rest/i.test(body) ? 'trash' : then.includes('bottom') || /rest at the bottom/i.test(body) ? 'bottom' : 'manual'
    return { kind: 'look', n: Number(m[1]), take: Number(take), filter: body, rest }
  })
  // Vida
  scan(/add up to (\d+) cards? from the top of your deck to the top of your Life/i, (m) => ({ kind: 'lifeFromDeck', n: Number(m[1]) }))
  scan(/trash up to 1 card from the top of your opponent's Life/i, () => ({ kind: 'oppLifeTrash' }))
  scan(/add up to 1 card from the top of your opponent's Life cards to the owner's hand/i, () => ({ kind: 'oppLifeToHand' }))
  // KO
  scan(/K\.O\. up to (\d+) of your opponent's (rested )?Characters?(?: with (?:a (?:base )?cost of (\d+) or less|(\d+) power or less))?/i, (m) => ({
    kind: 'target',
    op: 'ko',
    who: 'opp',
    n: Number(m[1]),
    rested: !!m[2],
    maxCost: num(m[3]),
    maxPower: num(m[4]),
  }))
  scan(/K\.O\. your opponent's Characters with a total cost of (\d+) or less/i, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 5, maxCost: Number(m[1]), totalCost: Number(m[1]) }))
  // Descansar
  scan(/rest all of your opponent's Characters/i, () => ({ kind: 'restAllOpp' }))
  scan(/\brest up to (\d+) of your opponent's (Leader or )?Characters?(?: with (?:a cost of (\d+) or less|(\d+) power or less))?/i, (m) => ({
    kind: 'target',
    op: 'rest',
    who: 'opp',
    n: Number(m[1]),
    leader: !!m[2],
    maxCost: num(m[3]),
    maxPower: num(m[4]),
  }))
  scan(/K\.O\. or rest up to (\d+) of your opponent's Characters with a cost of (\d+) or less/i, (m) => ({ kind: 'target', op: 'rest', who: 'opp', n: Number(m[1]), maxCost: Number(m[2]) }))
  // Poder
  scan(/give up to (\d+) of your opponent's (Leader or )?Characters?(?: cards)? [−-](\d+) power/i, (m) => ({
    kind: 'target',
    op: 'power',
    who: 'opp',
    n: Number(m[1]),
    leader: !!m[2],
    value: -Number(m[3]),
  }))
  scan(/give up to (\d+) of your opponent's (Leader or )?Character cards? [−-](\d+) power/i, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: Number(m[1]), leader: !!m[2], value: -Number(m[3]) }))
  scan(/[Uu]p to (\d+) of your (?:\[[^\]]+\] )?(Leader or Characters?(?: cards)?|Leader or Character cards|Characters?|Leader)[^.]*? gains? \+(\d+) power/, (m) => ({
    kind: 'target',
    op: 'power',
    who: 'mine',
    n: Number(m[1]),
    leader: /Leader/.test(m[2]),
    value: Number(m[3]),
  }))
  scan(/Your Leader gains \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, value: Number(m[1]) }))
  // Tirar de campo
  scan(/Return up to (\d+) (?:of your opponent's )?Characters? with a cost of (\d+) or less to the owner's hand/i, (m) => ({ kind: 'target', op: 'bounce', who: 'any', n: Number(m[1]), maxCost: Number(m[2]) }))
  scan(/[Pp]lace up to (\d+) (?:of your opponent's )?Characters?(?: with a cost of (\d+) or less)? at the bottom of the owner's deck/, (m) => ({
    kind: 'target',
    op: 'bottom',
    who: 'any',
    n: Number(m[1]),
    maxCost: num(m[2]),
  }))
  // Não pode atacar / palavras-chave temporárias
  scan(/[Uu]p to (\d+) of your opponent's (?:active )?Characters?(?: with a (?:base )?cost of (\d+) or less)? cannot attack/, (m) => ({
    kind: 'target',
    op: 'label',
    who: 'opp',
    n: Number(m[1]),
    maxCost: num(m[2]),
    label: 'Não ataca',
  }))
  scan(/[Uu]p to (\d+) of your [^.]*? gains \[(Unblockable|Rush|Rush: Character|Blocker|Double Attack|Banish)\]/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: Number(m[1]), label: m[2] }))
  scan(/Set up to (\d+) of your (?![^.]*DON)[^.]*? as active/i, (m) => ({ kind: 'target', op: 'active', who: 'mine', n: Number(m[1]) }))
  // Jogar cartas
  scan(/[Pp]lay up to (\d+) ((?:\[[^\]]*\]|[^.[])*?)from your (hand|trash)( rested)?/, (m) => ({
    kind: 'play',
    from: m[3] as 'hand' | 'trash',
    n: Number(m[1]),
    maxCost: num(/cost of (\d+) or less/.exec(m[2])?.[1] ?? /total cost of (\d+) or less/.exec(m[2])?.[1]),
    filter: m[2],
    rested: !!m[4],
    totalCost: num(/total cost of (\d+) or less/.exec(m[2])?.[1]),
  }))
  scan(/[Uu]p to (\d+) of your (?!opponent)[^.]*? gains? \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: Number(m[1]), leader: true, value: Number(m[2]) }))
  scan(/[Aa]dd up to (\d+) ([^.]*?) from your trash to your hand/, (m) => ({ kind: 'fromTrash', n: Number(m[1]), filter: m[2] }))
  scan(/they trash (\d+) cards? from their hand/i, (m) => ({ kind: 'oppTrashHand', n: Number(m[1]) }))
  scan(/[Yy]our opponent trashes (\d+) cards? from their hand/, (m) => ({ kind: 'oppTrashHand', n: Number(m[1]) }))
  // Negar efeito, não desvirar, palavras-chave no próprio Líder/Personagem
  scan(/negate the effect of up to (\d+) of your opponent's (Leader or )?(?:Leader|Characters?|Character cards)/i, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), leader: !!m[2] || /Leader/.test(m[0]), label: 'Efeito negado' }))
  scan(/[Uu]p to (\d+) of your opponent's rested Characters?(?: with a cost of (\d+) or less)? will not become active/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), maxCost: num(m[2]), rested: true, label: 'Não desvira' }))
  scan(/All of your opponent's rested Characters(?: with a cost of (\d+) or less)? will not become active/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: 5, maxCost: num(m[1]), rested: true, label: 'Não desvira' }))
  scan(/[Yy]our Leader[^.]*? gains \[(Unblockable|Double Attack|Banish)\]/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 1, leader: true, label: m[1] }))
  scan(/this Character gains \[([^\]]+)\](?:, \[([^\]]+)\] or \[([^\]]+)\])?/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 1, label: [m[1], m[2], m[3]].filter(Boolean).join(' / ') }))
  scan(/\bRest your opponent's Leader/, () => ({ kind: 'target', op: 'rest', who: 'opp', n: 1, leader: true }))
  scan(/\bRest up to (\d+) of your opponent's (?:\[[^\]]+\] )?(?:cards|\[Blocker\] Characters?)/i, (m) => ({ kind: 'target', op: 'rest', who: 'opp', n: Number(m[1]), leader: /cards/.test(m[0]) }))
  scan(/give up to (\d+) of your opponent's (Leader or )?Characters? with [^.]*?[−-](\d+) power/i, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: Number(m[1]), leader: !!m[2], value: -Number(m[3]) }))
  scan(/deal (\d+) damage to your opponent/i, () => ({ kind: 'oppLifeToHand' }))
  // Vida ↔ mão
  scan(/[Aa]dd up to (\d+) cards? [^.]*?from your hand to the top(?: or bottom)? of your Life cards/, (m) => ({ kind: 'handToLife', n: Number(m[1]) }))
  scan(/[Aa]dd (\d+) cards? from the top(?: or bottom)? of your Life cards to your hand/, (m) => ({ kind: 'lifeToHand', n: Number(m[1]) }))
  // Desvirar Líder / esta carta
  scan(/[Ss]et (?:your (?:\[[^\]]+\] )?Leader|this Leader) as active/, () => ({ kind: 'setActive', who: 'leader' }))
  scan(/[Ss]et this Character as active/, () => ({ kind: 'setActive', who: 'self' }))
  // Todos os meus personagens ganham poder
  scan(/All of your ((?:\{[^}]+\} type )?Characters[^.]*?) gain \+(\d+) power/, (m) => ({ kind: 'powerAll', value: Number(m[2]), filter: m[1] }))
  // Jogar esta carta do lixo / escolher no lixo e jogar
  scan(/Play this Character card from your trash/, () => ({ kind: 'playSelf' }))
  scan(/Select up to (\d+) ((?:\[[^\]]*\]|[^.[])*?) from your trash and play it/, (m) => ({ kind: 'play', from: 'trash', n: Number(m[1]), maxCost: num(/cost of (\d+) or less/.exec(m[2])?.[1]), filter: m[2] }))
  // DON!!
  scan(/Give up to (\d+) rested DON!! cards?/i, (m) => ({ kind: 'giveDon', n: Number(m[1]) }))
  scan(/give (?:up to a total of (\d+) of your Leader or Characters |your Leader and all of your Characters )?(?:up to )?1 rested DON!! [Cc]ard each/i, (m) => ({ kind: 'giveDon', n: Number(m[1] ?? 6), each: true }))
  scan(/Set up to (\d+) of your DON!! cards as active/i, (m) => ({ kind: 'donActive', n: Number(m[1]) }))
  scan(/add up to 1 DON!! card (?:as rested )?from your DON!! deck/i, () => ({ kind: 'donAdd' }))
  if (timing === 'trigger' && /Play this card/i.test(t)) found.push({ at: t.search(/Play this card/i), a: { kind: 'playSelf' } })
  found.sort((x, y) => x.at - y.at)
  // Tira repetidos (duas regras pegando o mesmo trecho).
  const seen = new Set<string>()
  return found
    .filter((f) => {
      const k = `${f.at}:${f.a.kind}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .map((f) => f.a)
}

/** Texto curto do botão de cada ação. */
export function actionLabel(a: Action): string {
  switch (a.kind) {
    case 'draw':
      return `Comprar ${a.n}`
    case 'trashHand':
      return `Descartar ${a.n} da mão`
    case 'look':
      return `Olhar ${a.n} do topo`
    case 'lifeFromDeck':
      return `+${a.n} vida (topo do deck)`
    case 'oppLifeTrash':
      return 'Lixo: 1 vida do oponente'
    case 'oppLifeToHand':
      return '1 vida do oponente → mão dele'
    case 'restAllOpp':
      return 'Descansar todos os Personagens do oponente'
    case 'play':
      return `Jogar da ${a.from === 'hand' ? 'mão' : 'lixeira'}${a.maxCost != null ? ` (custo ≤ ${a.maxCost})` : ''}`
    case 'giveDon':
      return a.each ? `Dar 1 DON!! descansado a cada (até ${a.n} cartas)` : `Dar até ${a.n} DON!! descansado${a.n > 1 ? 's' : ''} a 1 carta`
    case 'donActive':
      return `Ativar ${a.n} DON!!`
    case 'donAdd':
      return '+1 DON!! descansado'
    case 'donMinus':
      return `Devolver ${a.n} DON!! (custo)`
    case 'restDon':
      return `Descansar ${a.n} DON!! (custo)`
    case 'playSelf':
      return 'Jogar esta carta'
    case 'fromTrash':
      return `Pegar ${a.n} do lixo para a mão`
    case 'oppTrashHand':
      return `Oponente descarta ${a.n} da mão`
    case 'handToLife':
      return `Mão → vida (${a.n})`
    case 'lifeToHand':
      return `Vida → mão (${a.n})`
    case 'setActive':
      return a.who === 'leader' ? 'Desvirar seu Líder' : 'Desvirar esta carta'
    case 'powerAll':
      return `+${a.value} em todos os seus Personagens`
    case 'target': {
      const lim = [a.totalCost != null ? `custo somado ≤ ${a.totalCost}` : a.maxCost != null ? `custo ≤ ${a.maxCost}` : '', a.maxPower != null ? `poder ≤ ${a.maxPower}` : '', a.rested ? 'descansado' : ''].filter(Boolean).join(', ')
      const whom = a.who === 'opp' ? ' do oponente' : a.who === 'mine' ? ' seu' : ''
      const base = {
        ko: `KO${whom}`,
        rest: `Descansar${whom}`,
        bounce: 'Voltar para a mão',
        bottom: 'Fundo do deck do dono',
        power: `${(a.value ?? 0) > 0 ? '+' : '−'}${Math.abs(a.value ?? 0)} poder${whom}`,
        label: `${a.label}${whom}`,
        active: 'Desvirar seu personagem',
      }[a.op]
      return `${base}${a.n > 1 && a.totalCost == null ? ` (até ${a.n})` : ''}${lim ? ` · ${lim}` : ''}`
    }
  }
}

/** A carta combina com o filtro do texto ("{Straw Hat Crew} type", "type including "CP"", "<Wisdom>", "[Trigger]", "other than [X]")? */
export function matchesFilter(card: Card, hasTrigger: boolean, filterText: string, attributes?: string[]): boolean {
  const f = filterText
  const not = [...f.matchAll(/other than \[([^\]]+)\]/g)].map((m) => m[1])
  if (not.includes(card.name)) return false
  const conds: boolean[] = []
  for (const m of f.matchAll(/\{([^}]+)\} type/g)) conds.push(card.types.some((t) => t === m[1] || t.includes(m[1])))
  for (const m of f.matchAll(/type including "([^"]+)"/g)) conds.push(card.types.some((t) => t.includes(m[1])))
  if (/\bStage cards?\b/.test(f)) conds.push(card.category === 'Stage')
  if (/\bEvent\b/.test(f)) conds.push(card.category === 'Event')
  const names = [...f.replace(/other than \[[^\]]+\]/g, '').matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).filter((n) => n !== 'Trigger')
  for (const n of names) conds.push(card.name === n)
  const attrs = attributes ?? card.attributes
  if (attrs) for (const m of f.matchAll(/<([A-Za-z]+)> attribute/g)) conds.push(attrs.includes(m[1]))
  // Restrições que sempre valem (E): custo, poder, cor, categoria.
  const cost = /cost of (\d+) or less/.exec(f)
  const costMin = /cost of (\d+) or more/.exec(f)
  const okCost = (!cost || (card.cost ?? 0) <= Number(cost[1])) && (!costMin || (card.cost ?? 0) >= Number(costMin[1]))
  const pwMax = /(\d+) power or less/.exec(f)
  const pwMin = /(\d+) power or more/.exec(f)
  const pwEq = !pwMax && !pwMin ? /with (\d+) power\b/.exec(f) : null
  const okPow = (!pwMax || (card.power ?? 0) <= Number(pwMax[1])) && (!pwMin || (card.power ?? 0) >= Number(pwMin[1])) && (!pwEq || (card.power ?? 0) === Number(pwEq[1]))
  const color = /\b(red|green|blue|purple|black|yellow)\b/i.exec(f.replace(/\[[^\]]*\]|\{[^}]*\}|"[^"]*"/g, ''))
  const okColor = !color || card.colors.some((c) => c.toLowerCase() === color[1].toLowerCase())
  const needsChar = /Character card|type Character\b|Character cards/.test(f)
  const okCat = !needsChar || card.category === 'Character'
  const okTrig = !/(?:with|and) a \[Trigger\]/.test(f) || hasTrigger
  return okCost && okPow && okColor && okCat && okTrig && (conds.length === 0 || conds.some(Boolean))
}

/** Custo efetivo: base + "This Character gains +N cost". */
export function effCost(card: Card | undefined, effect: string | null | undefined): number {
  const base = card?.cost ?? 0
  const m = effect ? /This Character gains \+(\d+) cost/.exec(effect) : null
  return base + (m ? Number(m[1]) : 0)
}

export type ContCtx = {
  myTurn: boolean
  life: number
  /** Maior custo efetivo entre todos os Personagens em campo (dos dois lados). */
  maxCostAll: number
  /** Maior custo efetivo entre os meus Personagens. */
  maxCostMine: number
}

/** Bônus de poder de efeitos contínuos da própria carta. */
export function selfBonus(effect: string | null | undefined, category: string | undefined, don: number, ctx: ContCtx): number {
  if (!effect) return 0
  let b = 0
  const thereIs = /If there is a Character with a cost of (\d+) or more, this Character gains (?:\[[^\]]+\] and )?\+(\d+) power/.exec(effect)
  if (thereIs && ctx.maxCostAll >= Number(thereIs[1])) b += Number(thereIs[2])
  const donX = /\[DON!! x(\d+)\] This Character gains \+(\d+) power/.exec(effect)
  if (donX && don >= Number(donX[1])) b += Number(donX[2])
  const oppTurn = /\[Opponent's Turn\] This Character gains \+(\d+) power/.exec(effect) ?? /if it is your opponent's turn, this Character gains \+(\d+) power/.exec(effect)
  if (oppTurn && !ctx.myTurn) b += Number(oppTurn[1])
  const yourTurn = /\[Your Turn\] This Character gains \+(\d+) power/.exec(effect)
  if (yourTurn && ctx.myTurn) b += Number(yourTurn[1])
  if (category === 'Leader') {
    const lifeMinus = /If you have (\d+) or more Life cards, give this Leader [−-](\d+) power/.exec(effect)
    if (lifeMinus && ctx.life >= Number(lifeMinus[1])) b -= Number(lifeMinus[2])
  }
  return b
}

/** Bônus que uma carta dá ao Líder e a todos os Personagens (ex.: Líder Sabo). */
export function teamBonus(effect: string | null | undefined, don: number, ctx: ContCtx): number {
  if (!effect) return 0
  const m = /\[DON!! x(\d+)\] If you have a Character with a cost of (\d+) or more, your Leader and all of your Characters gain \+(\d+) power/.exec(effect)
  if (m && don >= Number(m[1]) && ctx.maxCostMine >= Number(m[2])) return Number(m[3])
  return 0
}
