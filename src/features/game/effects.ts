/**
 * Leitura dos efeitos das cartas (texto oficial em inglês) para ajudar quem joga com deck digital.
 * Não é um motor de regras completo: reconhece os padrões mais comuns e vira botões de 1 clique.
 * O jogador sempre decide se usa (condições e custos aparecem no texto).
 */
import type { Card } from '../decks/cards'
import { matchFilter, parseFilter, type FilterCtx } from './cardFilter'
import { condAt, costEnd, ifYouDo, manualParts, targetAt } from './effectText'

export type Timing = 'onPlay' | 'whenAttacking' | 'onKO' | 'activateMain' | 'main' | 'counter' | 'trigger' | 'endOfTurn' | 'oppAttack' | 'onBlock' | 'continuous' | 'reaction'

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
  onBlock: 'Ao bloquear [On Block]',
  continuous: 'Contínuo',
  reaction: 'Reação [When …]',
}

/** Alvo de uma ação: cartas do oponente, minhas, ou de qualquer lado. */
export type Who = 'opp' | 'mine' | 'any'

/** Etiquetas postas por efeitos e conferidas pelo jogo. */
export const IMMUNE_KO = 'Não sai por K.O. de efeito'
export const NEGATED = 'Efeito negado'
export const NO_BLOCK = 'Não bloqueia'
/** A carta sai sozinha quando o turno acaba (vira um efeito na fila de fim de turno). */
/** Etiqueta no Líder: "N DON!! descansados não desviram no próximo Refresh". */
export const DON_HOLD = 'DON!! não desviram: '
export const EOT_TRASH = 'Vai para o lixo no fim do turno'
export const EOT_BOTTOM = 'Vai para o fundo do deck no fim do turno'
export const EOT_ACTIVE = 'Fica ativo no fim do turno'
/** Efeitos marcados para o fim do turno: a etiqueta fica no Líder e vira estas ações quando o turno acaba. */
export const EOT_LATER: Record<string, Action[]> = {
  'No fim do turno: 1 Personagem {FILM} seu vai para o lixo': [{ kind: 'target', op: 'trash', who: 'mine', n: 1, exact: true, sel: '{FILM} type Characters' }],
  'No fim do turno: devolva DON!! até ter o mesmo número que o oponente': [{ kind: 'donMatch' }],
  'No fim do turno: 1 DON!! ativo do deck de DON!!': [{ kind: 'donAdd', n: 1 }],
  'No fim do turno: seus Personagens {FILM} ficam ativos': [{ kind: 'target', op: 'active', who: 'mine', n: 5, all: true, sel: '{FILM} type Characters' }],
}
const [EOT_FILM, EOT_DON, EOT_ADD, EOT_FILM_ACTIVE] = Object.keys(EOT_LATER)
/** "Set up to N of your DON!! cards as active at the end of this turn": só quando o turno acaba. */
const eotDonActive = (n: number) => `No fim do turno: ative até ${n} DON!!`
for (let n = 1; n <= 5; n++) EOT_LATER[eotDonActive(n)] = [{ kind: 'donActive', n }]

/** O que vale para qualquer ação, conforme a frase em que ela está. */
export type ActionMeta = {
  /** Condição da frase, em inglês ("Then, if you have 3 or less Life cards, …"). */
  cond?: string
  /** Posições (na mesma parte) das ações que precisam ter sido feitas antes: custo antes de ":" ou "If you do". */
  need?: number[]
  /** É custo (vem antes de ":"). */
  pay?: true
  /** "during this battle": o poder ou a etiqueta some quando a batalha acaba. */
  battle?: true
}
/** +value de poder a cada `every` cartas, no Líder, nesta carta ou em 1 carta minha escolhida. */
export type Gain = { value: number; every?: number; who: 'leader' | 'self' | 'any' }
export type Action = ActionMeta & BaseAction
type BaseAction =
  /** to: compra até ficar com N na mão. */
  | { kind: 'draw'; n: number; to?: number }
  /** Compra 1 por Personagem meu que combina; trash: depois descarta a mesma quantidade. */
  | { kind: 'drawPer'; filter: string; trash?: boolean }
  | { kind: 'trashHand'; n: number; filter?: string; upTo?: boolean; /** Manda o mesmo número do topo do deck para o lixo. */ mill?: boolean }
  /** Revela o topo do deck; se combinar com o filtro, compra N ("If the revealed card's type includes X, draw 2"). */
  | { kind: 'revealIf'; filter: string; draw: number }
  | { kind: 'look'; n: number; take: number; filter: string; rest: 'bottom' | 'trash' | 'manual'; to?: 'hand' | 'play' | 'trash' }
  | { kind: 'lifeFromDeck'; n: number }
  | { kind: 'oppLifeTrash' }
  | { kind: 'oppLifeToHand' }
  | {
      kind: 'target'
      op: 'ko' | 'rest' | 'bounce' | 'bottom' | 'power' | 'label' | 'active' | 'cost' | 'trash' | 'toLife'
      who: Who
      n: number
      maxCost?: number
      maxPower?: number
      /** Limite pelo poder impresso ("base power"). */
      maxBase?: number
      rested?: boolean
      leader?: boolean
      value?: number
      label?: string
      totalCost?: number
      /** Tipo, nome ou cor que o alvo precisa ter ("{Navy} type", "[Monkey.D.Luffy]"). */
      filter?: string
      /** Pega todos os que servem ("all of your opponent's Characters"). */
      all?: boolean
      /** Vale até o fim do próximo turno do oponente (custo). */
      long?: boolean
      /** Só estas cartas (uid): "the opponent's Character you battled with". */
      only?: string[]
      /** Poder vira 0. */
      zero?: boolean
      /** Só se o custo for igual ao número de DON!! dados a ela (OP15-031). */
      costEqDon?: boolean
      /** Só Personagens sem efeito (vanilla). */
      noEffect?: boolean
      /** Vai para a vida virada para cima ("… Life cards face-up"). */
      up?: boolean
      /** Descrição completa do alvo no texto oficial, conferida com os valores atuais da carta (cardFilter.ts). */
      sel?: string
      /** Sem "up to": precisa escolher exatamente n (custo). */
      exact?: boolean
      /** "total power of N or less". */
      totalPower?: number
      /** "that card gains an additional …": a mesma carta escolhida na ação anterior. */
      same?: boolean
      /** Poder ganho por carta escolhida ("+1000 power for every Character K.O.'d"). */
      gain?: Gain
      /** Alvo mais amplo quando a condição é cumprida ("If …, select … with a cost of 6 or less instead"). */
      better?: { cond: string; sel: string; maxCost?: number }
      /** Só cartas com pelo menos N DON!! dados ("with a DON!! card given", "that has 2 or more DON!! cards given"). */
      minDon?: number
    }
  | { kind: 'restAllOpp' }
  /** Vidas minhas do topo para o lixo (to: até ficar com N). */
  | { kind: 'lifeTrash'; n: number; to?: number }
  /** Custo: mostrar N cartas da mão que combinam. */
  | { kind: 'revealHand'; n: number; filter: string; /** Depois de comprar 1, a carta mostrada fica no topo do deck (ST22-001). */ top?: true }
  /** Esta carta vai para o fundo do deck. */
  | { kind: 'selfBottom' }
  /** Esta carta é nocauteada pelo próprio efeito. */
  | { kind: 'selfKo' }
  /** Revela a vida de cima: +N de poder nesta carta por custo da carta revelada. */
  | { kind: 'powerByLife'; per: number }
  /** Revela a vida de cima; se servir, pode jogar. */
  | { kind: 'lifePlay'; filter: string }
  /** "you win the game". */
  | { kind: 'winGame' }
  /** Aviso ou restrição minha neste turno, guardado no Líder ("you cannot play Character cards …"). */
  | { kind: 'leaderLabel'; label: string }
  /** O oponente compra N. */
  | { kind: 'oppDraw'; n: number }
  | { kind: 'play'; from: 'hand' | 'trash' | 'deck'; n: number; maxCost?: number; filter: string; rested?: boolean; totalCost?: number }
  /** to: quem pode receber, no texto da carta ("1 of your Characters", "your [Shanks] Leader"); confira com `canGiveDon`. */
  | { kind: 'giveDon'; n: number; each?: boolean; per?: number; active?: boolean; filter?: string; to?: string }
  /** "Your Leader's base power becomes N" (Yamato, Newgate…): o Líder passa a ter N de poder base. */
  | { kind: 'leaderBase'; value: number; long?: boolean }
  | { kind: 'donActive'; n: number }
  | { kind: 'donAdd'; n?: number; rested?: boolean }
  | { kind: 'donMinus'; n: number }
  /** Devolve DON!! até ter o mesmo número que o oponente (OP08-074). */
  | { kind: 'donMatch' }
  | { kind: 'restDon'; n: number }
  | { kind: 'playSelf' }
  | { kind: 'fromTrash'; n: number; filter: string }
  | { kind: 'oppTrashHand'; n: number }
  | { kind: 'handToLife'; n: number; filter?: string; up?: boolean }
  | { kind: 'lifeToHand'; n: number }
  | { kind: 'setActive'; who: 'leader' | 'self' }
  | { kind: 'powerAll'; value: number; filter: string; leader?: boolean; long?: boolean }
  | { kind: 'mill'; n: number }
  | { kind: 'selfPower'; value: number; asOppLeader?: boolean; long?: boolean; /** O valor é o novo poder base. */ base?: boolean }
  /** +N de custo nesta carta. */
  | { kind: 'selfCost'; value: number; long?: boolean }
  /** Muda o alvo do ataque para uma carta minha que combina. */
  | { kind: 'retarget'; sel: string }
  /** Cartas do lixo (ou da mão) para o topo da minha vida. */
  | { kind: 'trashToLife'; n: number; filter: string; up?: boolean; hand?: boolean }
  /** Custo: N DON!! já dados voltam descansados para a área de custo. */
  | { kind: 'ungiveDon'; n: number }
  | { kind: 'selfLabel'; label: string }
  | { kind: 'selfBounce' }
  | { kind: 'oppDon'; op: 'rest' | 'return'; n: number }
  /** Pedido em texto ao oponente (mão, lixo…): ele faz e confirma. `do`: contra robô ou na prática, o app faz sozinho. */
  | { kind: 'oppAsk'; text: string; do?: OppDo }
  /** Custos na própria carta: "You may rest this Character:", "You may trash this Character:". */
  | { kind: 'restSelf' }
  | { kind: 'trashSelf' }
  /** Mão → topo/fundo do deck ("place 1 card from your hand at the bottom of your deck"). */
  | { kind: 'handToDeck'; n: number; where: 'top' | 'bottom' | 'either' }
  /** Troca o poder base entre 2 Personagens (ou o Líder e 1 Personagem) até o fim do turno/batalha (Law). */
  | { kind: 'swapBase'; filter?: string; leader?: boolean; opp?: boolean; maxBase?: number }
  /** O poder base desta carta vira o poder de um Personagem do oponente escolhido (Mr.2). */
  | { kind: 'copyPower'; leader?: boolean }
  /** Todos os seus Personagens, menos esta carta, para o fundo do deck. */
  | { kind: 'bottomAllMine' }
  /** Joga um turno extra depois deste. */
  | { kind: 'extraTurn' }
  /** Os [On Play] do oponente ficam negados até o fim do próximo turno dele (Teach). */
  | { kind: 'negOppOnPlay' }
  /** "Then, if you do not have N Characters with a cost of X or more, place this Character at the bottom of the owner's deck." */
  | { kind: 'selfBottomUnless'; n: number; minCost: number }
  /** Revela uma carta da mão e usa o [Trigger] dela (Spandam). */
  | { kind: 'triggerFromHand'; filter: string }
  /** Custo: todas as suas vidas para o lixo (Buster Call). */
  | { kind: 'trashAllLife' }
  /** Todos os Personagens (dos dois lados) para o lixo. */
  | { kind: 'trashAllChars' }
  /** Jogar do deck e/ou do lixo, até n cartas com nomes diferentes, depois embaralhar o deck. */
  | { kind: 'playMulti'; n: number; filter: string }
  /** "Your opponent chooses one: draw N / they trash N from their hand." */
  | { kind: 'oppChoice'; draw: number; trash: number }
  /** Custo: N cartas do seu lixo para o fundo do deck. */
  | { kind: 'trashToDeck'; n: number; filter?: string; upTo?: boolean; shuffle?: boolean; gain?: Gain }
  /** Dá DON!! do OPONENTE a 1 Personagem dele (deck do Krieg): da área de custo ou só descansados. */
  | { kind: 'oppGiveDon'; n: number; rested?: boolean }
  /** Custo: virar 1 carta da vida para cima/baixo (só registro; o app não guarda vida virada). */
  | { kind: 'lifeFlip'; up: boolean; n?: number; all?: boolean }
  /** "Change the target of the attack to your [X]": feito na janela de defesa. */
  | { kind: 'redirect'; name: string; minBase: number }
  /** Devolve a mão inteira ao deck (embaralha ou fundo) e compra o mesmo número. */
  | { kind: 'handReshuffle'; bottom: boolean }
  /** Descarta até ficar com N cartas na mão. */
  | { kind: 'trimHand'; to: number; both?: boolean }
  /** "Choose one: • A • B": o jogador escolhe uma opção, que vira uma parte nova do efeito. */
  | { kind: 'choose'; opts: { label: string; actions: Action[]; manual?: string[] }[]; /** Quem escolhe é o oponente. */ opp?: boolean }
  /** Só registra no log (algo que o jogo não acompanha, ex.: vidas viradas para baixo). */
  | { kind: 'note'; text: string }
  /** Revela a carta do topo do próprio deck; as ações com "If the revealed card / that card …" olham para ela. */
  | { kind: 'revealTop'; place?: 'bottom' | 'choose' }
  /** Manda a carta do topo do deck para o fundo. */
  | { kind: 'topToBottom' }
  /** A próxima carta desse tipo jogada da mão neste turno custa menos (etiqueta no Líder). */
  | { kind: 'discountNext'; filter: string; minCost: number; n: number }
  /** Descarta quantas quiser (filtro) da mão: +1000 por carta no Líder ou num Personagem nesta batalha. */
  | { kind: 'trashForPower'; filter: string; per: number; /** O poder vai para esta carta. */ self?: boolean }
  /** Passa até N DON!! já dados (de outras cartas) para 1 Personagem. */
  | { kind: 'moveDon'; n: number; filter?: string }
  /** Revela o topo do deck; se servir, pode jogar (e ganha [Rush]). */
  | { kind: 'revealPlay'; filter: string; maxCost: number; rush?: boolean; rested?: boolean }
  /** Poder base de todos os seus [nome]/tipo vira N neste turno. */
  | { kind: 'setBaseAll'; value: number; filter: string }
  /** Escolher vidas (as viradas para cima) e mandar para o lixo. */
  | { kind: 'trashLifePick' }
  /** Procura no deck 1 carta que combina, põe na mão e embaralha. */
  | { kind: 'tutor'; filter: string }
  /** Ativa um Evento da mão sem pagar (o [Main] dele entra na fila). */
  | { kind: 'activateEvent'; filter: string; from?: 'trash' }
  /** [Trigger] "Activate this card's [Main] effect": roda o [Main] da própria carta. */
  | { kind: 'mainEffect' }
  /** Olhar a vida: a de cima (topo ou fundo) ou todas (reordenar; toDeck: 1 vai para o topo do deck). either: pode ser a vida do oponente. */
  | { kind: 'lifeLook'; all: boolean; either?: boolean; toDeck?: boolean }

/** O que o oponente faz com as próprias cartas: mão ou lixo para o fundo do deck, tirar um Personagem do campo, embaralhar a mão no deck.
 *  best: quem usou o efeito escolhe (vai a carta mais cara do lixo). */
export type OppDo =
  | { op: 'handBottom'; n: number }
  | { op: 'trashBottom'; n: number; filter?: string; best?: true }
  | { op: 'ownAway'; n: number; to: 'hand' | 'bottom'; active?: true }
  | { op: 'handShuffle' }

/** don: só vale com N DON!! anexados ([DON!! xN] antes do momento). */
/** turn: só vale no seu turno / no turno do oponente ([Your Turn] / [Opponent's Turn] antes do momento). */
export type Segment = { timing: Timing; text: string; actions: Action[]; /** Trechos que o app não faz sozinho. */ manual?: string[]; don?: number; turn?: 'mine' | 'opp'; src?: { uid: string; id: string } }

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
  [/\[On Block\]/, 'onBlock'],
]
const SPLIT = /(?<=^|[.)\]]\s*|\n)(\[(?:On Play|When Attacking|On K\.O\.|Activate: ?Main|Main|Counter|Trigger|End of Your Turn|On Your Opponent's Attack|On Block)\](?:\s*\/\s*\[(?:On Play|When Attacking|On K\.O\.|On Your Opponent's Attack)\])*)/

/** Efeito opcional ("up to", "you may", custo antes de ":", condição "If")? Então o jogador escolhe se usa. */
export const isOptional = (seg: Segment) => /\byou may\b|\bup to\b|:|\bIf\b|\bif\b/.test(seg.text) || seg.actions.some((a) => a.kind === 'donMinus' || a.kind === 'restDon' || a.kind === 'trashHand')
/** Separa o texto em partes por momento ([On Play], [Counter]…). Cada parte vira uma lista de ações. */
export function parseEffect(effect: string | null | undefined, trigger?: string | null): Segment[] {
  const key = trigger ? `${effect ?? ''}\0${trigger}` : (effect ?? '')
  let r = parsed.get(key)
  if (!r) parsed.set(key, (r = readEffect(effect, trigger)))
  return r.slice()
}
/** Textos já lidos (o robô difícil relê as mesmas cartas milhares de vezes). As partes são compartilhadas: não altere. */
const parsed = new Map<string, Segment[]>()
function readEffect(effect: string | null | undefined, trigger?: string | null): Segment[] {
  const out: Segment[] = []
  const add = (timing: Timing, text: string, don?: number, turn?: 'mine' | 'opp') => {
    let t = text.trim()
    if (!t) return
    // Frase contínua depois do efeito ("… [Once Per Turn] When …", "… If X would be removed … instead."): é outra parte.
    if (timing !== 'continuous') {
      const cut = /\.\s+(?=(?:\[(?:Once Per Turn|Your Turn|Opponent's Turn|DON!! x\d+)\] )+(?:When|If|This effect can be activated)\b|If [^.]*? would be [^.]*? instead)/.exec(t)
      if (cut) {
        add('continuous', t.slice(cut.index + 1))
        t = t.slice(0, cut.index + 1)
      }
    }
    const r = readActions(t, timing)
    const manual = timing === 'continuous' ? [] : manualParts(r.text, r.found)
    out.push({ timing, text: t, actions: r.found.map((f) => f.a), ...(manual.length ? { manual } : {}), ...(don ? { don } : {}), ...(turn ? { turn } : {}) })
  }
  if (effect) {
    const parts = effect.split(SPLIT)
    // parts: [antes, tag, texto, tag, texto...]
    // Etiquetas soltas antes do 1º momento ([Your Turn], [DON!! x1]) pertencem a ele, não são efeito contínuo.
    const head = parts.length > 1 ? parts[0].replace(/(?:\[(?:DON!! x\d+|Your Turn|Opponent's Turn|Once Per Turn)\]\s*)+$/, '') : parts[0]
    if (head.trim()) add('continuous', head)
    for (let i = 1; i < parts.length; i += 2) {
      const tag = parts[i]
      let text = parts[i + 1] ?? ''
      // "[DON!! x1]" logo antes do momento: condição dele.
      const dm = /\[DON!! x(\d+)\]\s*(?:\[(?:Your Turn|Opponent's Turn|Once Per Turn)\]\s*)*$/.exec(parts[i - 1] ?? '')
      // "[Your Turn] [On Play]": só dispara no seu turno ("[Opponent's Turn]": só no do oponente).
      const tw = /\[(Your Turn|Opponent's Turn)\]\s*(?:\[(?:DON!! x\d+|Once Per Turn)\]\s*)*$/.exec(parts[i - 1] ?? '')
      const turn = tw ? (tw[1] === 'Your Turn' ? 'mine' : 'opp') : undefined
      // e um "[DON!! x2]" / "[Your Turn]" no fim deste texto pertence ao próximo momento
      if (i + 2 < parts.length) text = text.replace(/(?:\[(?:DON!! x\d+|Your Turn|Opponent's Turn)\]\s*)+$/, '')
      for (const [re, tm] of TAGS) if (re.test(tag)) add(tm, text, dm ? Number(dm[1]) : undefined, turn)
    }
  }
  if (trigger) add('trigger', trigger.replace(/^\[Trigger\]\s*/, ''))
  // "Activate this card's [On Play] effect.": usa as ações daquela parte.
  for (const seg of out) {
    const m = /Activate this card's \[(On Play|Main|When Attacking|Counter|On K\.O\.)\] effect/.exec(seg.text)
    if (!m) continue
    const tm = ({ 'On Play': 'onPlay', Main: 'main', 'When Attacking': 'whenAttacking', Counter: 'counter', 'On K.O.': 'onKO' } as const)[m[1] as 'On Play']
    const src = out.find((x) => x.timing === tm)
    if (src) seg.actions = [...seg.actions, ...src.actions]
  }
  return out
}

const num = (s: string | undefined) => (s ? Number(s) : undefined)
/** Limites do alvo no trecho "with a cost of N or less", "with N power or less", "with N base power or less". */
function lim(w: string | undefined): { maxCost?: number; maxPower?: number; maxBase?: number; minDon?: number } {
  if (!w) return {}
  const o: { maxCost?: number; maxPower?: number; maxBase?: number; minDon?: number } = {}
  const d = /(?:with|that has) (\d+|a) (?:or more )?DON!! cards? given/.exec(w)
  if (d) o.minDon = d[1] === 'a' ? 1 : Number(d[1])
  const c = /(?:base )?cost of (\d+)(?: or less)?/.exec(w) ?? /(\d+) cost\b/.exec(w)
  if (c && !/or more/.test(w.slice(c.index, c.index + c[0].length + 8))) o.maxCost = Number(c[1])
  const b = /(\d+) base power or less|base power of (\d+) or less/.exec(w)
  if (b) o.maxBase = Number(b[1] ?? b[2])
  else {
    const pw = /(\d+) power or less/.exec(w)
    if (pw) o.maxPower = Number(pw[1])
  }
  return o
}

/** Reconhece as ações de uma parte do efeito, na ordem em que aparecem. */
export const parseActions = (t: string, timing: Timing): Action[] => readActions(t, timing).found.map((f) => f.a)

/** Ações com a posição de cada uma no texto (usada para saber o custo, a condição e o alvo de cada frase). */
export function readActions(t: string, timing: Timing): { text: string; found: Found[] } {
  const found: Found[] = []
  // "up to 1 X with A and up to 1 Y with B <verbo>": vira duas frases, uma para cada alvo (Killingham, Mr.4).
  t = t.replace(
    /(\b[Pp]lace )?([Uu]p to \d+ (?:of your opponent's )?Characters? with (?:\[[^\]]*\]|[^.[])*?) and (up to \d+ (?:of your opponent's )?Characters? with (?:\[[^\]]*\]|[^.[])*?) ((?:cannot attack|at the bottom of the owner's deck)(?:\[[^\]]*\]|[^.[])*)\./g,
    (_m, pre: string | undefined, a: string, b: string, verb: string) => `${pre ?? ''}${a} ${verb}. ${pre ?? ''}${pre ? b : b.charAt(0).toUpperCase() + b.slice(1)} ${verb}.`,
  )
  // "This effect can be activated when you only have …": é uma condição.
  t = t.replace(/This effect can be activated when (you [^.]+)\. (\w)/, (_m, c: string, l: string) => `If ${c}, ${l.toLowerCase()}`)
  const text = t
  // Trechos que viram uma ação só e não podem ser lidos de novo pelas outras regras: apaga mantendo as posições.
  const claim = (re: RegExp, f: (m: RegExpExecArray) => Action | Action[]) => {
    const m = re.exec(t)
    if (!m) return
    const l = f(m)
    // Várias ações no mesmo trecho: posições seguidas, para manter a ordem.
    ;(Array.isArray(l) ? l : [l]).forEach((a, i) => found.push({ at: m.index + i, end: m.index + m[0].length, a }))
    t = t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length)
  }
  // ——— Frases de poucas cartas, lidas inteiras ———
  claim(/Select up to 2 of your opponent's Characters, and give 1 Character [−-](\d+) power and the other [−-](\d+) power until the end of your opponent's next turn/, (m) => [m[1], m[2]].map((v) => ({ kind: 'target', op: 'power', who: 'opp', n: 1, value: -Number(v), long: true, sel: 'Characters' })))
  claim(/Give up to 1 each of your opponent's Leader and Character cards [−-](\d+) power/, (m) => ['Leader', 'Characters'].map((sel) => ({ kind: 'target', op: 'power', who: 'opp', n: 1, value: -Number(m[1]), sel, ...(sel === 'Leader' ? { leader: true } : {}) })))
  claim(/select your opponent's rested Leader and up to 1 Character card\. The selected cards will not become active in your opponent's next Refresh Phase/, () => ['rested Leader', 'Characters'].map((sel) => ({ kind: 'target', op: 'label', who: 'opp', n: 1, label: 'Não desvira', sel, ...(sel !== 'Characters' ? { leader: true } : {}) })))
  claim(/select all of your opponent's Characters on their field\. Until the end of your opponent's next turn, none of the selected Characters can attack unless your opponent trashes 2 cards from their hand whenever they attack/, () => ({ kind: 'target', op: 'label', who: 'opp', n: 5, all: true, label: 'Só ataca descartando 2 da mão', long: true, sel: 'Characters' }))
  claim(/K\.O\. up to 1 of your opponent's Characters with a cost of 4 or less\. (If you have a Character with a cost of 8 or more), you may select your opponent's Character with a cost of 6 or less instead/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 1, maxCost: 4, sel: 'Characters with a cost of 4 or less', better: { cond: m[1].slice(3), sel: 'Characters with a cost of 6 or less', maxCost: 6 } }))
  claim(/Choose up to 1 of your opponent's Characters with a cost of 4 or less and K\.O\. it\. (If you have 15 or more cards in your trash), choose up to 1 of your opponent's Characters with a cost of 6 or less instead of a Character with a cost of 4 or less/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 1, maxCost: 4, sel: 'Characters with a cost of 4 or less', better: { cond: m[1].slice(3), sel: 'Characters with a cost of 6 or less', maxCost: 6 } }))
  claim(/K\.O\. any number of your ((?:\{[^}]+\} type )?Characters(?: with [^.]*?)?)\. Your Leader gains an additional \+(\d+) power during this turn for every Character K\.O\.'d/, (m) => ({ kind: 'target', op: 'ko', who: 'mine', n: 5, sel: m[1], gain: { value: Number(m[2]), who: 'leader' } }))
  claim(/return any number of Characters on your field to the owner's hand\. Up to 1 of your Leader or Character cards gains \+(\d+) power during this battle for every returned Character/, (m) => ({ kind: 'target', op: 'bounce', who: 'mine', n: 5, sel: 'Characters', gain: { value: Number(m[1]), who: 'any' } }))
  claim(/place any number of (Character cards with a cost of \d+ or more) from your trash at the bottom of your deck in any order\. This Character gains \+(\d+) power during this turn for every (\d+) cards placed at the bottom of your deck/, (m) => ({ kind: 'trashToDeck', n: 99, upTo: true, filter: m[1], gain: { value: Number(m[2]), every: Number(m[3]), who: 'self' } }))
  claim(/[Tt]rash any number of (cards) from your hand\. This Character gains \+(\d+) power during this battle for every card trashed/, (m) => ({ kind: 'trashForPower', filter: m[1], per: Number(m[2]), self: true }))
  claim(/you may rest any number of your DON!! cards\. For every DON!! card rested this way, this Leader or up to 1 of your (\{[^}]+\} type Characters) gains \+(\d+) power during this battle/, (m) => ({
    kind: 'choose',
    opts: [1, 2, 3, 4, 5].map((k) => ({ label: `Descansar ${k} DON!!: +${k * Number(m[2])} nesta batalha`, actions: [{ kind: 'restDon', n: k, pay: true }, { kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, value: k * Number(m[2]), sel: `Leader or ${m[1]}`, need: [0] }] })),
  }))
  claim(/trash up to (\d+) cards from your hand\. Trash the same number of cards from the top of your deck as you did from your hand/, (m) => ({ kind: 'trashHand', n: Number(m[1]), upTo: true, mill: true }))
  claim(/Draw a card for each of your ((?:\{[^}]+\} type )?Characters)\. Then, trash the same number of cards from your hand/, (m) => ({ kind: 'drawPer', filter: m[1], trash: true }))
  claim(/draw cards so that you have (\d+) cards in your hand/, (m) => ({ kind: 'draw', n: 0, to: Number(m[1]) }))
  claim(/draw up to (\d+) cards/, (m) => ({ kind: 'draw', n: Number(m[1]) }))
  claim(/Select up to 1 ((?:\{[^}]+\} type )?card with a cost of \d+ or less) from your hand and play it or add it to the top of your Life cards face-up/, (m) => ({ kind: 'choose', opts: [{ label: 'Jogar a carta da mão', actions: [{ kind: 'play', from: 'hand', n: 1, filter: m[1] }] }, { label: 'Pôr a carta da mão no topo da vida, virada para cima', actions: [{ kind: 'handToLife', n: 1, filter: m[1], up: true }] }] }))
  claim(/reveal up to 2 ((?:\{[^}]+\} type )?Character cards with a cost of (\d+) or less(?: other than \[[^\]]+\])?) from your hand\. Play 1 of the revealed cards and play the other card rested if it has a cost of (\d+) or less/, (m) => [
    { kind: 'play', from: 'hand', n: 1, maxCost: Number(m[2]), filter: m[1] },
    { kind: 'play', from: 'hand', n: 1, maxCost: Number(m[3]), filter: m[1], rested: true },
  ])
  claim(/[Gg]ive your Leader and 1 Character up to (\d+) rested DON!! cards each/, (m) => ({ kind: 'giveDon', n: 2, each: true, per: Number(m[1]) }))
  claim(/your opponent plays up to 1 Character card with a cost of (\d+) or less from their hand/, (m) => ({ kind: 'oppAsk', text: `Você pode jogar 1 Personagem de custo ${m[1]} ou menos da sua mão` }))
  claim(/your opponent may add 1 DON!! card from their DON!! deck[^.]*/, () => ({ kind: 'oppAsk', text: 'Você pode adicionar 1 DON!! do seu deck de DON!!' }))
  claim(/you may place up to 1 card from your opponent's trash at the bottom of their deck/, () => ({ kind: 'oppAsk', text: 'Coloque 1 carta do seu lixo (o oponente escolhe) no fundo do seu deck', do: { op: 'trashBottom', n: 1, best: true } }))
  claim(/place up to 1 card from your opponent's Life area at the bottom of the owner's deck/, () => ({ kind: 'oppAsk', text: 'Se a carta que você mostrou for um Evento, coloque 1 carta da sua vida no fundo do seu deck' }))
  claim(/Look at 1 card from the top of your opponent's deck/, () => ({ kind: 'oppAsk', text: 'Mostre ao oponente a carta do topo do seu deck e devolva para o topo' }))
  claim(/Choose a cost and reveal 1 card from the top of your opponent's deck/, () => ({ kind: 'oppAsk', text: 'O oponente fala um custo: revele a carta do topo do seu deck' }))
  // "Your opponent may X. If they do not, Y."
  const mayOpp = (re: RegExp, did: (m: RegExpExecArray) => { label: string; a: Action }) =>
    claim(new RegExp(`${re.source}\\. If they do not, (.+?)\\.?$`), (m) => {
      const x = did(m)
      const r = readActions(m[m.length - 1].replace(/^./, (c) => c.toUpperCase()) + '.', timing)
      return { kind: 'choose', opp: true, opts: [{ label: x.label, actions: [x.a] }, { label: 'O oponente não quis', actions: r.found.map((f) => f.a) }] }
    })
  mayOpp(/Your opponent may trash 1 card from the top of their Life cards/, () => ({ label: 'O oponente manda 1 vida dele para o lixo', a: { kind: 'oppLifeTrash' } }))
  mayOpp(/Your opponent may return 1 of their active DON!! cards to their DON!! deck/, () => ({ label: 'O oponente devolve 1 DON!! dele', a: { kind: 'oppDon', op: 'return', n: 1 } }))
  mayOpp(/Your opponent may trash (\d+) cards from their hand/, (m) => ({ label: `O oponente descarta ${m[1]} da mão`, a: { kind: 'oppTrashHand', n: Number(m[1]) } }))
  // Mudar o alvo do ataque.
  claim(/[Ss]elect (?:1 of )?your (Characters|Leader or 1 of your \{[^}]+\} type Characters|\{[^}]+\} type Characters)\. Change the attack target to the selected (?:Character|card)/, (m) => ({ kind: 'retarget', sel: m[1].replace(/ 1 of your/, '') }))
  claim(/[Cc]hange the target of that attack to this Leader or to one of your (\{[^}]+\} type Character cards)/, (m) => ({ kind: 'retarget', sel: `Leader or ${m[1]}` }))
  claim(/make this Character the new target of the attack/, () => ({ kind: 'retarget', sel: 'this Character' }))
  // Poder base.
  claim(/Your Leader and this Character's base power becomes (\d+)/, (m) => [{ kind: 'leaderBase', value: Number(m[1]) }, { kind: 'selfPower', value: Number(m[1]), base: true }])
  claim(/This Character's base power becomes the same as the power of your opponent's attacking Leader or Character/, () => ({ kind: 'copyPower', leader: true }))
  claim(/your \{[^}]+\} type Leader's base power becomes (\d+)( until the end of your opponent's next)?/, (m) => ({ kind: 'leaderBase', value: Number(m[1]), ...(m[2] ? { long: true } : {}) }))
  claim(/all of your (\[[^\]]+\] and \{[^}]+\} type Characters|\[[^\]]+\] Characters) gain \+(\d+) power( until the end of your opponent's next)?/, (m) => ({ kind: 'powerAll', value: Number(m[2]), filter: m[1].replace(' and ', ' or '), ...(m[3] ? { long: true } : {}) }))
  claim(/this Character gains \+(\d+) cost( until the end of your opponent's next)?/, (m) => ({ kind: 'selfCost', value: Number(m[1]), ...(m[2] ? { long: true } : {}) }))
  // Cartas para a vida.
  claim(/[Aa]dd up to (\d+) (.{0,60}?cards?(?: with a cost of \d+(?: or less)?)?) from your (hand or )?trash to the top of your Life cards( face-up)?/, (m) => ({ kind: 'trashToLife', n: Number(m[1]), filter: m[2], ...(m[3] ? { hand: true } : {}), ...(m[4] ? { up: true } : {}) }))
  claim(/Reveal up to 1 ((?:\{[^}]+\} type )?Character card) from your hand and add it to the top of your Life cards face-down/, (m) => ({ kind: 'handToLife', n: 1, filter: m[1] }))
  claim(/look at all your Life cards and place them back in your Life area in any order/i, () => ({ kind: 'lifeLook', all: true }))
  claim(/you take 1 damage/, () => ({ kind: 'lifeToHand', n: 1 }))
  claim(/Trash up to 1 of your opponent's Life cards/, () => ({ kind: 'oppLifeTrash' }))
  claim(/Place 1 of your opponent's (Characters with a cost of \d+ or less) at the top or bottom of your opponent's Life cards face-up/, (m) => ({ kind: 'target', op: 'toLife', who: 'opp', n: 1, up: true, exact: true, sel: m[1] }))
  // Lixo, deck e DON!!.
  claim(/[Yy]ou may return (\d+) cards from your trash to your deck and shuffle it/, (m) => ({ kind: 'trashToDeck', n: Number(m[1]), shuffle: true }))
  claim(/[Yy]ou may return (\d+) total of your currently given DON!! cards to your cost area rested/, (m) => ({ kind: 'ungiveDon', n: Number(m[1]) }))
  claim(/Give up to (\d+) of your currently given DON!! cards to 1 of your ((?:\{[^}]+\} type )?Characters)/, (m) => ({ kind: 'moveDon', n: Number(m[1]), filter: m[2] }))
  claim(/activate the \[Main\] effect of up to 1 (Event card(?: with a cost of \d+ or less)?) in your trash/, (m) => ({ kind: 'activateEvent', filter: m[1], from: 'trash' }))
  claim(/[Yy]ou may play 1 (\[[^\]]+\]) from your hand(?=:)/, (m) => ({ kind: 'play', from: 'hand', n: 1, filter: m[1] }))
  claim(/reveal 1 card from the top of your deck, play up to 1 (Character card with a cost of \d+), and place the rest at the top or bottom of your deck/, (m) => ({ kind: 'look', n: 1, take: 1, filter: m[1], rest: 'manual', to: 'play' }))
  claim(/[Rr]eveal 1 card from the top of your deck\. If that card is an? ((?:\{[^}]+\} type Character card|\[[^\]]+\])) with a cost of (\d+)( or less)?, you may play that card( rested)?/, (m) => ({ kind: 'revealPlay', filter: m[3] ? m[1] : `${m[1]} with a cost of ${m[2]}`, maxCost: Number(m[2]), ...(m[4] ? { rested: true } : {}) }))
  // Personagens meus.
  claim(/(?<=[Yy]ou may )rest 1 of your (Characters with a cost of \d+ or more)(?=\.)/, (m) => ({ kind: 'target', op: 'rest', who: 'mine', n: 1, exact: true, sel: `active ${m[1]}` }))
  claim(/(?<=Then, )K\.O\. 1 of your ((?:\{[^}]+\} type )?Characters)(?=\.|$)/, (m) => ({ kind: 'target', op: 'ko', who: 'mine', n: 1, exact: true, sel: m[1] }))
  claim(/return 1 of your Characters to the owner's hand/, () => ({ kind: 'target', op: 'bounce', who: 'mine', n: 1, exact: true, sel: 'Characters' }))
  claim(/Up to a total of (\d+) of your Leader and Character cards gain \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: Number(m[1]), leader: true, value: Number(m[2]), sel: 'Leader or Character' }))
  claim(/Your ((?:\{[^}]+\} or )+\{[^}]+\} type Leader) gains \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, value: Number(m[2]), sel: m[1] }))
  claim(/Up to (\d+) (\{[^}]+\} type Leader or Character card) on your field gains \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: Number(m[1]), leader: true, value: Number(m[3]), sel: m[2] }))
  claim(/[Nn]one of your Characters can be K\.O\.'d by effects until the start of your next turn/, () => ({ kind: 'target', op: 'label', who: 'mine', n: 5, all: true, label: IMMUNE_KO, sel: 'Characters' }))
  claim(/Select up to 1 of your (.+?)\. (?:Your opponent cannot activate \[Blocker\] if that Leader or Character attacks during this turn|If the selected Character attacks during this turn, your opponent cannot activate \[Blocker\])/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 1, label: 'Unblockable', sel: m[1], ...(/Leader/.test(m[1]) ? { leader: true } : {}) }))
  claim(/This Character can also attack your opponent's active Characters during this turn/, () => ({ kind: 'selfLabel', label: 'Ataca ativos' }))
  claim(/trash 1 of your \{FILM\} type Characters at the end of this turn/, () => ({ kind: 'leaderLabel', label: EOT_FILM }))
  claim(/at the end of this turn, return DON!! cards from your field to your DON!! deck until you have the same number of DON!! cards on your field as your opponent/, () => ({ kind: 'leaderLabel', label: EOT_DON }))
  claim(/[Ss]et up to ([1-5]) of your DON!! cards as active at the end of this turn/, (m) => ({ kind: 'leaderLabel', label: eotDonActive(Number(m[1])) }))
  claim(/add up to 1 DON!! card from your DON!! deck and set it as active at the end of this turn/, () => ({ kind: 'leaderLabel', label: EOT_ADD }))
  claim(/set all of your \{FILM\} type Characters as active at the end of this turn/, () => ({ kind: 'leaderLabel', label: EOT_FILM_ACTIVE }))
  claim(/[Ss]et this Character as active at the end of this turn/, () => ({ kind: 'selfLabel', label: EOT_ACTIVE }))
  claim(/[Tt]rash this Character at the end of this turn/, () => ({ kind: 'selfLabel', label: EOT_TRASH }))
  claim(/place the 1 Character played by this effect at the bottom of the owner's deck at the end of this turn/, () => ({ kind: 'target', op: 'label', who: 'mine', n: 1, label: EOT_BOTTOM, same: true }))
  claim(/The Character played with this effect gains \[Rush\] during this turn/, () => ({ kind: 'target', op: 'label', who: 'mine', n: 1, label: 'Rush', same: true }))
  claim(/(?<=\. )It gains \+(\d+) power during this turn/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, value: Number(m[1]), same: true }))
  claim(/[Tt]he selected Character will not become active in your next Refresh Phase/, () => ({ kind: 'target', op: 'label', who: 'mine', n: 1, label: 'Não desvira', same: true }))
  claim(/If that card is a Character, that Character cannot be K\.O\.'d during this turn/, () => ({ kind: 'target', op: 'label', who: 'mine', n: 1, label: IMMUNE_KO, same: true }))
  claim(/(?<=Set|set) your (?:Leader and all of your Characters) as active/, () => [{ kind: 'setActive', who: 'leader' }, { kind: 'target', op: 'active', who: 'mine', n: 5, all: true, sel: 'Characters' }])
  claim(/[Ss]et your (?:\{[^}]+\} type Leader|Leader \[[^\]]+\]) as active/, () => ({ kind: 'setActive', who: 'leader' }))
  // Personagens do oponente (ou de qualquer lado).
  claim(/(?<=\. Then, )if that Character has (\d+) power or less, K\.O\. it/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 1, maxPower: Number(m[1]), sel: `Characters with ${m[1]} power or less`, same: true }))
  claim(/(?<= and )give that card [−-](\d+) power during this turn/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: 1, leader: true, value: -Number(m[1]), same: true }))
  claim(/K\.O\. all (Characters(?: with a cost of \d+ or less| other than this Character))/, (m) => ({ kind: 'target', op: 'ko', who: 'any', n: 10, all: true, sel: m[1] }))
  claim(/[Pp]lace all of your opponent's (Characters with a base cost of \d+) at the bottom of the owner's deck[^.]*/, (m) => ({ kind: 'target', op: 'bottom', who: 'opp', n: 5, all: true, sel: m[1] }))
  claim(/return up to 1 (active Character with a cost of \d+ or less|Character with \d+ base power) to the owner's hand/, (m) => ({ kind: 'target', op: 'bounce', who: 'any', n: 1, sel: m[1] }))
  claim(/Rest 1 of your opponent's (Characters with a cost of \d+ or less)/, (m) => ({ kind: 'target', op: 'rest', who: 'opp', n: 1, exact: true, sel: m[1] }))
  claim(/K\.O\. up to 1 of your opponent's (Stages(?: with a cost of \d+(?: or less)?)?)/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 1, sel: m[1] }))
  claim(/Negate the effects of up to 1 of your opponent's (Characters with a cost of \d+ or less) during this turn/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: 1, label: NEGATED, sel: m[1] }))
  claim(/up to 1 of your opponent's (Characters with a cost of 0) will not become active in the next Refresh Phase/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: 1, label: 'Não desvira', sel: m[1] }))
  claim(/(All|[Uu]p to 1) of your opponent's (Characters with a cost of 0|Characters with \d+ power or less) cannot activate \[Blocker\] during this turn/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: m[1] === 'All' ? 5 : 1, ...(m[1] === 'All' ? { all: true } : {}), label: NO_BLOCK, sel: m[2] }))
  // [Trigger]: a carta vem para a mão.
  if (timing === 'trigger') claim(/add this card to your hand/, () => ({ kind: 'selfBounce' }))
  claim(/this Leader cannot attack your opponent's Characters with a base cost of (\d+) or less during this turn/, (m) => ({ kind: 'leaderLabel', label: `Não ataca Personagens de custo base ≤ ${m[1]}` }))
  claim(/[Yy]our opponent chooses one: • [Dd]raw (\d+) cards?\. • [Yy]our opponent trashes (\d+) cards? from their hand\.?/, (m) => ({ kind: 'oppChoice', draw: Number(m[1]), trash: Number(m[2]) }))
  claim(/Select 2 of your ((?:\{[^}]+\}|[^.{])*?)Characters\. Swap the base power of the selected Characters with each other[^.]*\./, (m) => ({ kind: 'swapBase', filter: m[1].trim() }))
  claim(/Select your Leader and 1 Character\. Swap the base power of the selected cards with each other[^.]*\./, () => ({ kind: 'swapBase', leader: true, battle: true }))
  claim(/Select up to 1 of your opponent's Characters\. This Character's base power becomes the same as the selected Character's power[^.]*\./, () => ({ kind: 'copyPower' }))
  claim(/Place all of your Characters except this Character at the bottom of your deck[^.]*\./, () => ({ kind: 'bottomAllMine' }))
  claim(/take an extra turn after this one\.?/, () => ({ kind: 'extraTurn' }))
  claim(/[Yy]our opponent's \[On Play\] effects are negated until the end of your opponent's next turn\.?/, () => ({ kind: 'negOppOnPlay' }))
  claim(/(?:Then, i|I)f you do not have (\d+) Characters with a cost of (\d+) or more, place this Character at the bottom of the owner's deck\.?/, (m) => ({ kind: 'selfBottomUnless', n: Number(m[1]), minCost: Number(m[2]) }))
  claim(/[Aa]ctivate up to 1 ((?:\{[^}]+\} type )?Event(?: with a base cost of \d+ or less)?) from your hand\.?/, (m) => ({ kind: 'activateEvent', filter: m[1] }))
  claim(/Look at up to 1 card from the top of your or your opponent's Life cards,? and place it at the top or bottom of the Life cards\.?/, () => ({ kind: 'lifeLook', all: false, either: true }))
  claim(/Look at all of your Life cards and place them back in your Life area in any order\.?/, () => ({ kind: 'lifeLook', all: true }))
  claim(/[Ll]ook at all your Life cards; place 1 (?:card )?at the top of your deck and place the rest back in your Life area in any order\.?/, () => ({ kind: 'lifeLook', all: true, toDeck: true }))
  claim(/[Yy]our opponent chooses one: - Trash 1 card from the top of your opponent's Life cards\. - Add 1 card from the top of your deck to the top of your Life cards\.?/, () => ({
    kind: 'oppAsk',
    text: 'Escolha uma: mandar 1 carta do topo da SUA vida para o lixo, OU deixar o oponente pôr 1 carta do topo do deck dele na vida dele',
  }))
  claim(/[Yy]our opponent chooses one: - (.+?)\. - (.+?)\.(?=\s|$)/, (m) => ({ kind: 'oppAsk', text: `Escolha uma opção do efeito: "${m[1]}" ou "${m[2]}"` }))
  claim(/reveal up to 1 card with (a type including "[^"]+"(?: other than \[[^\]]+\])?) from your hand\. Activate the \[Trigger\] effect of the revealed card\.?/, (m) => ({ kind: 'triggerFromHand', filter: m[1] }))
  claim(/[Yy]ou may trash all of your Life cards/, () => ({ kind: 'trashAllLife' }))
  claim(/\btrash all Characters\b/, () => ({ kind: 'trashAllChars' }))
  claim(/play up to a total of (\d+) ((?:\{[^}]+\} type )?Character cards) with different card names from your deck or trash\. Then, shuffle your deck\.?/, (m) => ({ kind: 'playMulti', n: Number(m[1]), filter: m[2] }))
  claim(/place (\d+) cards? from your trash at the bottom of your deck(?: in any order)?/, (m) => ({ kind: 'trashToDeck', n: Number(m[1]) }))
  // Deck do Krieg: DON!! do oponente para os Personagens dele.
  claim(/[Gg]ive (?:up to )?(\d+) (?:of your opponent's (rested )?DON!! cards?|DON!! cards? from your opponent's cost area) to 1 of your opponent's Characters/, (m) => ({ kind: 'oppGiveDon', n: Number(m[1]), ...(m[2] ? { rested: true } : {}) }))
  claim(/[Gg]ive up to (\d+) DON!! cards? from its owner's cost area to its owner's Leader or 1 of their Characters/, (m) => ({ kind: 'giveDon', n: Number(m[1]) }))
  claim(/Change the target of the attack to your \[([^\]]+)\] with (\d+) base power or more/, (m) => ({ kind: 'redirect', name: m[1], minBase: Number(m[2]) }))
  // "give −1000 power during this turn to up to 1 of your opponent's Characters with a DON!! card given" (ordem invertida).
  claim(/give [−-](\d+) power during this turn to up to (\d+) of your opponent's Characters((?: with [^.]*?)?)(?=\.|$)/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: Number(m[2]), value: -Number(m[1]), filter: m[3], ...lim(m[3]) }))
  // "at the end of this turn, up to 1 rested Character with 3 or more DON!! cards given will not become active…" (Kuro): vale já, para os descansados.
  claim(/up to (\d+) rested Characters? (with (?:\d+|a) (?:or more )?DON!! cards? given) will not become active in your opponent's next Refresh Phase/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), rested: true, label: 'Não desvira', filter: m[2], ...lim(m[2]) }))
  claim(/(?:Return all cards in your hand to your deck and shuffle your deck|[Yy]ou may place all cards in your hand at the bottom of your deck(?: in any order)?)\.(?: If you do,| Then,) draw cards equal to the number (?:you returned to|you placed at the bottom of) your deck\.?/, (m) => ({ kind: 'handReshuffle', bottom: /bottom/.test(m[0]) }))
  // Proteções até o fim do próximo turno do oponente (etiqueta conferida ao escolher alvo de K.O.).
  claim(/[Yy]ou may rest (\d+) of your Characters:/, (m) => ({ kind: 'target', op: 'rest', who: 'mine', n: Number(m[1]) }))
  claim(/[Nn]one of your ((?:\{[^}]+\} (?:or \{[^}]+\} )?type )?)Characters can be K\.O\.'d by (?:your opponent's )?effects until the end of your opponent's next turn\.?/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 5, all: true, label: IMMUNE_KO, ...(m[1].trim() ? { filter: m[1].trim() } : {}) }))
  claim(/All of your Characters with (\d+) base power or less cannot be K\.O\.'d by your opponent's effects until the end of your opponent's next turn\.?/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 5, all: true, label: IMMUNE_KO, maxBase: Number(m[1]) }))
  // Anular efeitos do oponente neste turno.
  claim(/Negate the effects of your opponent's Leader and all of their Characters during this turn\.?/, () => ({ kind: 'target', op: 'label', who: 'opp', n: 6, all: true, leader: true, label: NEGATED }))
  claim(/Negate the effect of up to 1 of each of your opponent's Leader and Character cards during this turn\.?/, () => ({ kind: 'target', op: 'label', who: 'opp', n: 2, leader: true, label: NEGATED }))
  // Limpezas de campo.
  claim(/K\.O\. all rested Characters with a cost of (\d+) or less\.?/, (m) => ({ kind: 'target', op: 'ko', who: 'any', n: 10, all: true, rested: true, maxCost: Number(m[1]) }))
  claim(/Then, trash this Stage\.?/, () => ({ kind: 'trashSelf' }))
  // "Reveal 1 card from the top of your deck. If the revealed card / that card …": revela de verdade e a condição olha a carta.
  claim(/[Rr]eveal 1 card from the top of your deck(?: and place it at the top or bottom of your deck)?\.(?= If (?:that|the revealed) card(?![^.]*play that card))/, (m) => ({
    kind: 'revealTop',
    ...(/top or bottom/.test(m[0]) ? { place: 'choose' as const } : /Then, place the revealed card at the bottom of your deck/.test(text) ? { place: 'bottom' as const } : {}),
  }))
  claim(/Then, place the revealed card at the bottom of your deck\.?/, () => [])
  claim(/Place all Characters with a cost of (\d+) or less at the bottom of the owner's deck\.?/, (m) => ({ kind: 'target', op: 'bottom', who: 'any', n: 10, all: true, maxCost: Number(m[1]) }))
  claim(/Then, you and your opponent trash cards from your hands until you each have (\d+) cards in your hands\.?/, (m) => ({ kind: 'trimHand', to: Number(m[1]), both: true }))
  // Avisos que só valem como lembrete na tela.
  claim(/(?:If [^,]+, )?you cannot add Life cards to your hand using your own effects during this turn\.?/, () => ({ kind: 'selfLabel', label: 'Sem vida para a mão neste turno' }))
  // Escolha uma opção: cada opção é lida como um efeito à parte.
  claim(/[Cc]hooses? one: ?• .+ • .+$/, (m) => ({
    kind: 'choose',
    ...(/^.hooses/.test(m[0]) ? { opp: true } : {}),
    opts: m[0]
      .split('•')
      .slice(1)
      .map((o) => {
        const r = readActions(o.trim(), timing)
        const manual = manualParts(r.text, r.found)
        return { label: o.trim(), actions: r.found.map((f) => f.a), ...(manual.length ? { manual } : {}) }
      }),
  }))
  claim(/Look at all of your opponent's Life cards and place them back in their Life area in any order\.?/, () => ({ kind: 'oppAsk', text: 'Mostre todas as suas cartas de vida ao oponente e recoloque na ordem que ele disser' }))
  claim(/[Tt]urn all of your Life cards face-down\.?/, () => ({ kind: 'lifeFlip', up: false, all: true }))
  claim(/[Tt]he next time you play (?:a )?((?:\{[^}]+\} type )?Character card|\[[^\]]+\]) with a cost of (\d+) or more from your hand during this turn, the cost will be reduced by (\d+)\.?/, (m) => ({ kind: 'discountNext', filter: m[1], minCost: Number(m[2]), n: Number(m[3]) }))
  claim(/Set the cost of up to (\d+) of your opponent's Characters with no base effect to 0 during this turn\.?/, (m) => ({ kind: 'target', op: 'cost', who: 'opp', n: Number(m[1]), value: -99, noEffect: true }))
  claim(/You may trash 1 (\[[^\]]+\]) from your hand and place 1 Character with a cost of (\d+) or less at the bottom of the owner's deck: Play 1 (\[[^\]]+\]) from your trash\.?/, (m) => ({ kind: 'choose', opts: [{ label: `Descartar 1 ${m[1]} da mão, mandar 1 Personagem de custo ${m[2]} ou menos para o fundo do deck e jogar 1 ${m[3]} do lixo`, actions: [{ kind: 'trashHand', n: 1, filter: m[1] }, { kind: 'target', op: 'bottom', who: 'any', n: 1, maxCost: Number(m[2]) }, { kind: 'play', from: 'trash', n: 1, filter: m[3] }] }] }))
  claim(/Activate this card's \[Main\] effect\.?/, () => ({ kind: 'mainEffect' }))
  claim(/You may trash any number of ((?:\{[^}]+\} type )?cards) from your hand\. Your Leader or 1 of your Characters gains \+(\d+) power during this battle for every card trashed\.?/, (m) => ({ kind: 'trashForPower', filter: m[1], per: Number(m[2]) }))
  claim(/Choose up to 1 Character card with a cost of (\d+) or less and up to 1 Character card with a cost of (\d+) or less from your trash\. Play 1 card and play the other card rested\.?/, (m) => ({ kind: 'choose', opts: [{ label: `Jogar do lixo 1 Personagem de custo ${m[1]} ou menos (ativo) e 1 de custo ${m[2]} ou menos (descansado)`, actions: [{ kind: 'play', from: 'trash', n: 1, maxCost: Number(m[1]), filter: 'Character card' }, { kind: 'play', from: 'trash', n: 1, maxCost: Number(m[2]), filter: 'Character card', rested: true }] }, { label: `Jogar do lixo 1 Personagem de custo ${m[2]} ou menos (ativo) e 1 de custo ${m[1]} ou menos (descansado)`, actions: [{ kind: 'play', from: 'trash', n: 1, maxCost: Number(m[2]), filter: 'Character card' }, { kind: 'play', from: 'trash', n: 1, maxCost: Number(m[1]), filter: 'Character card', rested: true }] }] }))
  claim(/Give up to (\d+) total of your currently given DON!! cards to 1 of your Characters\.?/, (m) => ({ kind: 'moveDon', n: Number(m[1]) }))
  claim(/reveal 1 card from the top of your deck\. If that card is a (Character card with a type including "[^"]+") and a cost of (\d+) or less, you may play that card\.(?: If you do, that Character gains \[Rush\] during this turn\.)?/, (m) => ({ kind: 'revealPlay', filter: m[1], maxCost: Number(m[2]), rush: /\[Rush\]/.test(m[0]) }))
  claim(/Select 2 of your opponent's Characters with (\d+) base power or less\. Swap the base power of the selected Characters with each other during this turn\.?/, (m) => ({ kind: 'swapBase', opp: true, maxBase: Number(m[1]) }))
  claim(/Select up to 1 of your opponent's rested Characters\. If the chosen Character has a cost equal to the number of DON!! cards given to it, K\.O\. it\.?/, () => ({ kind: 'target', op: 'ko', who: 'opp', n: 1, rested: true, costEqDon: true }))
  claim(/all of your (\[[^\]]+\]) cards' base power becomes (\d+) during this turn\.?/, (m) => ({ kind: 'setBaseAll', value: Number(m[2]), filter: m[1] }))
  claim(/Trash all your face-up Life cards\.?/, () => ({ kind: 'trashLifePick' }))
  claim(/[Tt]rash cards from your hand until you have (\d+) cards in your hand\.?/, (m) => ({ kind: 'trimHand', to: Number(m[1]) }))
  claim(/Reveal up to 1 ((?:\[[^\]]+\]|[^.[])*?) from your deck and add it to your hand\. Then, shuffle your deck\.?/, (m) => ({ kind: 'tutor', filter: m[1] }))
  claim(/Reveal up to (\d+) (Character card with [^.]*?) from your hand and add it to the top of your Life cards(?: face-(?:up|down))?/, (m) => ({ kind: 'handToLife', n: Number(m[1]), filter: m[2], ...(/face-up/.test(m[0]) ? { up: true } : {}) }))
  claim(/Give your Leader and 1 Character up to 1 rested DON!! card each\.?/, () => ({ kind: 'giveDon', n: 2, each: true }))
  claim(/Set all of your DON!! cards as active\.?/, () => ({ kind: 'donActive', n: 10 }))
  claim(/Set this Character or up to 1 of your DON!! cards as active\.?/, () => ({ kind: 'setActive', who: 'self' }))
  claim(/set your (?:\{[^}]+\} type )?Leader as active\.?/, () => ({ kind: 'setActive', who: 'leader' }))
  claim(/set up to (\d+) ((?:\{[^}]+\} type )?Character(?: with [^.]*?)?) as active\.?/, (m) => ({ kind: 'target', op: 'active', who: 'mine', n: Number(m[1]), filter: m[2], ...lim(m[2]) }))
  claim(/Choose up to (\d+) of your opponent's Characters with a cost of (\d+) or less and K\.O\. it\.?/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: Number(m[1]), maxCost: Number(m[2]) }))
  claim(/return up to (\d+) of your ((?:\{[^}]+\} (?:or \{[^}]+\} )?type )?Characters?(?: with [^.]*?)?) to the owner's hand/, (m) => ({ kind: 'target', op: 'bounce', who: 'mine', n: Number(m[1]), filter: m[2], ...lim(m[2]) }))
  claim(/return up to (\d+) Characters? (with a cost of \d+ or less(?: other than this Character)?) to the owner's hand/, (m) => ({ kind: 'target', op: 'bounce', who: 'any', n: Number(m[1]), filter: m[2], ...lim(m[2]) }))
  claim(/Return all of your ((?:\[[^\]]+\](?: and | or )?)+) Characters to the owner's hand\.?/, (m) => ({ kind: 'target', op: 'bounce', who: 'mine', n: 5, all: true, filter: m[1] }))
  claim(/(Your Leader and )?[Aa]ll of your ((?:\{[^}]+\}(?: or \{[^}]+\})? type |Characters with a type including "[^"]+" )?)(Leader and Character cards|Characters)( with a type including "[^"]+")? gain \+(\d+) power/, (m) => ({ kind: 'powerAll', value: Number(m[5]), filter: (m[2] + (m[4] ?? '')).trim(), ...(m[1] || /Leader/.test(m[3]) ? { leader: true } : {}) }))
  claim(/[Yy]our opponent chooses 1 card from your hand; trash that card\.?/, () => ({ kind: 'trashHand', n: 1 }))
  // Custos com escolha e restrições (antes das regras gerais).
  claim(/You may trash 1 of your ((?:\{[^}]+\} type )?Characters) or 1 card from your hand(?=:)/, (m) => ({ kind: 'choose', opts: [{ label: `Mandar 1 dos seus ${m[1]} para o lixo`, actions: [{ kind: 'target', op: 'trash', who: 'mine', n: 1, exact: true, sel: m[1] }] }, { label: 'Descartar 1 da mão', actions: [{ kind: 'trashHand', n: 1 }] }] }))
  claim(/You may rest your (<[A-Za-z]+> attribute )?Leader or 1 of your (Stage cards|DON!! cards)(?=:)/, (m) => ({ kind: 'choose', opts: [{ label: 'Descansar o Líder', actions: [{ kind: 'target', op: 'rest', who: 'mine', leader: true, n: 1, exact: true, sel: `active ${m[1] ?? ''}Leader` }] }, m[2] === 'Stage cards' ? { label: 'Descansar o Estágio', actions: [{ kind: 'target', op: 'rest', who: 'mine', n: 1, exact: true, sel: 'active Stage' }] } : { label: 'Descansar 1 DON!!', actions: [{ kind: 'restDon', n: 1 }] }] }))
  claim(/[Tt]rash any number of (.+?) from your hand\.? (This Leader|Your Leader or \d+ of your Characters) gains \+(\d+) power during this battle for every card trashed\.?/, (m) => ({ kind: 'trashForPower', filter: m[1], per: Number(m[3]), ...(m[2] === 'This Leader' ? { self: true } : {}) }))
  claim(/[Rr]eveal up to 1 card from the top of your Life cards\. This Character gains \+(\d+) power during this turn per 1 cost on the revealed card\.?/, (m) => ({ kind: 'powerByLife', per: Number(m[1]) }))
  claim(/Reveal 1 card from the top of your Life cards\. If that card is an? (.+?), you may play that card(?=\.)/, (m) => ({ kind: 'lifePlay', filter: m[1] }))
  claim(/you win the game/, () => ({ kind: 'winGame' }))
  claim(/trash 1 card from the top of each of your and your opponent's Life cards\.?/, () => ({ kind: 'choose', opts: [{ label: '1 vida sua e 1 do oponente → lixo', actions: [{ kind: 'lifeTrash', n: 1 }, { kind: 'oppLifeTrash' }] }] }))
  claim(/(?:Then, )?[Yy]ou cannot play (?:any )?Character cards(?: with a base cost of (\d+) or more)?(?: on your field)? during this turn\.?/, (m) => ({ kind: 'leaderLabel', label: `Não joga Personagens${m[1] ? ` de custo ≥ ${m[1]}` : ''} neste turno` }))
  claim(/(?:Then, )?[Yy]ou cannot play cards from your hand during this turn\.?/, () => ({ kind: 'leaderLabel', label: 'Não joga cartas da mão neste turno' }))
  claim(/(?:Then, )?[Yy]ou cannot draw cards using your own effects during this turn\.?/, () => ({ kind: 'leaderLabel', label: 'Não compra por efeito neste turno' }))
  claim(/(?:Then, )?[Yy]ou cannot set DON!! cards as active using Character effects during this turn\.?/, () => ({ kind: 'leaderLabel', label: 'Personagens não ativam DON!! neste turno' }))
  claim(/(?:Then, )?[Yy]ou cannot attack a Leader during this turn\.?/, () => ({ kind: 'leaderLabel', label: 'Não ataca o Líder neste turno' }))
  claim(/[Tt]rash cards from the top of your Life cards until you have (\d+) Life cards?/, (m) => ({ kind: 'lifeTrash', n: 9, to: Number(m[1]) }))
  claim(/[Tt]rash all cards from your hand/, () => ({ kind: 'trimHand', to: 0 }))
  claim(/[Tt]his Character will not become active in your next Refresh Phase/, () => ({ kind: 'selfLabel', label: 'Não desvira' }))
  claim(/[Tt]his Leader will not become active in your next Refresh Phase/, () => ({ kind: 'leaderLabel', label: 'Não desvira' }))
  claim(/[Tt]his Character's effect is negated during this turn/, () => ({ kind: 'selfLabel', label: NEGATED }))
  // "Then, if …, that card gains an additional +2000 power": a mesma carta de antes.
  claim(/[Tt]hat (?:card|Character) gains (?:an additional )?\+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, value: Number(m[1]), same: true }))
  claim(/[Tt]hat (?:card|Character) gains \[([^\]]+)\]/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 1, leader: true, label: m[1], same: true }))
  const scan = (re: RegExp, f: (m: RegExpExecArray) => Action | null) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
    let m: RegExpExecArray | null
    while ((m = g.exec(t))) {
      const a = f(m)
      if (a) found.push({ at: m.index, end: m.index + m[0].length, a })
    }
  }
  // Custos
  scan(/DON!! [−-](\d+)/, (m) => ({ kind: 'donMinus', n: Number(m[1]) }))
  scan(/rest (\d+) of your DON!! cards?/i, (m) => ({ kind: 'restDon', n: Number(m[1]) }))
  scan(/[Rr]eturn (\d+)(?: or more| of your active) DON!! cards?(?: from your field)? to your DON!! deck/, (m) => ({ kind: 'donMinus', n: Number(m[1]) }))
  scan(/[Yy]ou may return 1 DON!! card from your field to your DON!! deck/, () => ({ kind: 'donMinus', n: 1 }))
  // Custos pagos com cartas em campo: descansar, mandar para o lixo, K.O., devolver, fundo do deck, poder a menos.
  const mineCost = (op: 'rest' | 'trash' | 'ko' | 'bounce' | 'bottom', n: string, sel: string): Action => ({ kind: 'target', op, who: 'mine', n: Number(n), leader: /Leader|cards|^\[/.test(sel), exact: true, sel: op === 'rest' ? `active ${sel}` : sel })
  const COST = '(?=[^:]*:)'
  scan(new RegExp(`\\b[Rr]est (\\d+) of your ((?!DON|opponent|cards|Characters:)(?:\\[[^\\]]*\\]|[^:[])+?)(?= and |:)${COST}`), (m) => (parseFilter(m[2]).unknown ? null : mineCost('rest', m[1], m[2])))
  scan(new RegExp(`\\b[Rr]est your (?:1 )?(Leader(?: \\[[^\\]]+\\])?|(?:\\[[^\\]]+\\] )?Leader)(?= and |:)${COST}`), (m) => mineCost('rest', '1', m[1]))
  scan(new RegExp(`\\b[Tt]rash (\\d+) of your ((?!opponent)(?:\\[[^\\]]*\\]|[^:[])+?)(?= and (?!a |\\d)|:)${COST}`), (m) => (parseFilter(m[2]).unknown ? null : mineCost('trash', m[1], m[2])))
  scan(new RegExp(`K\\.O\\. (\\d+) of your ((?!opponent)(?:\\[[^\\]]*\\]|[^:[])+?)(?= and (?!a |\\d)|:)${COST}`), (m) => (parseFilter(m[2]).unknown ? null : mineCost('ko', m[1], m[2])))
  scan(new RegExp(`\\b[Rr]eturn (\\d+) (?:of your )?((?:\\{[^}]+\\} type )?Characters?(?: with (?:\\[[^\\]]*\\]|[^:[])+?| other than this Character)?) to (?:the owner's|your) hand${COST}`), (m) => mineCost('bounce', m[1], m[2]))
  scan(new RegExp(`\\b[Pp]lace (\\d+) of your ((?!opponent)(?:\\[[^\\]]*\\]|[^:[])+?) at the bottom of (?:the owner's|your) deck${COST}`), (m) => (parseFilter(m[2]).unknown ? null : mineCost('bottom', m[1], m[2])))
  scan(new RegExp(`\\b[Pp]lace (\\d+) ((?:Stage|Character) with a cost of \\d+(?: or less)?) at the bottom of the owner's deck${COST}`), (m) => ({ kind: 'target', op: 'bottom', who: 'any', n: Number(m[1]), exact: true, sel: m[2] }))
  scan(/[Aa]dd (\d+) of your (Characters[^:]*?) to the top of your Life cards face-up(?=:)/, (m) => ({ kind: 'target', op: 'toLife', who: 'mine', n: Number(m[1]), exact: true, up: true, sel: m[2] }))
  scan(new RegExp(`\\b[Gg]ive your (?:1 )?active Leader [−–-](\\d+) power during this turn${COST}`), (m) => ({ kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, exact: true, value: -Number(m[1]), sel: 'active Leader' }))
  scan(/[Gg]ive (\d+) active DON!! cards? to (?:1 of )?your ((?:\[[^\]]+\]|Leader))/, (m) => ({ kind: 'giveDon', n: Number(m[1]), active: true, filter: m[2] }))
  scan(new RegExp(`\\breveal (?:a total of )?(\\d+) ((?:\\[[^\\]]*\\]|[^:[])+?) from your hand${COST}`, 'i'), (m) => (parseFilter(m[2]).unknown ? null : { kind: 'revealHand', n: Number(m[1]), filter: m[2], ...(/: Draw 1 card and place the revealed card at the top of your deck/.test(m.input) ? { top: true } : {}) }))
  scan(/\b(?:place|return) (\d+) ((?:\[[^\]]*\]|[^:.[])*?cards?(?: with a type including "[^"]+")?) from your trash (?:at|to) the bottom of your deck/i, (m) => ({ kind: 'trashToDeck', n: Number(m[1]), ...(/^cards?$/.test(m[2]) ? {} : { filter: m[2] }) }))
  scan(/[Pp]lace this (?:Character|Stage|card)(?: and [^.:]*?)? at the bottom of (?:the owner's|your) deck/, () => ({ kind: 'selfBottom' }))
  scan(/(?<=[Pp]lace this Character and )1 (\[[^\]]+\] with \d+ power) from your trash/, (m) => ({ kind: 'trashToDeck', n: 1, filter: m[1] }))
  scan(/(?<=[Pp]lace this card and )(\d+) cards? from your hand/, (m) => ({ kind: 'handToDeck', n: Number(m[1]), where: 'bottom' }))
  scan(/\b[Tt]rash (\d+) cards? from the top(?: or bottom)? of your Life cards/, (m) => ({ kind: 'lifeTrash', n: Number(m[1]) }))
  scan(/[Aa]dd (\d+) cards? from your Life area to your hand/, (m) => ({ kind: 'lifeToHand', n: Number(m[1]) }))
  scan(/[Tt]urn (\d+) of your face-up Life cards face-down/, (m) => ({ kind: 'lifeFlip', up: false, n: Number(m[1]) }))
  // Esta carta: depois do efeito ("Then, rest this Character") ou como custo sem "You may" ("①, rest this Stage:").
  scan(/(?:Then, |, |and |If you do, )rest this (?:Character|Stage|Leader)\b/, () => ({ kind: 'restSelf' }))
  scan(/(?:Then, |, |and |If you do, )trash this (?:Character|Stage)\b(?! at the end)/, () => ({ kind: 'trashSelf' }))
  // O oponente faz.
  scan(/[Yy]our opponent draws (\d+) cards?/, (m) => ({ kind: 'oppDraw', n: Number(m[1]) }))
  scan(/[Yy]our opponent adds (\d+) cards? from the top of their Life cards to their hand/, () => ({ kind: 'oppLifeToHand' }))
  scan(/[Yy]our opponent must place (\d+) cards? from their hand at the bottom of their deck/, (m) => ({ kind: 'oppAsk', text: `Coloque ${m[1]} carta da sua mão no fundo do seu deck`, do: { op: 'handBottom', n: Number(m[1]) } }))
  scan(/[Yy]our opponent (returns|places) (\d+) of their (active )?Characters (?:to the owner's hand|at the bottom of the owner's deck)/, (m) => ({ kind: 'oppAsk', text: `Escolha ${m[2]} Personagem${m[3] ? ' ativo' : ''} seu e ${m[1] === 'returns' ? 'devolva para a sua mão' : 'coloque no fundo do seu deck'}`, do: { op: 'ownAway', n: Number(m[2]), to: m[1] === 'returns' ? 'hand' : 'bottom', ...(m[3] ? { active: true } : {}) } }))
  // Não sai em batalha.
  scan(/[Tt]his Character cannot be K\.O\.'d in battle/, () => ({ kind: 'selfLabel', label: 'Não é KO em batalha' }))
  scan(/(?:[Aa]ll of your|Your) (Characters with (?:\[[^\]]*\]|[^.[])*?) cannot be K\.O\.'d in battle/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 5, all: true, label: 'Não é KO em batalha', sel: m[1] }))
  scan(/[Ss]elect up to (\d+) of your Characters\. The selected Character cannot be K\.O\.'d during this battle/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: Number(m[1]), label: 'Não é KO em batalha' }))
  scan(/[Kk]?\.?O?\.? ?[Tt]rash all of your Characters/, () => ({ kind: 'target', op: 'trash', who: 'mine', n: 5, all: true }))
  // Comprar / descartar
  scan(/\bdraw (\d+) cards?/i, (m) => ({ kind: 'draw', n: Number(m[1]) }))
  scan(/\bdraw a card/i, () => ({ kind: 'draw', n: 1 }))
  scan(/[Tt]hen, trash up to (\d+) cards? from your hand/, (m) => ({ kind: 'trashHand', n: Number(m[1]), upTo: true }))
  scan(/trash (\d+) (Events?(?: or \{[^}]+\} type cards?| or Stage cards?)?) from your hand/i, (m) => ({ kind: 'trashHand', n: Number(m[1]), filter: m[2] }))
  scan(/trash (\d+) ((?:\{[^}]+\} type |[Cc]haracter |Event |Stage |[a-z]+ )*)cards?((?: with (?:\[[^\]]*\]|[^:.[])*?)?) from your hand/i, (m) => {
    const f = (m[2] + (m[3] ?? '')).trim()
    return { kind: 'trashHand', n: Number(m[1]), ...(f ? { filter: f } : {}) }
  })
  // Revelar o topo e comprar se combinar (Rocks.D.Xebec).
  scan(/Reveal 1 card from the top of your deck\. If the revealed card(?:'s type includes "([^"]+)"| is an? ([^,]+)), draw (\d+) cards?/, (m) => ({ kind: 'revealIf', filter: m[1] ? `type including "${m[1]}"` : m[2], draw: Number(m[3]) }))
  // DON!! do oponente que não desviram (OP10-033): etiqueta no Líder dele, lida no início do turno (virtual.ts startTurn).
  claim(/up to (\d+) of your opponent's rested DON!! cards? will not become active in your opponent's next Refresh Phase/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: 1, leader: true, sel: 'Leader', label: `${DON_HOLD}${m[1]}` }))
  // Olhar o topo e mandar algumas para o lixo (OP03-083).
  claim(/Look at (\d+) cards from the top of your deck and trash up to (\d+) cards\. Then, place the rest at the bottom of your deck in any order\.?/, (m) => ({ kind: 'look', n: Number(m[1]), take: Number(m[2]), filter: '', rest: 'bottom', to: 'trash' }))
  // Olhar o topo
  scan(/Look at (?:up to )?(\d+) cards? from the top of your deck;? ?((?:\[[^\]]*\]|[^.[])*)\.(?: Then, ((?:\[[^\]]*\]|[^.[])*)\.)?/i, (m) => {
    const body = m[2] ?? ''
    const then = (m[3] ?? '').toLowerCase()
    // Só reorganizar (sem pegar carta): take = 0.
    const takes = /add|reveal|play/i.test(body) && !/top of your Life/i.test(body)
    const take = takes ? (/up to a total of (\d+)/i.exec(body)?.[1] ?? /up to (\d+)/i.exec(body)?.[1] ?? '1') : '0'
    const rest = then.includes('trash the rest') || /trash the rest/i.test(body) ? 'trash' : then.includes('bottom') || /rest at the bottom/i.test(body) ? 'bottom' : 'manual'
    // Só reorganizar: o resto do texto não é filtro de carta.
    return { kind: 'look', n: Number(m[1]), take: Number(take), filter: takes ? body : '', rest, to: /\bplay up to\b/i.test(body) && !/\badd\b/i.test(body) ? 'play' : 'hand' }
  })
  // Revelar o topo e pegar/jogar ("Reveal 1 card from the top of your deck and play up to 1 …").
  scan(/Reveal (\d+) cards? from the top of your deck(?:;| and) (play|add) up to (\d+) ((?:\[[^\]]*\]|[^.[])*)\.(?: Then, ((?:\[[^\]]*\]|[^.[])*)\.)?/i, (m) => {
    const then = (m[5] ?? '').toLowerCase()
    const rest = then.includes('trash') ? 'trash' : then.includes('top or bottom') ? 'manual' : 'bottom'
    return { kind: 'look', n: Number(m[1]), take: Number(m[3]), filter: m[4], rest, to: m[2].toLowerCase() === 'play' ? 'play' : 'hand' }
  })
  // Vida
  scan(/add (?:up to )?(\d+) cards? from the top of your deck to the top of your Life/i, (m) => ({ kind: 'lifeFromDeck', n: Number(m[1]) }))
  scan(/trash up to 1 card from the top of your opponent's Life/i, () => ({ kind: 'oppLifeTrash' }))
  scan(/add up to 1 card from the top of your opponent's Life cards to the owner's hand/i, () => ({ kind: 'oppLifeToHand' }))
  scan(/your opponent adds 1 card from their Life area to their hand/i, () => ({ kind: 'oppLifeToHand' }))
  scan(/your opponent rests 1 of their active DON!! cards at the start of their next Main Phase/i, () => ({ kind: 'oppAsk', text: 'No começo da sua próxima Fase Principal, descanse 1 DON!! ativo' }))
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
  scan(/K\.O\. your opponent's Characters with a total cost of (\d+) or less/i, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 5, maxCost: Number(m[1]), totalCost: Number(m[1]), sel: 'Characters' }))
  scan(/K\.O\. up to (\d+) of your opponent's Characters with a total power of (\d+) or less/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: Number(m[1]), maxPower: Number(m[2]), totalPower: Number(m[2]) }))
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
  scan(/K\.O\. or rest up to (\d+) of your opponent's Characters with a cost of (\d+) or less/i, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: Number(m[1]), maxCost: Number(m[2]) }))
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
  scan(/[Uu]p to (\d+) of your (?:\[[^\]]+\] )?(Leader or Characters?(?: cards)?|Leader or Character cards|Characters?|Leader)(?:\[[^\]]*\]|[^.[])*? gains? \+(\d+) power/, (m) => ({
    kind: 'target',
    op: 'power',
    who: 'mine',
    n: Number(m[1]),
    leader: /Leader/.test(m[2]),
    value: Number(m[3]),
  }))
  scan(/(?<=[Yy]our Leader gains \[[^\]]+\] and )\+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, exact: true, value: Number(m[1]), sel: 'Leader' }))
  scan(/(?<!of )[Yy]our (?:\[[^\]]+\] |\{[^}]+\} type )?Leader gains \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: 1, leader: true, value: Number(m[1]) }))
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
  scan(/[Uu]p to (\d+) of your (?:\[[^\]]*\]|[^.[])*? gains \[(Unblockable|Rush|Rush: Character|Blocker|Double Attack|Banish)\]/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: Number(m[1]), label: m[2] }))
  // "Set up to 1 of your {Water Seven} type cards and up to 1 of your DON!! cards as active" (Robin OP18-031).
  scan(/Set up to (\d+) of your ([^.]*?) cards and up to \d+ of your DON!! cards as active/, (m) => ({ kind: 'target', op: 'active', who: 'mine', n: Number(m[1]), leader: true, filter: m[2] }))
  scan(/ and up to (\d+) of your DON!! cards as active/, (m) => ({ kind: 'donActive', n: Number(m[1]) }))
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
  scan(/[Uu]p to (\d+) of your (?!opponent)(?:\[[^\]]*\]|[^.[])*? gains? \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: Number(m[1]), leader: true, value: Number(m[2]) }))
  scan(/[Aa]dd up to (\d+) ((?:\[[^\]]*\]|[^.[])*?) from your trash to your hand/, (m) => ({ kind: 'fromTrash', n: Number(m[1]), filter: m[2] }))
  scan(/they trash (\d+) cards? from their hand/i, (m) => ({ kind: 'oppTrashHand', n: Number(m[1]) }))
  scan(/[Yy]our opponent trashes (\d+) cards? from their hand/, (m) => ({ kind: 'oppTrashHand', n: Number(m[1]) }))
  // Negar efeito, não desvirar, palavras-chave no próprio Líder/Personagem
  scan(/negate the effect of up to (\d+) of your opponent's (Leader or )?(?:Leader|Characters?|Character cards)/i, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), leader: !!m[2] || /Leader/.test(m[0]), label: 'Efeito negado' }))
  scan(/[Uu]p to (\d+) of your opponent's rested Characters?(?: with a cost of (\d+) or less)? will not become active/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), maxCost: num(m[2]), rested: true, label: 'Não desvira' }))
  scan(/All of your opponent's rested Characters(?: with a cost of (\d+) or less)? will not become active/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: 5, maxCost: num(m[1]), rested: true, label: 'Não desvira' }))
  scan(/[Yy]our (?:\[[^\]]+\] |\{[^}]+\} type )?Leader[^.]*? gains \[(Unblockable|Double Attack|Banish)\]/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: 1, leader: true, label: m[1] }))
  scan(/[Tt]his (?:Character|Leader) gains \[([^\]]+)\](?:, \[([^\]]+)\] or \[([^\]]+)\])?/, (m) => ({ kind: 'selfLabel', label: [m[1], m[2], m[3]].filter(Boolean).join(' / ') }))
  // "give your opponent's Leader and all of their Characters −5000 power" (Vivi OP18-020) / só o Líder (EB05-044).
  scan(/(?<=[Gg]ive your opponent's Leader and )all of their Characters [−-](\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: 5, all: true, value: -Number(m[1]) }))
  scan(/[Gg]ive your opponent's Leader (?:and all of their Characters )?[−-](\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: 1, leader: true, value: -Number(m[1]) }))
  scan(/\bRest your opponent's Leader/, () => ({ kind: 'target', op: 'rest', who: 'opp', n: 1, leader: true }))
  scan(/\bRest up to (\d+) of your opponent's (?:\[[^\]]+\] )?(?:cards|\[Blocker\] Characters?)/i, (m) => ({ kind: 'target', op: 'rest', who: 'opp', n: Number(m[1]), leader: /cards/.test(m[0]) }))
  scan(/give up to (\d+) of your opponent's (Leader or )?Characters? with [^.]*?[−-](\d+) power/i, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: Number(m[1]), leader: !!m[2], value: -Number(m[3]) }))
  scan(/deal (\d+) damage to your opponent/i, () => ({ kind: 'oppLifeToHand' }))
  // Vida ↔ mão
  scan(/[Aa]dd up to (\d+) ((?:[^.]*? )?cards?) ([^.]*?)from your hand to the top(?: or bottom)? of your Life cards( face-up)?/, (m) => {
    const f = /\S/.test(m[2].replace(/cards?$/, '')) || /\S/.test(m[3]) ? `${m[2]} ${m[3]}`.trim() : ''
    return { kind: 'handToLife', n: Number(m[1]), ...(f ? { filter: f } : {}), ...(m[4] ? { up: true } : {}) }
  })
  // Custo: virar cartas da vida ("You may turn 1 card from the top of your Life cards face-up:").
  scan(/\b[Tt]urn (\d+) cards? from the top(?: or bottom)? of your Life cards face-(up|down)(?=\s*:)/, (m) => ({ kind: 'lifeFlip', up: m[2] === 'up', n: Number(m[1]) }))
  scan(/[Aa]dd all of your Life cards to your hand/, () => ({ kind: 'lifeToHand', n: 5 }))
  scan(/[Aa]dd (\d+) cards? from the top(?: or bottom)? of your Life cards to your hand/, (m) => ({ kind: 'lifeToHand', n: Number(m[1]) }))
  // Desvirar Líder / esta carta
  scan(/[Ss]et (?:your (?:\[[^\]]+\] )?Leader|this Leader) as active/, () => ({ kind: 'setActive', who: 'leader' }))
  scan(/K\.O\. this Character(?! instead)/, () => ({ kind: 'selfKo' }))
  scan(/[Ss]et this (?:Character|card) as active/, () => ({ kind: 'setActive', who: 'self' }))
  // Todos os meus personagens ganham poder
  scan(/All of your ((?:\{[^}]+\} type )?Characters[^.]*?) gain \+(\d+) power/, (m) => ({ kind: 'powerAll', value: Number(m[2]), filter: m[1] }))
  // Jogar esta carta do lixo / escolher no lixo e jogar
  scan(/[Pp]lay this Character card from your trash/, () => ({ kind: 'playSelf' }))
  scan(/Select up to (\d+) ((?:\[[^\]]*\]|[^.[])*?) from your trash and play it/, (m) => ({ kind: 'play', from: 'trash', n: Number(m[1]), maxCost: num(/cost of (\d+) or less/.exec(m[2])?.[1]), filter: m[2] }))
  // DON!!
  scan(/Give up to (\d+) rested DON!! cards?(?: to ((?:\[[^\]]*\]|[^.,:[])+?)(?= and set |[.,:]|$))?/i, (m) => ({ kind: 'giveDon', n: Number(m[1]), ...(m[2]?.startsWith('each of') ? { n: 6, each: true, per: Number(m[1]) } : {}), ...(m[2] && !m[2].startsWith('its owner') ? { to: m[2] } : {}) }))
  scan(/give (?:up to a total of (\d+) of your Leader or Characters |your Leader and all of your Characters )?(?:up to )?(\d+) rested DON!! [Cc]ards? each/i, (m) => ({ kind: 'giveDon', n: Number(m[1] ?? 6), each: true, ...(m[2] !== '1' ? { per: Number(m[2]) } : {}) }))
  scan(/Set up to (\d+) of your DON!! cards as active/i, (m) => ({ kind: 'donActive', n: Number(m[1]) }))
  scan(/add up to (\d+) DON!! cards? (?:as (rested|active) )?from your DON!! deck( and rest)?/i, (m) => ({ kind: 'donAdd', n: Number(m[1]), ...(m[2] === 'rested' || m[3] ? { rested: true } : {}) }))
  scan(/add up to (\d+) additional DON!! cards? and rest (?:it|them)/i, (m) => ({ kind: 'donAdd', n: Number(m[1]), rested: true }))
  // ——— Mais padrões (análise de todas as cartas) ———
  // Custo: "give up to 1 of your opponent's Characters −4 cost", "+2 cost until the end of your opponent's next turn".
  scan(/give (up to (\d+)|all) of your opponent's ((?:\[[^\]]*\]|[^.[])*?)Characters? ((?:with [^.]*?)?)[−\-－–](\d+) cost/i, (m) => ({
    kind: 'target',
    op: 'cost',
    who: 'opp',
    n: m[2] ? Number(m[2]) : 5,
    all: !m[2],
    value: -Number(m[5]),
    rested: /rested/.test(m[3]),
    filter: m[3] + m[4],
  }))
  scan(/[Uu]p to (\d+) of your ((?:\[[^\]]*\]|[^.[])*?)Characters? gains? \+(\d+) cost/, (m) => ({ kind: 'target', op: 'cost', who: 'mine', n: Number(m[1]), value: Number(m[3]), filter: m[2], long: true }))
  scan(/[Aa]ll of your ((?:\[[^\]]*\]|[^.[])*?)Characters[^.]*? gain \+(\d+) cost/, (m) => ({ kind: 'target', op: 'cost', who: 'mine', n: 5, all: true, value: Number(m[2]), filter: m[1], long: true }))
  // Mandar para o lixo (não é K.O.): "Trash up to 1 of your opponent's Characters with a cost of 0".
  scan(/[Tt]rash up to (\d+) of your opponent's ((?:\[[^\]]*\]|[^.[])*?)Characters?((?: with [^.]*?)?)(?:\.|$)/, (m) => ({ kind: 'target', op: 'trash', who: 'opp', n: Number(m[1]), filter: m[2] + m[3], ...lim(m[3]) }))
  // K.O./voltar/fundo com outros filtros ([Blocker], tipo, poder base, de qualquer lado).
  scan(/K\.O\. up to (\d+) (of your opponent's )?((?:\[[^\]]*\]|[^.[])*?)Characters?((?: with| other than)[^.]*?)?(?:\.|$)/, (m) => ({ kind: 'target', op: 'ko', who: m[2] ? 'opp' : 'any', n: Number(m[1]), rested: /rested/.test(m[3]), filter: m[3] + (m[4] ?? ''), ...lim(m[4]) }))
  scan(/K\.O\. all of your opponent's Characters((?: with)[^.]*?)?(?:\.|$)/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 5, all: true, filter: m[1] ?? '', ...lim(m[1]) }))
  scan(/Return up to (\d+) (of your opponent's |of your )?((?:\[[^\]]*\]|[^.[])*?)Characters?((?: with| other than)[^.]*?)? to the owner's hand/, (m) => ({ kind: 'target', op: 'bounce', who: m[2] === 'of your ' ? 'mine' : m[2] ? 'opp' : 'any', n: Number(m[1]), filter: m[3] + (m[4] ?? ''), ...lim(m[4]) }))
  scan(/[Pp]lace up to (\d+) (of your opponent's )?Characters?((?: with)[^.]*?)? at the bottom of the owner's deck/, (m) => ({ kind: 'target', op: 'bottom', who: m[2] ? 'opp' : 'any', n: Number(m[1]), ...lim(m[3]) }))
  scan(/Return up to (\d+) Characters? with a cost of (\d+) or less to the bottom of the owner's deck/, (m) => ({ kind: 'target', op: 'bottom', who: 'any', n: Number(m[1]), maxCost: Number(m[2]) }))
  scan(/[Rr]eturn this Character to the owner's hand/, () => ({ kind: 'selfBounce' }))
  // Personagem do oponente para a vida dele (virada para cima).
  scan(/(?:[Aa]dd|[Pp]lace) up to (\d+) (of your opponent's |of your )?((?:\[[^\]]*\]|[^.[])*?)Characters?((?: with| other than)[^.]*?)? (?:to|at) the top(?: or bottom)? of (?:your opponent's|the owner's) Life cards( face-up)?/, (m) => ({ kind: 'target', op: 'toLife', who: m[2] === 'of your ' ? 'mine' : m[2] ? 'opp' : 'any', n: Number(m[1]), filter: m[3] + (m[4] ?? ''), ...lim(m[4]), ...(m[5] ? { up: true } : {}) }))
  // Poder na própria carta.
  scan(/\b[Tt]his (?:Character|Leader|card|Stage)(?: and [^.]*?)? gains? (?:\[[^\]]+\] and )?\+(\d+) power/, (m) => ({ kind: 'selfPower', value: Number(m[1]) }))
  scan(/This Character's base power becomes the same as your opponent's Leader/, () => ({ kind: 'selfPower', value: 0, asOppLeader: true }))
  scan(/[Uu]p to (\d+) of your ((?:\[[^\]]*\]|[^.[])*?)(?:cards|Leader or Character cards|Characters?) gains? \+(\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'mine', n: Number(m[1]), leader: true, value: Number(m[3]), filter: m[2] }))
  scan(/Set the power of up to (\d+) of your opponent's Characters to 0/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: Number(m[1]), zero: true }))
  scan(/[Gg]ive up to (?:a total of )?(\d+) of your opponent's ((?:\[[^\]]*\]|[^.[])*?)(Leader or )?Character(?: card)?s?((?: with [^.]*?)?) [−-](\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: Number(m[1]), leader: !!m[3], value: -Number(m[5]), rested: /rested/.test(m[2]), filter: m[2] + m[4], ...lim(m[4]) }))
  scan(/[Gg]ive all of your opponent's Characters [−-](\d+) power/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: 5, all: true, value: -Number(m[1]) }))
  // Bloqueio: "Your opponent cannot activate [Blocker] during this battle".
  scan(/[Yy]our opponent cannot activate (?:up to 1 |a |the )?\[Blocker\](?: Characters?)?(?: of any Character)?(?: that has| with)? ?(?:a cost of )?(\d+)?(?: power)? ?(or more|or less)?(?: power)?/, (m) => {
    const lab = m[1] ? `Sem [Blocker] ${m[2] === 'or more' ? '≥' : '≤'}${m[1]}${/cost/.test(m[0]) ? ' custo' : ''}` : 'Unblockable'
    return timing === 'whenAttacking' ? { kind: 'selfLabel', label: lab } : { kind: 'target', op: 'label', who: 'mine', n: 1, leader: true, label: lab }
  })
  scan(/All of your opponent's Characters with (\d+) power or less cannot activate \[Blocker\]/, (m) => ({ kind: 'selfLabel', label: `Sem [Blocker] ≤${m[1]}` }))
  // Atacar Personagens ativos / atacar no turno em que entrou.
  scan(/[Uu]p to (\d+) of your ((?:\[[^\]]*\]|[^.[])*?)(?:Leader or Character cards|Leader or Characters?|Leader|Characters?) can (?:also )?attack active Characters/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: Number(m[1]), leader: true, label: 'Ataca ativos', filter: m[2] }))
  scan(/[Uu]p to (\d+) of your ((?:\[[^\]]*\]|[^.[])*?)Characters? can attack Characters on the turn in which it is played/, (m) => ({ kind: 'target', op: 'label', who: 'mine', n: Number(m[1]), label: 'Rush: Character', filter: m[2] }))
  // Não desvira / não pode ser descansado / não ataca (outras formas).
  scan(/[Uu]p to (?:a total of )?(\d+) of your opponent's rested ((?:\[[^\]]*\]|[^.[])*?)(?:cards|Leader and Character cards|Characters?(?: or (?:DON!! cards|Stages))?)((?: with [^.]*?)?) will not become active/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), rested: true, leader: !/Character/.test(m[0]) || /Leader/.test(m[0]), label: 'Não desvira', filter: m[2] + m[3], ...lim(m[3]) }))
  scan(/[Uu]p to (\d+) of your opponent's Characters?((?: with [^.]*?)?)(?: other than \[[^\]]+\])? cannot be rested/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), label: 'Não pode descansar', ...lim(m[2]) }))
  scan(/[Uu]p to (\d+) of your opponent's (Leader or )?Character(?: card)?s?((?: with [^.]*?)?)(?: other than \[[^\]]+\])? cannot attack/, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), leader: !!m[2], label: 'Não ataca', ...lim(m[3]) }))
  scan(/select up to (\d+) of your opponent's Characters((?: with [^.]*?)?)\. The selected Character cannot attack/i, (m) => ({ kind: 'target', op: 'label', who: 'opp', n: Number(m[1]), label: 'Não ataca', ...lim(m[2]) }))
  // Deck: mandar do topo para o lixo; jogar do deck.
  scan(/[Tt]rash (?:up to )?(\d+) cards? from the top of your deck/, (m) => ({ kind: 'mill', n: Number(m[1]) }))
  scan(/[Pp]lay up to (\d+) ((?:\[[^\]]*\]|[^.[])*?)from your deck/, (m) => ({ kind: 'play', from: 'deck', n: Number(m[1]), maxCost: num(/cost of (\d+) or less/.exec(m[2])?.[1]), filter: m[2], rested: /rested/.test(m[0]) }))
  // DON!!
  scan(/[Gg]ive (this (?:Leader|Character)(?: or 1 of your Characters)?|up to (\d+) of your [^.]*?) up to (\d+) rested DON!! cards?( each)?/, (m) => ({ kind: 'giveDon', n: m[4] ? Number(m[2] ?? 1) : Number(m[3]), each: !!m[4], ...(m[4] && m[3] !== '1' ? { per: Number(m[3]) } : {}), to: m[1] }))
  scan(/[Rr]est up to (\d+) of your opponent's DON!! cards?/, (m) => ({ kind: 'oppDon', op: 'rest', n: Number(m[1]) }))
  scan(/your opponent returns (\d+) DON!! cards? from their field to their DON!! deck/i, (m) => ({ kind: 'oppDon', op: 'return', n: Number(m[1]) }))
  scan(/add (?:up to )?(\d+) DON!! cards? from your DON!! deck and rest (?:them|it)/i, (m) => ({ kind: 'donAdd', n: Number(m[1]), rested: true }))
  // Mão / lixo do oponente: pedido em texto.
  scan(/[Yy]our opponent chooses (\d+) cards? from their hand and trashes (?:it|them)/, (m) => ({ kind: 'oppTrashHand', n: Number(m[1]) }))
  scan(/[Tt]rash (\d+) cards? from your opponent's hand/, (m) => ({ kind: 'oppTrashHand', n: Number(m[1]) }))
  scan(/(?:your opponent|they) places? (\d+) cards? from their hand at the bottom of their deck/i, (m) => ({ kind: 'oppAsk', text: `Coloque ${m[1]} carta${m[1] === '1' ? '' : 's'} da sua mão no fundo do seu deck`, do: { op: 'handBottom', n: Number(m[1]) } }))
  scan(/[Yy]our opponent places (\d+) (cards|Events) from their trash at the bottom of their deck/, (m) => ({ kind: 'oppAsk', text: `Coloque ${m[1]} ${m[2] === 'Events' ? 'Eventos' : 'cartas'} do seu lixo no fundo do seu deck`, do: { op: 'trashBottom', n: Number(m[1]), ...(m[2] === 'Events' ? { filter: 'Event' } : {}) } }))
  scan(/[Yy]our opponent returns all cards in their hand to their deck and shuffles their deck\. Then, your opponent draws (\d+) cards/, () => ({ kind: 'oppAsk', text: 'Embaralhe toda a sua mão no deck', do: { op: 'handShuffle' } }))
  scan(/Choose (\d+) cards? from your opponent's hand; your opponent reveals (?:that card|those cards)/, (m) => ({ kind: 'oppAsk', text: `Mostre ${m[1]} carta${m[1] === '1' ? '' : 's'} da sua mão (o oponente escolhe quais)` }))
  scan(/[Pp]lace up to (\d+) cards? from your opponent's trash at the bottom of the owner's deck/, (m) => ({ kind: 'oppAsk', text: `Coloque ${m[1]} carta do seu lixo (o oponente escolhe) no fundo do seu deck`, do: { op: 'trashBottom', n: Number(m[1]), best: true } }))
  // Custos comuns.
  scan(/(?:[Yy]ou may|[Yy]ou can) rest this (?:Character|Stage|Leader|card)\b/, () => ({ kind: 'restSelf' }))
  scan(/(?:[Yy]ou may|[Yy]ou can) trash this (?:Character|Stage|card)\b/, () => ({ kind: 'trashSelf' }))
  scan(/^(?:\[[^\]]*\] )*[Yy]ou may [^:]*?\band trash this (?:Character|Stage)\b[^:]*:/, () => ({ kind: 'trashSelf' }))
  scan(/^(?:\[[^\]]*\] )*[Yy]ou may rest [^:]*?\band (?:rest )?this (?:Character|Stage|Leader)\b[^:]*:/, () => ({ kind: 'restSelf' }))
  scan(/[Yy]ou may rest (\d+) of your cards/, (m) => ({ kind: 'restDon', n: Number(m[1]) }))
  // O mesmo custo já lido acima (`mineCost`) não conta de novo: seriam dois personagens.
  scan(/[Yy]ou may K\.O\. (\d+) of your ((?:\[[^\]]*\]|[^.[:])*?)Characters?((?: with)[^:]*?)?:/, (m) => (found.some((f) => f.end === m.index + m[0].length - 1 && f.a.kind === 'target' && f.a.op === 'ko' && f.a.who === 'mine') ? null : { kind: 'target', op: 'ko', who: 'mine', n: Number(m[1]), filter: m[2] + (m[3] ?? ''), ...lim(m[3]) }))
  scan(/if that Character has a cost of (\d+) or less, K\.O\. it/, (m) => ({ kind: 'target', op: 'ko', who: 'opp', n: 1, maxCost: Number(m[1]) }))
  scan(/(?:[Yy]our (?:monocolored |\[[^\]]+\] )?Leader's base power|[Tt]he base power of your Leader(?: with [^.]*?)?) becomes (\d+)/, (m) => ({ kind: 'leaderBase', value: Number(m[1]) }))
  scan(/[Uu]p to (\d+) of your opponent's Characters' base power becomes 0/, (m) => ({ kind: 'target', op: 'power', who: 'opp', n: Number(m[1]), zero: true }))
  scan(/Rest up to a total of (\d+) of your opponent's Characters or DON!! cards/, (m) => ({ kind: 'target', op: 'rest', who: 'opp', n: Number(m[1]) }))
  scan(/([①②③④⑤⑥⑦⑧⑨⑩➀➁➂➃➄➅➆➇➈➉])\s*\(You may rest the specified number of DON!! cards/, (m) => ({ kind: 'restDon', n: '①②③④⑤⑥⑦⑧⑨⑩'.includes(m[1]) ? '①②③④⑤⑥⑦⑧⑨⑩'.indexOf(m[1]) + 1 : '➀➁➂➃➄➅➆➇➈➉'.indexOf(m[1]) + 1 }))
  scan(/place (\d+) cards? from your hand at the (top or bottom|top|bottom) of your deck/i, (m) => ({ kind: 'handToDeck', n: Number(m[1]), where: m[2] === 'top or bottom' ? 'either' : (m[2] as 'top' | 'bottom') }))
  scan(/[Yy]ou may return (\d+) of your ((?:\[[^\]]*\]|[^.[:])*?)Characters?((?: with)[^:]*?)? to the owner's hand/, (m) => ({ kind: 'target', op: 'bounce', who: 'mine', n: Number(m[1]), filter: m[2] + (m[3] ?? ''), ...lim(m[3]) }))
  scan(/[Aa]dd this Character card (?:from your trash )?to your hand/, () => ({ kind: 'selfBounce' }))
  scan(/[Aa]dd 1 DON!! card from your DON!! deck and set it as active/, () => ({ kind: 'donAdd', n: 1 }))
  scan(/[Ss]et all of your ((?:\[[^\]]*\]|[^.[])*?)Characters((?: with)[^.]*?)? as active/, (m) => ({ kind: 'target', op: 'active', who: 'mine', n: 5, all: true, filter: m[1] + (m[2] ?? ''), ...lim(m[2]) }))
  if (timing === 'trigger' && /Play this card/i.test(t)) found.push({ at: t.search(/Play this card/i), end: t.search(/Play this card/i) + 14, a: { kind: 'playSelf' } })
  if (found.some((f) => f.a.kind === 'revealIf')) {
    const r = found.find((f) => f.a.kind === 'revealIf')!
    for (let i = found.length - 1; i >= 0; i--) if (found[i].a.kind === 'draw' && found[i].at > r.at) found.splice(i, 1)
  }
  found.sort((x, y) => x.at - y.at)
  // Duração: "until the end of your opponent's next turn/End Phase" ou "until the start of your next turn" = vale também no turno do oponente.
  for (const f of found) {
    const a = f.a
    if (a.kind !== 'selfPower' && a.kind !== 'leaderBase' && !(a.kind === 'target' && (a.op === 'power' || a.op === 'cost'))) continue
    const end = t.indexOf('. ', f.at)
    const sent = t.slice(f.at, end < 0 ? undefined : end)
    if (/until the (?:end of your opponent's next (?:turn|End Phase)|start of your next turn)/.test(sent)) a.long = true
  }
  // "Rest up to 1 of your opponent's Characters that has 2 or more DON!! cards given" (Líder Krieg).
  for (const f of found) {
    if (f.a.kind !== 'target' || f.a.minDon != null) continue
    const end = t.indexOf('.', f.at)
    const d = /^[^.:]*?(?:with|that has) (\d+|a) (?:or more )?DON!! cards? given/.exec(t.slice(f.at, end < 0 ? undefined : end))
    if (d) f.a.minDon = d[1] === 'a' ? 1 : Number(d[1])
  }
  // Tira repetidos (duas regras pegando o mesmo trecho).
  const seen = new Set<string>()
  const list = found.filter((f) => {
    // O custo na própria carta é um só, mesmo que duas regras o encontrem em pontos diferentes.
    const own = f.a.kind === 'trashSelf' || f.a.kind === 'restSelf' || f.a.kind === 'selfBottom'
    const k = own ? f.a.kind : `${f.at}:${f.a.kind}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  return { text, found: splitPlays(annotate(text, list)) }
}

type Found = { at: number; end: number; a: Action }
/** A frase da ação diz "during this battle"? Só vale para poder e etiquetas. */
function inBattle(text: string, f: Found): boolean {
  const a = f.a
  const ok = a.kind === 'selfPower' || a.kind === 'selfLabel' || a.kind === 'powerAll' || a.kind === 'trashForPower' || a.kind === 'leaderBase' || (a.kind === 'target' && (a.op === 'power' || a.op === 'label' || !!a.gain))
  if (!ok) return false
  const dot = /\.(?=\s|$)/g
  dot.lastIndex = Math.max(f.at, f.end - 1)
  const end = dot.exec(text)?.index ?? text.length
  const start = Math.max(text.lastIndexOf('. ', f.at - 1) + 1, 0)
  return /during this battle/.test(text.slice(start, end))
}

/** Completa cada ação com o que a frase dela diz: alvo exato, condição, custo. */
function annotate(text: string, list: Found[]): Found[] {
  const colon = costEnd(text)
  const out: Found[] = []
  for (const f of list) {
    const a: Action = { ...f.a }
    if (a.kind === 'target' && !a.sel && !a.same) {
      const x = targetAt(text, f.at)
      // Uma regra de "seu" pegou uma frase do oponente (ou o contrário): leitura errada, a certa já está na lista.
      if (x && a.who !== 'any' && x.side !== 'any' && x.side !== a.who) continue
      if (x) {
        a.sel = x.sel
        if (x.side !== 'any') a.who = x.side
        // "Up to 1 of your [X]" pode ser o Líder; "Leader or Character" também.
        if (a.who === 'mine' && !/\b(?:Characters?|Stages?)\b/.test(x.sel.replace(/\[[^\]]*\]|\{[^}]*\}/g, ''))) a.leader = true
        if (/\bLeader\b/.test(x.sel)) a.leader = true
        if (!x.upTo && !a.all && x.n != null && a.n === x.n && (a.who === 'mine' || f.at < colon)) a.exact = true
      }
    }
    if (inBattle(text, f)) a.battle = true
    const cond = condAt(text, f.at)
    if (cond && !/^(?:you do|they do)/i.test(cond)) a.cond = cond
    out.push({ at: f.at, end: f.end, a })
  }
  out.forEach((f, i) => {
    if (f.at < colon) {
      f.a.pay = true
      return
    }
    const need = out.flatMap((g, j) => (g.at < colon ? [j] : []))
    const from = ifYouDo(text, f.at)
    // "If you do": depende do que veio logo antes na mesma parte.
    if (from >= 0) need.push(...out.flatMap((g, j) => (j < i && g.at < from && g.at >= colon ? [j] : [])).slice(-1))
    if (need.length) f.a.need = need
  })
  return out
}

/** "Play up to 1 [A] and up to 1 [B] from your trash": uma ação para cada carta. */
function splitPlays(list: Found[]): Found[] {
  if (!list.some((f) => f.a.kind === 'play' && / (?:and|,) up to \d+ /.test(f.a.filter))) return list
  const out: Found[] = []
  const map: number[][] = []
  for (const f of list) {
    const a = f.a
    const parts = a.kind === 'play' ? a.filter.split(/,? and (?=up to \d+ )/) : []
    if (a.kind !== 'play' || parts.length < 2) {
      map.push([out.length])
      out.push(f)
      continue
    }
    map.push(parts.map((_, i) => out.length + i))
    parts.forEach((p) => {
      const m = /^(?:up to (\d+) )?(.*)$/.exec(p.trim())!
      const c = /cost of (\d+) or less/.exec(m[2])
      const { maxCost: _drop, ...rest } = a
      out.push({ at: f.at, end: f.end, a: { ...rest, n: Number(m[1] ?? a.n), filter: m[2], ...(c ? { maxCost: Number(c[1]) } : {}) } })
    })
  }
  for (const f of out) if (f.a.need) f.a = { ...f.a, need: f.a.need.flatMap((i) => map[i]) }
  return out
}

/** "the revealed card has a cost of 4 or more" → filtro de carta ("card with a cost of 4 or more"); null = não dá para conferir sozinho. */
export function revealedFilter(cond: string): string | null {
  const m = /^(?:the revealed card|that card)(?:'s type includes "([^"]+)"| is an? (.+)| has (a cost of .+|\d+ power or .+))$/.exec(cond.trim())
  if (!m) return null
  return m[1] ? `type including "${m[1]}"` : m[2] ? m[2] : `card with ${m[3]}`
}

/** Filtro de carta em português curto ("{Alabasta} type card" → "Alabasta"). */
function filterName(f: string): string {
  return f
    .replace(/^(?:with )?an? /, '')
    .replace(/\{([^}]+)\} type/g, '$1')
    .replace(/\{([^}]+)\}/g, '$1')
    .replace(/ other than /g, ' exceto ')
    .replace(/ or /g, ' ou ')
    .replace(/type including "([^"]+)"/g, 'tipo com "$1"')
    .replace(/\b(cards?|card)\b/g, '')
    .replace(/\bCharacter\b/g, 'Personagem')
    .replace(/with (\d+) power or less/, 'poder ≤ $1')
    .replace(/with (\d+) power or more/, 'poder ≥ $1')
    .replace(/with a \[Trigger\]/, 'com [Trigger]')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Texto curto do botão de cada ação. */
export function actionLabel(a: Action): string {
  switch (a.kind) {
    case 'draw':
      return `Comprar ${a.n}`
    case 'lifeTrash':
      return a.to != null ? `Suas vidas → lixo até ficar com ${a.to}` : `${a.n} vida${a.n > 1 ? 's' : ''} sua${a.n > 1 ? 's' : ''} → lixo`
    case 'revealHand':
      return a.top ? `Mostrar ${a.n} da mão e deixar no topo do deck (${filterName(a.filter)})` : `Mostrar ${a.n} da mão (${filterName(a.filter)})`
    case 'selfBottom':
      return 'Esta carta → fundo do deck'
    case 'powerByLife':
      return `Revelar a vida de cima: +${a.per} de poder por custo dela`
    case 'lifePlay':
      return `Revelar a vida de cima: se for ${filterName(a.filter)}, pode jogar`
    case 'winGame':
      return '🏆 Vencer a partida'
    case 'leaderLabel':
      return a.label
    case 'oppDraw':
      return `Oponente compra ${a.n}`
    case 'trashHand':
      return `Descartar ${a.upTo ? 'até ' : ''}${a.n} da mão${a.filter ? ` (${filterName(a.filter)})` : ''}`
    case 'leaderBase':
      return `Poder base do seu Líder vira ${a.value}`
    case 'swapBase':
      return a.leader ? 'Trocar o poder base do Líder com 1 Personagem' : `Trocar o poder base de 2 Personagens${a.filter ? ` (${filterName(a.filter)})` : ''}`
    case 'copyPower':
      return 'Poder base desta carta = poder de 1 Personagem do oponente'
    case 'bottomAllMine':
      return 'Seus outros Personagens → fundo do deck'
    case 'extraTurn':
      return 'Turno extra depois deste'
    case 'negOppOnPlay':
      return 'Negar os [On Play] do oponente até o fim do próximo turno dele'
    case 'selfBottomUnless':
      return `Se não tiver ${a.n} Personagens de custo ≥ ${a.minCost}, esta carta → fundo do deck`
    case 'triggerFromHand':
      return `Revelar da mão (${filterName(a.filter)}) e usar o [Trigger] dela`
    case 'trashAllLife':
      return 'Todas as suas vidas → lixo (custo)'
    case 'trashAllChars':
      return 'Todos os Personagens → lixo'
    case 'playMulti':
      return `Jogar até ${a.n} do deck ou do lixo (${filterName(a.filter)}, nomes diferentes)`
    case 'oppChoice':
      return `Oponente escolhe: você compra ${a.draw} ou ele descarta ${a.trash}`
    case 'trashToDeck':
      return `${a.n} do lixo → fundo do deck (custo)`
    case 'revealIf':
      return `Revelar o topo: se for ${filterName(a.filter)}, comprar ${a.draw}`
    case 'look':
      return `${a.to === 'play' ? 'Revelar' : 'Olhar'} ${a.n} do topo${a.to === 'play' ? ' e jogar' : a.to === 'trash' ? ` e mandar até ${a.take} para o lixo` : ''}`
    case 'lifeFromDeck':
      return `+${a.n} vida (topo do deck)`
    case 'oppLifeTrash':
      return 'Lixo: 1 vida do oponente'
    case 'oppLifeToHand':
      return '1 vida do oponente → mão dele'
    case 'restAllOpp':
      return 'Descansar todos os Personagens do oponente'
    case 'play':
      return `Jogar d${a.from === 'hand' ? 'a mão' : a.from === 'deck' ? 'o deck' : 'a lixeira'}${a.maxCost != null ? ` (custo ≤ ${a.maxCost})` : ''}`
    case 'giveDon':
      return a.each ? `Dar ${a.per ?? 1} DON!! descansado${(a.per ?? 1) > 1 ? 's' : ''} a cada (até ${a.n} cartas)` : `Dar até ${a.n} DON!! descansado${a.n > 1 ? 's' : ''} a 1 carta`
    case 'donActive':
      return `Ativar ${a.n} DON!!`
    case 'donAdd':
      return `+${a.n ?? 1} DON!!${a.rested ? ' descansado' : ''} do deck de DON!!`
    case 'selfKo':
      return 'Nocautear esta carta'
    case 'donMatch':
      return 'Devolver DON!! até igualar o oponente'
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
      return `Mão → vida (${a.n}${a.filter ? `, ${filterName(a.filter)}` : ''})`
    case 'oppGiveDon':
      return `Dar ${a.n} DON!!${a.rested ? ' descansado' : ''} do oponente a 1 Personagem dele`
    case 'lifeFlip':
      return a.all ? `Virar todas as cartas da vida para ${a.up ? 'cima' : 'baixo'}` : `Virar ${a.n ?? 1} carta${(a.n ?? 1) > 1 ? 's' : ''} da vida para ${a.up ? 'cima' : 'baixo'} (custo)`
    case 'redirect':
      return `Mudar o alvo do ataque para ${a.name} (na defesa)`
    case 'handReshuffle':
      return `Mão inteira → ${a.bottom ? 'fundo do deck' : 'deck (embaralha)'} e compra o mesmo número`
    case 'trimHand':
      return `Descartar até ficar com ${a.to} na mão`
    case 'tutor':
      return `Procurar no deck: ${filterName(a.filter)}`
    case 'activateEvent':
      return `Ativar da mão: ${filterName(a.filter)}`
    case 'mainEffect':
      return 'Usar o [Main] desta carta'
    case 'choose':
      return 'Escolher uma opção'
    case 'drawPer':
      return `Comprar 1 por ${filterName(a.filter)} seu${a.trash ? ' e descartar o mesmo número' : ''}`
    case 'selfCost':
      return `+${a.value} de custo nesta carta`
    case 'retarget':
      return 'Mudar o alvo do ataque'
    case 'trashToLife':
      return `Até ${a.n} ${filterName(a.filter)} do lixo${a.hand ? ' ou da mão' : ''} → vida${a.up ? ' (virada para cima)' : ''}`
    case 'ungiveDon':
      return `Tirar ${a.n} DON!! dados das suas cartas (custo)`
    case 'note':
      return a.text.charAt(0).toUpperCase() + a.text.slice(1)
    case 'revealTop':
      return `Revelar o topo do deck${a.place === 'bottom' ? ' (depois vai para o fundo)' : a.place === 'choose' ? ' (topo ou fundo)' : ''}`
    case 'topToBottom':
      return 'Carta do topo do deck → fundo'
    case 'discountNext':
      return `Próximo ${filterName(a.filter)} de custo ${a.minCost}+ da mão: −${a.n}`
    case 'trashForPower':
      return `Descartar ${filterName(a.filter)} da mão: +${a.per} por carta`
    case 'moveDon':
      return `Passar até ${a.n} DON!! dados para 1 Personagem`
    case 'revealPlay':
      return `Revelar o topo do deck e jogar se servir${a.rush ? ' (ganha [Rush])' : ''}`
    case 'setBaseAll':
      return `Poder base de ${filterName(a.filter)} vira ${a.value}`
    case 'trashLifePick':
      return 'Vidas viradas para cima → lixo'
    case 'lifeLook':
      return a.all ? (a.toDeck ? 'Olhar a vida: 1 para o topo do deck, reordenar o resto' : 'Olhar e reordenar sua vida') : 'Olhar a vida de cima (sua ou do oponente): topo ou fundo'
    case 'lifeToHand':
      return `Vida → mão (${a.n})`
    case 'setActive':
      return a.who === 'leader' ? 'Desvirar seu Líder' : 'Desvirar esta carta'
    case 'powerAll':
      return `+${a.value} em todos os seus Personagens`
    case 'mill':
      return `${a.n} do topo do seu deck → lixo`
    case 'selfPower':
      return a.asOppLeader ? 'Poder base = poder do Líder do oponente' : a.base ? `Poder base desta carta vira ${a.value}` : `+${a.value} de poder nesta carta`
    case 'selfLabel':
      return `Esta carta ganha ${a.label}`
    case 'selfBounce':
      return 'Esta carta volta para a mão'
    case 'oppDon':
      return a.op === 'rest' ? `Descansar ${a.n} DON!! do oponente` : `Oponente devolve ${a.n} DON!! ao deck de DON!!`
    case 'oppAsk':
      return a.text
    case 'restSelf':
      return 'Descansar esta carta (custo)'
    case 'trashSelf':
      return 'Mandar esta carta para o lixo (custo)'
    case 'handToDeck':
      return `${a.n} da mão → ${a.where === 'top' ? 'topo' : 'fundo'} do deck`
    case 'target': {
      const lim = [a.maxBase != null ? `poder base ≤ ${a.maxBase}` : '', a.totalCost != null ? `custo somado ≤ ${a.totalCost}` : a.maxCost != null ? `custo ≤ ${a.maxCost}` : '', a.maxPower != null ? `poder ≤ ${a.maxPower}` : '', a.rested ? 'descansado' : ''].filter(Boolean).join(', ')
      const whom = a.who === 'opp' ? ' do oponente' : a.who === 'mine' ? ' seu' : ''
      const base = {
        ko: `KO${whom}`,
        rest: `Descansar${whom}`,
        bounce: 'Voltar para a mão',
        bottom: 'Fundo do deck do dono',
        power: a.zero ? `Poder 0${whom}` : `${(a.value ?? 0) > 0 ? '+' : '−'}${Math.abs(a.value ?? 0)} poder${whom}`,
        label: `${a.label}${whom}`,
        active: 'Desvirar seu personagem',
        cost: `${(a.value ?? 0) > 0 ? '+' : '−'}${Math.abs(a.value ?? 0)} custo${whom}`,
        trash: `Lixo${whom}`,
        toLife: `Para a vida${whom === ' do oponente' ? ' do oponente' : ''}`,
      }[a.op]
      return `${a.all ? 'Todos: ' : ''}${base}${a.n > 1 && a.totalCost == null && !a.all ? ` (até ${a.n})` : ''}${lim ? ` · ${lim}` : ''}`
    }
  }
}

/** Tira o verbo e o destino do trecho ("reveal up to 1 {X} type card and add it to your hand" → "{X} type card"). */
export const lookFilter = (f: string) =>
  f
    .replace(/^[\s,]*(?:and )?(?:play|reveal|add) (?:a total of )?up to (?:a total of )?\d+ /i, '')
    .replace(/^[\s,]*(?:and )?reveal a total of up to \d+ /i, '')
    .replace(/,? (?:and )?add (?:it|them) to your hand.*$/, '')
    .replace(/ to (?:your hand|the top of your Life cards.*)$/, '')
    .replace(/ rested$/, '')

/** A carta (na mão, no lixo ou no deck) combina com a descrição do texto? Leitura completa em cardFilter.ts. */
export function matchesFilter(card: Card, hasTrigger: boolean, filterText: string, x: FilterCtx = {}): boolean {
  return matchFilter(parseFilter(lookFilter(filterText)), card, { ...x, hasTrigger })
}

/** Custo efetivo: base + "This Character gains +N cost". */
export function effCost(card: Card | undefined, effect: string | null | undefined): number {
  // O "+N cost" contínuo agora vem dos efeitos contínuos (VCard.cc, somado em costOf).
  void effect
  return card?.cost ?? 0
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
