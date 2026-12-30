/**
 * Texto das cartas em português, só para mostrar: o jogo continua lendo o texto original em inglês.
 *
 * Não é uma lista de cartas traduzidas: o texto dos efeitos segue um padrão fixo, e aqui estão os padrões.
 * Assim carta nova já sai traduzida. A frase que não couber em nenhum padrão aparece em inglês, inteira
 * (nunca meio a meio). Cobertura e exemplos: tests/unit/cardText.test.ts.
 * Ficam em inglês, como na carta impressa: nomes, tipos ({Straw Hat Crew}), atributos e as palavras-chave
 * que todo mundo usa ([Blocker], [Rush], [Trigger]…).
 */

import { ONE_PIECE } from '../../games/current'
import { cardPt } from '../../games/kit'

type G = 'm' | 'f'
/** Grupo nominal: texto sem artigo, gênero, plural e artigo definido (quando pede "o/a"). */
type NP = { t: string; g: G; p: boolean; def?: boolean }
/** imp = "Compre"; inf = "comprar" (depois de "você pode"). */
type Form = 'imp' | 'inf'

const TAGS: Record<string, string> = {
  'On Play': 'Ao jogar',
  'When Attacking': 'Ao atacar',
  'On Block': 'Ao bloquear',
  'On K.O.': 'Ao ser nocauteado',
  "On Your Opponent's Attack": 'No ataque do oponente',
  'End of Your Turn': 'Fim do seu turno',
  "End of Your Opponent's Turn": 'Fim do turno do oponente',
  'Activate: Main': 'Ativar: Principal',
  Main: 'Principal',
  'Once Per Turn': 'Uma vez por turno',
  'Your Turn': 'Seu turno',
  "Opponent's Turn": 'Turno do oponente',
  'Start of Your Turn': 'Começo do seu turno',
}
const KEYWORDS = /^(?:Blocker|Rush|Rush: Character|Double Attack|Banish|Unblockable|Trigger|Counter)$/

const COLORS: Record<string, [string, string]> = {
  red: ['vermelho', 'vermelha'],
  green: ['verde', 'verde'],
  blue: ['azul', 'azul'],
  purple: ['roxo', 'roxa'],
  black: ['preto', 'preta'],
  yellow: ['amarelo', 'amarela'],
}

/** Explicações entre parênteses (sempre as mesmas). */
const REMINDERS: [RegExp, string][] = [
  [/^This card can attack on the turn in which it is played\.?$/, 'Esta carta pode atacar no turno em que é jogada.'],
  [/^This card can attack Characters on the turn in which it is played\.?$/, 'Esta carta pode atacar Personagens no turno em que é jogada.'],
  [/^After your opponent declares an attack, you may rest this card to make it the new target of the attack\.?$/, 'Depois que o oponente declarar um ataque, você pode descansar esta carta para ela virar o novo alvo do ataque.'],
  [/^You may return the specified number of DON!! cards from your field to your DON!! deck\.?$/, 'Você pode devolver essa quantidade de DON!! do seu campo ao seu deck de DON!!.'],
  [/^You may rest the specified number of DON!! cards in your cost area\.?$/, 'Você pode descansar essa quantidade de DON!! da sua área de custo.'],
  [/^This card deals (\d+) damage\.?$/, 'Esta carta causa $1 de dano.'],
  [/^This card cannot be blocked\.?$/, 'Esta carta não pode ser bloqueada.'],
  [/^When this card deals damage, the target card is trashed without activating its Trigger\.?$/, 'Quando esta carta causa dano, a carta atingida vai para o lixo sem ativar o Trigger.'],
]

/* Nomes, tipos e etiquetas viram «n0», «t1», «q2», «a3», «k4», «g5» durante a tradução. */
const N = '«n\\d+»'
const T = '«t\\d+»'
const Q = '«q\\d+»'
const A = '«a\\d+»'
const K = '«k\\d+»'
const list = (x: string) => `${x}(?:(?:, | or |, or |/)${x})*`

const joinOr = (s: string) => s.replace(/, or | or |\//g, ' ou ')
const joinAnd = (s: string) => joinOr(s).replace(/, and | and /g, ' e ')

/* ---------- grupos nominais ---------- */

const NOUNS: [string, string, string, G][] = [
  // inglês, singular, plural, gênero ("s" no fim em inglês = plural)
  ['Leader or Character cards?', 'Líder ou Personagem', 'Líder ou Personagens', 'm'],
  ['Leaders? or Characters?', 'Líder ou Personagem', 'Líder ou Personagens', 'm'],
  ['Leader and Characters?(?: cards)?', 'Líder e Personagem', 'Líder e Personagens', 'm'],
  ['Leader and Stage cards?', 'Líder e Estágio', 'Líder e Estágios', 'm'],
  ['Leader or Stage cards?', 'Líder ou Estágio', 'Líder ou Estágios', 'm'],
  ['Character or Stage cards?', 'Personagem ou Estágio', 'Personagens ou Estágios', 'm'],
  ['Characters? or Stages?', 'Personagem ou Estágio', 'Personagens ou Estágios', 'm'],
  ['Event or Stage cards?', 'Evento ou Estágio', 'Eventos ou Estágios', 'm'],
  ['Characters? or DON!! cards?', 'Personagem ou DON!!', 'Personagens ou DON!!', 'm'],
  ['Leader or DON!! cards?', 'Líder ou DON!!', 'Líder ou DON!!', 'm'],
  ['Character cards?', 'carta de Personagem', 'cartas de Personagem', 'f'],
  ['Characters?', 'Personagem', 'Personagens', 'm'],
  ['Event cards?', 'carta de Evento', 'cartas de Evento', 'f'],
  ['Events?', 'Evento', 'Eventos', 'm'],
  ['Stage cards?', 'carta de Estágio', 'cartas de Estágio', 'f'],
  ['Stages?', 'Estágio', 'Estágios', 'm'],
  ['Leader cards?', 'Líder', 'Líderes', 'm'],
  ['Leaders?', 'Líder', 'Líderes', 'm'],
  ['DON!! cards?', 'DON!!', 'DON!!', 'm'],
  ['Life cards?', 'carta de Vida', 'cartas de Vida', 'f'],
  ['cards?', 'carta', 'cartas', 'f'],
]
const ADJ: Record<string, [string, string]> = {
  rested: ['descansado', 'descansada'],
  active: ['ativo', 'ativa'],
  'face-up': ['virado para cima', 'virada para cima'],
  'face-down': ['virado para baixo', 'virada para baixo'],
  given: ['anexado', 'anexada'],
  attached: ['anexado', 'anexada'],
  additional: ['a mais', 'a mais'],
  multicolored: ['multicolorido', 'multicolorida'],
}
const agree = (w: [string, string], g: G, p: boolean) => {
  const s = w[g === 'f' ? 1 : 0]
  if (!p || s === 'a mais') return s
  return s.split(' ')[0] === 'virado' || s.split(' ')[0] === 'virada' ? s.replace(/^(\S+)/, '$1s') : s === 'azul' ? 'azuis' : `${s}s`
}

/** De onde: sempre com preposição ("da sua mão"). */
const PLACE: [RegExp, string][] = [
  [/^ from your hand or trash/, ' da sua mão ou do seu lixo'],
  [/^ from your hand or from your trash/, ' da sua mão ou do seu lixo'],
  [/^ from your hand and trash/, ' da sua mão e do seu lixo'],
  [/^ from your trash or hand/, ' do seu lixo ou da sua mão'],
  [/^ from your hand or deck/, ' da sua mão ou do seu deck'],
  [/^ from (?:your|their) hand/, ' da sua mão'],
  [/^ from (?:your|their) trash/, ' do seu lixo'],
  [/^ from your opponent's trash/, ' do lixo do oponente'],
  [/^ from your opponent's hand/, ' da mão do oponente'],
  [/^ from the top of your deck/, ' do topo do seu deck'],
  [/^ from the top of your opponent's deck/, ' do topo do deck do oponente'],
  [/^ from the top of their deck/, ' do topo do próprio deck'],
  [/^ from the top of each of your and your opponent's Life(?: cards| area)?/, ' do topo da sua Vida e da Vida do oponente'],
  [/^ from the top of your or your opponent's Life(?: cards)?/, ' do topo da sua Vida ou da Vida do oponente'],
  [/^ from the top or bottom of your Life(?: cards| area)?/, ' do topo ou da base da sua Vida'],
  [/^ from the top or bottom of your opponent's Life(?: cards| area)?/, ' do topo ou da base da Vida do oponente'],
  [/^ from the top of your opponent's Life(?: cards| area)?/, ' do topo da Vida do oponente'],
  [/^ from the top of your Life(?: cards| area)?/, ' do topo da sua Vida'],
  [/^ from the top of their Life(?: cards| area)?/, ' do topo da própria Vida'],
  [/^ from your Life(?: cards| area)?/, ' da sua Vida'],
  [/^ from your opponent's Life(?: cards| area)?/, ' da Vida do oponente'],
  [/^ from your DON!! deck/, ' do seu deck de DON!!'],
  [/^ from their DON!! deck/, ' do próprio deck de DON!!'],
  [/^ from your deck/, ' do seu deck'],
  [/^ (?:from|on) your opponent's field/, ' do campo do oponente'],
  [/^ from (?:your|the) field/, ' do seu campo'],
  [/^ on your field/, ' no seu campo'],
  [/^ on their field/, ' no campo'],
  [/^ from their field/, ' do próprio campo'],
  [/^ on the field/, ' em campo'],
  [/^ in your cost area/, ' da sua área de custo'],
  [/^ in their cost area/, ' da área de custo'],
  [/^ in your hand/, ' na sua mão'],
  [/^ in their hand/, ' na mão'],
  [/^ in your opponent's hand/, ' na mão do oponente'],
  [/^ in your trash/, ' no seu lixo'],
  [/^ in their trash/, ' no lixo'],
  [/^ in your opponent's trash/, ' no lixo do oponente'],
  [/^ in your deck/, ' no seu deck'],
  [/^ from among them/, ' entre elas'],
  [/^ among them/, ' entre elas'],
]

const lm = (s?: string) => (!s ? '' : /more/.test(s) ? ' ou mais' : ' ou menos')
const less = (w?: string) => (w === 'less' ? ' ou menos' : w === 'more' ? ' ou mais' : '')
/** Quantidade contada numa comparação: "the number of your opponent's Life cards". */
const COUNT: [RegExp, string][] = [
  [/^your number of Life cards/, 'o número das suas cartas de Vida'],
  [/^the (?:total )?number of your opponent's Life cards/, 'o número de cartas de Vida do oponente'],
  [/^the (?:total )?number of your Life cards/, 'o número das suas cartas de Vida'],
  [/^the total number of your and your opponent's Life cards/, 'o total de cartas de Vida suas e do oponente'],
  [/^the total of your and your opponent's Life cards/, 'o total de cartas de Vida suas e do oponente'],
  [/^the number of DON!! cards on your opponent's field/, 'o número de DON!! no campo do oponente'],
  [/^the number of DON!! cards on your field/, 'o número de DON!! no seu campo'],
  [/^the number of DON!! cards given to (?:this|that) Character/, 'o número de DON!! anexados a este Personagem'],
  [/^the number of cards in your opponent's hand/, 'o número de cartas na mão do oponente'],
  [/^the number of cards in your hand/, 'o número de cartas na sua mão'],
  [/^the number of cards in your trash/, 'o número de cartas no seu lixo'],
]

type Mod = [RegExp, (m: RegExpExecArray, g: G, p: boolean) => string | null]
const costOf = (base: string | undefined, n: string, w?: string) => `custo ${base ? 'base ' : ''}${n}${less(w)}`
const powOf = (base: string | undefined, n: string, w?: string) => `${n} de poder${base ? ' base' : ''}${less(w)}`
const MODS: Mod[] = [
  [/^(?: with|,? and| or with) (?:a )?(base |original )?cost of (\d+) (?:to|through) (\d+)/, (m) => `${/or/.test(m[0]) ? ' ou' : /and/.test(m[0]) ? ' e' : ''} com custo ${m[1] ? 'base ' : ''}de ${m[2]} a ${m[3]}`],
  [/^( with| and| or with| or) (?:a )?(base |original )?cost of (\d+)(?: or (less|more))?/, (m) => `${/or/.test(m[1]) ? ' ou' : /and/.test(m[1]) ? ' e' : ''} com ${costOf(m[2], m[3], m[4])}`],
  [/^( with| and| or with| or) (\d+)(?: or (less|more))? (base |original )?power(?: or (less|more))?/, (m) => `${/or/.test(m[1]) ? ' ou' : /and/.test(m[1]) ? ' e' : ''} com ${powOf(m[4], m[2], m[3] ?? m[5])}`],
  [/^,? with (\d+) to (\d+) (base )?power/, (m) => ` com ${m[1]} a ${m[2]} de poder${m[3] ? ' base' : ''}`],
  [/^( with| and) a (base )?power of (\d+)(?: or (less|more))?/, (m) => `${/and/.test(m[1]) ? ' e' : ''} com ${powOf(m[2], m[3], m[4])}`],
  [
    /^ with a (base )?cost (equal to or less than|equal to|less than) /,
    (m) => ` com custo${m[1] ? ' base' : ''} ${m[2] === 'equal to' ? 'igual a' : m[2] === 'less than' ? 'menor que' : 'igual ou menor que'} @COUNT`,
  ],
  [new RegExp(`^(?: with| and| or|,) (?:a )?types? including (${Q}(?: or ${Q})*)`), (m) => `${/^ and/.test(m[0]) ? ' e' : /^ or/.test(m[0]) ? ' ou' : ''} com tipo que inclui ${joinOr(m[1])}`],
  [new RegExp(`^( with| and) (?:a |an )?(${K}(?: or ${K})*)(?: effect)?`), (m) => `${/and/.test(m[1]) ? ' e' : ''} com ${joinOr(m[2])}`],
  [new RegExp(`^( with| and) (?:an? |the )?(${N}|«g\\d+») effect`), (m) => `${/and/.test(m[1]) ? ' e' : ''} com efeito ${m[2]}`],
  [new RegExp(`^ without (?:a |an )?(${K}|«g\\d+»)(?: effect)?`), (m) => ` sem ${m[1]}`],
  [/^ without a Counter/, () => ' sem Counter'],
  [/^ with a Counter/, () => ' com Counter'],
  [/^ with a (\d+) Counter/, (m) => ` com Counter de ${m[1]}`],
  [/^(?: with| and|,? with)? no base effect/, () => ' sem efeito base'],
  [new RegExp(`^ other than (?:your )?(${list(N)})`), (m) => `, exceto ${joinOr(m[1])},`],
  [new RegExp(`^ other than (?:a |the )?(${list(T)}) type(?: Characters| cards)?`), (m) => `, exceto do tipo ${joinOr(m[1])},`],
  [/^ other than this (Character|card|Leader|Stage)/, (m) => `, exceto ${THIS[m[1]].t},`],
  [new RegExp(`^ (?:with|and) the (${list(T)}) type`), (m) => ` do tipo ${joinOr(m[1])}`],
  [new RegExp(`^ (?:with|and|that has|that have) the (${list(A)}) attribute`), (m) => ` com o atributo ${joinOr(m[1])}`],
  [new RegExp(`^ (?:with|that has|that have) (?:a|the) (${list(A)}) attribute`), (m) => ` com o atributo ${joinOr(m[1])}`],
  [/^ (?:with|that has|that have) (?:a )?different (?:card )?names?(?: from each other)?/, () => ' com nomes diferentes'],
  [/^ (?:with|that has|that have) different costs/, () => ' com custos diferentes'],
  [/^ with (?:any|a|(\d+)(?: or more)?) DON!! cards? given/, (m) => ` com ${m[1] ? `${m[1]} ou mais ` : ''}DON!! anexado${m[1] ? 's' : ''}`],
  [/^ (given)/, (_m, g, p) => ` ${agree(ADJ.given, g, p)}`],
  [/^ with the chosen cost/, () => ' com o custo escolhido'],
  [/^ with the same name as [^.,]*?trashed (?:card|Character)/, () => ' com o mesmo nome da carta descartada'],
  [/^ (?:with|that has|that have) (\d+)( or more)? DON!! cards? given/, (m) => ` com ${m[1]}${lm(m[2])} DON!! anexados`],
  [/^ with a DON!! card given/, () => ' com DON!! anexado'],
  [new RegExp(`^ with both the (${T}) type and a (${K})`), (m) => ` do tipo ${m[1]} e com ${m[2]}`],
  [/^ that has (\d+) power or less/, (m) => ` com ${m[1]} de poder ou menos`],
  [/^ that is a different color than the returned Character/, () => ', de cor diferente da do Personagem devolvido'],
  [/^ except this Character/, () => ', exceto este Personagem,'],
  [/^ with a different card name/, () => ' com nome diferente'],
  [/^,? and the same card name as the trashed card/, () => ' e o mesmo nome da carta descartada,'],
  [/^, (?=with )/, () => ','],
  [/^ and different card names/, () => ' e nomes diferentes'],
]

const THIS: Record<string, NP> = {
  Character: { t: 'este Personagem', g: 'm', p: false },
  card: { t: 'esta carta', g: 'f', p: false },
  Leader: { t: 'este Líder', g: 'm', p: false },
  Stage: { t: 'este Estágio', g: 'm', p: false },
  Event: { t: 'este Evento', g: 'm', p: false },
  'Character card': { t: 'esta carta de Personagem', g: 'f', p: false },
}

/** Núcleo + complementos: "rested {T} type Characters with a cost of 4 or less from your hand". `n` = quantidade, se houver. */
function core(s: string, owner = '', many?: boolean): NP | null {
  let r = s
  const adj: [string, string][] = []
  let types = ''
  let attr = ''
  let names = ''
  for (;;) {
    let m = /^(rested|active|face-up|face-down|given|attached|additional|multicolored) /.exec(r)
    if (m) {
      adj.push(ADJ[m[1]])
      r = r.slice(m[0].length)
      continue
    }
    m = /^(red|green|blue|purple|black|yellow)(?: or (red|green|blue|purple|black|yellow))? /.exec(r)
    if (m) {
      const [a, b] = [COLORS[m[1]], m[2] ? COLORS[m[2]] : null]
      adj.push(b ? [`${a[0]} ou ${b[0]}`, `${a[1]} ou ${b[1]}`] : a)
      r = r.slice(m[0].length)
      continue
    }
    m = new RegExp(`^(${list(T)}) type `).exec(r)
    if (m) {
      types += ` do tipo ${joinOr(m[1])}`
      r = r.slice(m[0].length)
      continue
    }
    m = new RegExp(`^(${list(A)}) attribute `).exec(r)
    if (m) {
      attr += ` com o atributo ${joinOr(m[1])}`
      r = r.slice(m[0].length)
      continue
    }
    break
  }
  let head: { t: string; g: G; p: boolean } | null = null
  // "[Nami]", "[Nami] or [Zoro]", "[Nami] cards", "{T} type Characters or [Nami]"
  let m = new RegExp(`^(${list(N)})(?: (Characters?|Leader|cards?|Character cards?)(?![\\w]))?`).exec(r)
  if (m) {
    names = joinOr(m[1])
    const p = many ?? /s$/.test(m[2] ?? '')
    const base = /Character/.test(m[2] ?? '') ? ['Personagem', 'Personagens', 'm'] : m[2] === 'Leader' ? ['Líder', 'Líderes', 'm'] : ['carta', 'cartas', 'f']
    head = { t: `${base[p ? 1 : 0]} ${names}`, g: base[2] as G, p }
    r = r.slice(m[0].length)
  } else {
    for (const [en, sg, pl, g] of NOUNS) {
      m = new RegExp(`^${en}(?![\\w])`).exec(r)
      if (!m) continue
      const p = many ?? (/s$/.test(m[0]) && !/^Leader(?:s)? or Character cards$/.test(m[0]))
      head = { t: p ? pl : sg, g, p }
      r = r.slice(m[0].length)
      break
    }
  }
  if (!head) return null
  let t = head.t
  for (const a of adj) t += ` ${/ ou /.test(a[0]) ? a[head.g === 'f' ? 1 : 0] : agree(a, head.g, head.p)}`
  t += types + owner + attr
  // "… or [Nami]" / "… or {T} type Characters"
  while (r) {
    const pl = PLACE.find(([x]) => x.test(r))
    if (pl) {
      t += pl[1]
      r = r.replace(pl[0], '')
      continue
    }
    let hit = false
    for (const [x, f] of MODS) {
      const mm = x.exec(r)
      if (!mm) continue
      let v = f(mm, head.g, head.p)
      if (v == null) continue
      let rest = r.slice(mm[0].length)
      if (v.includes('@COUNT')) {
        const c = COUNT.find(([y]) => y.test(rest))
        if (!c) continue
        v = v.replace('@COUNT', c[1])
        rest = rest.replace(c[0], '')
      }
      t += v
      r = rest
      hit = true
      break
    }
    if (hit) continue
    const or = /^,? (or|and) (.+)$/.exec(r)
    if (or) {
      const own = /^(?:up to |all |\d+ |your |this |an? )/.test(or[2])
      const o = own ? np(or[2]) : core(or[2], owner, head.p)
      if (!o) return null
      t += ` ${or[1] === 'or' ? 'ou' : 'e'} ${own ? withArt(o) : o.t}`
      r = ''
      continue
    }
    return null
  }
  return { t: tidy(t), g: head.g, p: head.p }
}

const tidy = (s: string) => s.replace(/,(?=,|\.|;|:|$)/g, '').replace(/ +/g, ' ').replace(/,\s*,/g, ',').replace(/, (ou|e) com /g, ' $1 com ').trim()
const art = (n: NP) => (n.g === 'f' ? 'a' : 'o') + (n.p ? 's' : '')

/** Grupo com quantidade e dono. O texto já sai pronto para ser objeto ou sujeito. */
function np(s0: string): NP | null {
  const s = s0.trim().replace(/^your 1 /, 'your ')
  let m = /^this (Character card|Character|card|Leader|Stage|Event)(?: card)?$/.exec(s)
  if (m) return THIS[m[1]]
  m = /^this (Character card|Character|card)((?: in| from) your (?:hand|trash))$/.exec(s)
  if (m) {
    const b = THIS[m[1]]
    return { ...b, t: b.t + PLACE.find(([x]) => x.test(m![2]))![1] }
  }
  m = /^(?:one|any|none) of (your opponent's|your) (.+)$/.exec(s)
  if (m) {
    const c = core(m[2], m[1] === 'your' ? '' : ' do oponente', true)
    if (!c) return null
    const fem = c.g === 'f'
    const w = /^none/.test(s) ? (fem ? 'nenhuma' : 'nenhum') : /^any/.test(s) ? (fem ? 'alguma' : 'algum') : fem ? 'uma' : 'um'
    return { t: `${w} ${fem ? 'das' : 'dos'} ${m[1] === 'your' ? (fem ? 'suas ' : 'seus ') : ''}${c.t}`, g: c.g, p: false }
  }
  m = /^up to (\d+) each of your opponent's Leader and Character cards$/.exec(s)
  if (m) return { t: `até ${m[1]} Líder e até ${m[1]} Personagem do oponente`, g: 'm', p: true }
  m = /^(?:this Leader (or|and) )(.+)$/.exec(s)
  if (m) {
    const o = np(m[2])
    return o && { t: `este Líder ${m[1] === 'or' ? 'ou' : 'e'} ${withArt(o)}`, g: 'm', p: m[1] === 'and' }
  }
  m = /^this Character (or|and) (.+)$/.exec(s)
  if (m) {
    const o = np(m[2])
    return o && { t: `este Personagem ${m[1] === 'or' ? 'ou' : 'e'} ${withArt(o)}`, g: 'm', p: m[1] === 'and' }
  }
  m = /^(?:that|the (?:selected|revealed|chosen|trashed|played)) (Character|card|Leader|Event)(?: card)?$/.exec(s)
  if (m) return m[1] === 'card' ? { t: 'essa carta', g: 'f', p: false } : { t: `esse ${{ Character: 'Personagem', Leader: 'Líder', Event: 'Evento' }[m[1]]}`, g: 'm', p: false }
  if (/^the selected Characters$/.test(s)) return { t: 'esses Personagens', g: 'm', p: true }

  // "all of your opponent's …" / "all …"
  m = /^(?:all(?: of)?|each of) (?:(your opponent's|your|the) )?(.+)$/.exec(s)
  if (m) {
    const c = core(m[2], m[1] === "your opponent's" ? ' do oponente' : '', true)
    if (!c) return null
    const both = /^Líder(?:es)? (?:e|ou) (?=Personagens)/.exec(c.t)
    if (both) return { t: `o ${m[1] === 'your' ? 'seu ' : ''}Líder e todos os ${m[1] === 'your' ? 'seus ' : ''}${c.t.slice(both[0].length)}`, g: 'm', p: true }
    return { t: `${c.g === 'f' ? 'todas as' : 'todos os'} ${m[1] === 'your' ? (c.g === 'f' ? 'suas ' : 'seus ') : ''}${c.t}`, g: c.g, p: true }
  }
  m = /^(up to )?any number of (.+)$/.exec(s)
  if (m) {
    const c = core(m[2], '', true)
    return c && { t: `qualquer quantidade de ${c.t}`, g: c.g, p: true }
  }
  // "up to 1 of your opponent's …", "2 of your …", "up to a total of 3 of …"
  m = /^(up to )?(?:a total of )?(\d+|any number)( or (?:more|less|fewer))?(?: total)?(?: of (your opponent's|your|their|the))? (.+)$/.exec(s)
  if (m) {
    const one = m[2] === '1' && !m[3]
    const q = `${m[1] ? 'até ' : ''}${m[2] === 'any number' ? 'qualquer quantidade' : m[2]}${lm(m[3])}`
    if (m[4]) {
      // "dos seus Personagens": o grupo fica no plural, menos Líder (só existe um).
      const lead = /(?:^| )Leaders?\b(?! (?:or|and) (?:Char|Stage|DON))/.test(m[5]) && !/Character|Stage/.test(m[5])
      const c = core(m[5], m[4] === "your opponent's" ? ' do oponente' : '', !lead)
      if (!c) return null
      const t = c.t
      if (lead) return { t: `${q} ${m[4] === 'your' ? 'Líder seu' : 'Líder'}${t.slice(5)}`, g: 'm', p: false }
      const both = /^Líder(?:es)? (?:ou|e) (Personagens|Estágios|DON!!)/.exec(c.t)
      if (both) {
        const my = m[4] !== "your opponent's"
        return { t: `${q} entre ${my ? 'o seu' : 'o'} Líder e ${my ? 'os seus' : 'os'} ${both[1]}${c.t.slice(both[0].length)}`, g: 'm', p: !one }
      }
      const of = c.g === 'f' ? 'das' : 'dos'
      return { t: `${q} ${of} ${m[4] === 'your' || m[4] === 'their' ? (c.g === 'f' ? 'suas ' : 'seus ') : ''}${t}`, g: c.g, p: !one }
    }
    const c = core(m[5], '', !one)
    if (!c) return null
    return { t: `${q}${m[2] === 'any number' ? ' de' : ''} ${c.t}`, g: c.g, p: !one }
  }
  m = /^(your opponent's|your|their) (.+)$/.exec(s)
  if (m) {
    const c = core(m[2], m[1] === "your opponent's" ? ' do oponente' : '')
    if (!c) return null
    if (m[1] !== "your opponent's") return { t: `${c.g === 'f' ? 'sua' : 'seu'}${c.p ? 's' : ''} ${c.t}`, g: c.g, p: c.p }
    return { ...c, def: true }
  }
  m = /^(?:an?|any|another) (.+)$/.exec(s)
  if (m) {
    const c = core(m[1], '', false)
    if (!c) return null
    return { t: `${/^another/.test(s) ? (c.g === 'f' ? 'outra' : 'outro') : c.g === 'f' ? 'uma' : 'um'} ${c.t}`, g: c.g, p: false }
  }
  m = /^the (.+)$/.exec(s)
  const c = core(m ? m[1] : s)
  return c && (m ? { ...c, def: true } : c)
}
const withArt = (n: NP) => (n.def ? `${art(n)} ${n.t}` : n.t)
/** "a este Personagem", "ao Líder do oponente", "à sua carta" (crase só com artigo). */
const to = (n: NP) => (n.def ? `${n.g === 'f' ? 'à' : 'ao'}${n.p ? 's' : ''} ${n.t}` : /^(?:seus?|sua|suas) /.test(n.t) ? `${n.g === 'f' ? 'à' : 'ao'}${n.p ? 's' : ''} ${n.t}` : `a ${n.t}`)
const of = (n: NP) => {
  if (n.def) return `d${art(n)} ${n.t}`
  if (/^(?:est|ess)[ea]s? /.test(n.t)) return `d${n.t}`
  if (/^(?:seus?|suas?) /.test(n.t)) return `d${art(n)} ${n.t}`
  return `de ${n.t}`
}

/* ---------- duração ---------- */
const DUR: [RegExp, string][] = [
  [/,? during this turn$/, ' durante este turno'],
  [/,? during this battle$/, ' durante esta batalha'],
  [/,? until the start of your next turn$/, ' até o começo do seu próximo turno'],
  [/,? until the end of your opponent's next turn$/, ' até o fim do próximo turno do oponente'],
  [/,? until the end of your next turn$/, ' até o fim do seu próximo turno'],
  [/,? until the end of your opponent's next End Phase$/, ' até o fim da próxima Fase Final do oponente'],
  [/,? until the start of your opponent's next turn$/, ' até o começo do próximo turno do oponente'],
  [/,? during your opponent's next turn$/, ' durante o próximo turno do oponente'],
  [/,? during your turn$/, ' durante o seu turno'],
  [/,? during your opponent's turn$/, ' durante o turno do oponente'],
  [/,? at the end of this turn$/, ' no fim deste turno'],
  [/,? at the end of this battle$/, ' no fim desta batalha'],
  [/,? at the start of your next turn$/, ' no começo do seu próximo turno'],
  [/,? according to the rules$/, ', de acordo com as regras'],
  [/,? on (?:the|this) turn in which it is played$/, ' no turno em que é jogado'],
  [/,? instead$/, ' em vez disso'],
  [/,? in any order$/, ' em qualquer ordem'],
  [/,? face-up$/, ' com a face para cima'],
  [/,? face-down$/, ' com a face para baixo'],
]

/* ---------- lugares de destino ---------- */
const DEST: [RegExp, string][] = [
  [/^at the bottom of (?:your|the|their) deck$/, 'na base do deck'],
  [/^at the bottom of the owner's deck$/, 'na base do deck do dono'],
  [/^at the top of your deck$/, 'no topo do seu deck'],
  [/^(?:at|on) (?:the )?top or bottom of (?:your|the|their) deck$/, 'no topo ou na base do deck'],
  [/^at the top or bottom of the owner's deck$/, 'no topo ou na base do deck do dono'],
  [/^at the top or bottom of your opponent's deck$/, 'no topo ou na base do deck do oponente'],
  [/^at the bottom of your opponent's deck$/, 'na base do deck do oponente'],
  [/^at the top or bottom of (?:the|your) Life cards$/, 'no topo ou na base da Vida'],
  [/^at the top or bottom of the owner's Life cards$/, 'no topo ou na base da Vida do dono'],
  [/^at the top or bottom of your opponent's Life cards$/, 'no topo ou na base da Vida do oponente'],
  [/^at the top of your Life cards$/, 'no topo da sua Vida'],
  [/^back in your Life area$/, 'de volta na sua Vida'],
  [/^in the trash$/, 'no lixo'],
]
const ADD_TO: [RegExp, string][] = [
  [/^your hand$/, 'à sua mão'],
  [/^the owner's hand$/, 'à mão do dono'],
  [/^their hand$/, 'à própria mão'],
  [/^the top of your Life(?: cards| area)?$/, 'ao topo da sua Vida'],
  [/^the top or bottom of your Life(?: cards| area)?$/, 'ao topo ou à base da sua Vida'],
  [/^the top of your opponent's Life(?: cards| area)?$/, 'ao topo da Vida do oponente'],
  [/^the top or bottom of your opponent's Life(?: cards| area)?$/, 'ao topo ou à base da Vida do oponente'],
  [/^the top of (?:the owner's|their) Life(?: cards| area)?$/, 'ao topo da Vida do dono'],
  [/^the top or bottom of the owner's Life(?: cards| area)?$/, 'ao topo ou à base da Vida do dono'],
  [/^the bottom of your deck$/, 'à base do seu deck'],
  [/^the owner's deck$/, 'ao deck do dono'],
  [/^your DON!! deck$/, 'ao seu deck de DON!!'],
  [/^their DON!! deck$/, 'ao próprio deck de DON!!'],
]
const find = (l: [RegExp, string][], s: string) => l.find(([x]) => x.test(s))?.[1] ?? null

/* ---------- condições ("If …") ---------- */
const CONDS: [RegExp, (m: RegExpExecArray) => string | null][] = [
  [/^you do$/, () => 'fizer isso'],
  [/^you do not$/, () => 'não fizer isso'],
  [/^they do not$/, () => 'ele não fizer isso'],
  [/^they do$/, () => 'ele fizer isso'],
  [/^you have (\d+)( or (?:less|more|fewer))? cards in your hand$/, (m) => `você tiver ${m[1]}${lm(m[2])} cartas na mão`],
  [/^(your opponent|you) (?:has|have) more DON!! cards on (?:their|your) field than (?:you|your opponent)$/, (m) => (m[1] === 'you' ? 'você tiver mais DON!! no campo que o oponente' : 'o oponente tiver mais DON!! no campo que você')],
  [/^(?:the number of DON!! cards on your field is) equal to or less than the number on your opponent's field$/, () => 'o número de DON!! no seu campo for igual ou menor que o do oponente'],
  [/^the number of DON!! cards on your field is at least (\d+) less than the number on your opponent's field$/, (m) => `você tiver pelo menos ${m[1]} DON!! a menos no campo que o oponente`],
  [/^the number of your Life cards is equal to or less than the number of your opponent's Life cards$/, () => 'você tiver a mesma quantidade ou menos cartas de Vida que o oponente'],
  [/^you have (less|fewer|more) Life cards than your opponent$/, (m) => `você tiver ${m[1] === 'more' ? 'mais' : 'menos'} cartas de Vida que o oponente`],
  [/^your opponent has more Life cards than you$/, () => 'o oponente tiver mais cartas de Vida que você'],
  [/^you and your opponent have a total of (\d+)( or (?:less|more)) Life cards$/, (m) => `você e o oponente tiverem no total ${m[1]}${lm(m[2])} cartas de Vida`],
  [/^you have a total of (\d+)( or (?:less|more)) given DON!! cards$/, (m) => `você tiver no total ${m[1]}${lm(m[2])} DON!! anexados`],
  [/^you have any DON!! cards given$/, () => 'você tiver algum DON!! anexado'],
  [/^you have no other (.+)$/, (m) => {
    const n = core(m[1], '', false)
    return n && `você não tiver ${n.g === 'f' ? 'outra' : 'outro'} ${n.t}`
  }],
  [/^you (?:don't|do not) have (.+)$/, (m) => obj(m[1], (n) => `você não tiver ${n.t.replace(/^carta «/, 'a carta «')}`)],
  [/^your opponent has (.+)$/, (m) => obj(m[1], (n) => `o oponente tiver ${withArt(n)}`)],
  [/^there is (.+)$/, (m) => obj(m[1], (n) => `houver ${n.t}`)],
  [/^you only have (.+)$/, (m) => obj(m[1], (n) => `você só tiver ${n.t}`)],
  [/^the only Characters on your field are (.+)$/, (m) => obj(m[1], (n) => `você só tiver ${n.t} no campo`)],
  [new RegExp(`^your Leader has the (${list(T)}) type(?: or the (${A}) attribute)?$`), (m) => `seu Líder for do tipo ${joinOr(m[1])}${m[2] ? ` ou tiver o atributo ${m[2]}` : ''}`],
  [new RegExp(`^your Leader has the (${list(A)}) attribute$`), (m) => `seu Líder tiver o atributo ${joinOr(m[1])}`],
  [new RegExp(`^your Leader's type includes (${Q}(?: or ${Q})*)$`), (m) => `o tipo do seu Líder incluir ${joinOr(m[1])}`],
  [new RegExp(`^your Leader is (${list(N)})$`), (m) => `seu Líder for ${joinOr(m[1])}`],
  [/^your Leader is multicolored$/, () => 'seu Líder for multicolorido'],
  [/^your Leader is (rested|active)$/, (m) => `seu Líder estiver ${ADJ[m[1]][0]}`],
  [/^your Leader has (\d+) (base )?power or (less|more)$/, (m) => `seu Líder tiver ${powOf(m[2], m[1], m[3])}`],
  [/^this (Character|Leader|card) is (rested|active)$/, (m) => `${THIS[m[1]].t} estiver ${agree(ADJ[m[2]], THIS[m[1]].g, false)}`],
  [/^(this Character|this Leader|that Character) has (\d+) (base )?power or (less|more)$/, (m) => `${np(m[1])!.t} tiver ${powOf(m[3], m[2], m[4])}`],
  [/^this Character has a cost of (\d+)(?: or (less|more))?$/, (m) => `este Personagem tiver ${costOf(undefined, m[1], m[2])}`],
  [/^this Character (?:was|is) played on this turn$/, () => 'este Personagem tiver sido jogado neste turno'],
  [/^the revealed card has the chosen cost$/, () => 'a carta revelada tiver o custo escolhido'],
  [new RegExp(`^(?:that|the revealed) card's type includes (${Q})$`), (m) => `o tipo dessa carta incluir ${m[1]}`],
  [/^(?:that|the revealed) card is (.+)$/, (m) => obj(m[1], (n) => `essa carta for ${n.t}`)],
  [new RegExp(`^(?:that|the revealed) card has (?:the|a) (${list(T)}) type$`), (m) => `essa carta for do tipo ${joinOr(m[1])}`],
  [/^(?:that|the revealed) card has a cost of (\d+)(?: or (less|more))?$/, (m) => `essa carta tiver ${costOf(undefined, m[1], m[2])}`],
  [/^you have (?:a total of )?(\d+)( or (?:less|more)) cards in your (deck|trash)$/, (m) => `você tiver ${m[1]}${lm(m[2])} cartas no ${m[3] === 'deck' ? 'deck' : 'lixo'}`],
  [/^your opponent has (\d+)( or (?:less|more)) cards in their hand$/, (m) => `o oponente tiver ${m[1]}${lm(m[2])} cartas na mão`],
  [/^you have less (.+) than your opponent$/, (m) => obj(m[1], (n) => `você tiver menos ${n.t} que o oponente`)],
  [/^all of your DON!! cards are rested$/, () => 'todos os seus DON!! estiverem descansados'],
  [/^there are (.+)$/, (m) => obj(m[1], (n) => `houver ${n.t}`)],
  [/^(?:it|that card|this Character) has (\d+) (base )?power(?: or (less|more))?$/, (m) => `tiver ${powOf(m[2], m[1], m[3])}`],
  [/^you have a total of (\d+)( or (?:less|more)) cards in your Life area and hand$/, (m) => `você tiver no total ${m[1]}${lm(m[2])} cartas somando a Vida e a mão`],
  [/^(.+) would be removed from the field by your opponent$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse sair do campo por causa do oponente`)],
  [/^(.+) would be KO'd in battle during this turn$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse ser ${ko(n)} em batalha neste turno`)],
  [/^(.+) would leave the field$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse sair do campo`)],
  [/^this Character would be KO'd or would be removed from the field by your opponent's effect$/, () => 'este Personagem fosse ser nocauteado ou sair do campo por efeito do oponente'],
  [/^this Character would be removed from the field by your opponent's effect or KO'd$/, () => 'este Personagem fosse sair do campo por efeito do oponente ou ser nocauteado'],
  [/^you have (.+) that would be removed from the field by your opponent's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse sair do campo por efeito do oponente`)],
  [new RegExp(`^your Leader is (${N}) or multicolored$`), (m) => `seu Líder for ${m[1]} ou multicolorido`],
  [new RegExp(`^(your opponent's Leader|that Character) has the (${A}) attribute$`), (m) => `${m[1] === 'that Character' ? 'esse Personagem' : 'o Líder do oponente'} tiver o atributo ${m[2]}`],
  [/^your opponent's Leader has (\d+) power or more$/, (m) => `o Líder do oponente tiver ${m[1]} de poder ou mais`],
  [new RegExp(`^your Leader has (\\d+) power or more and the (${T}) type$`), (m) => `seu Líder tiver ${m[1]} de poder ou mais e for do tipo ${m[2]}`],
  [new RegExp(`^your Leader's card name includes (${Q})$`), (m) => `o nome do seu Líder incluir ${m[1]}`],
  [/^your Leader's colors include (red|green|blue|purple|black|yellow)$/, (m) => `seu Líder tiver a cor ${COLORS[m[1]][0]}`],
  [/^(?:the trashed card|that Character) has a cost of (\d+)(?: or (less|more))?$/, (m) => `${/^that/.test(m[0]) ? 'esse Personagem' : 'a carta descartada'} tiver ${costOf(undefined, m[1], m[2])}`],
  [/^a Character is rested by your effect$/, () => 'um Personagem for descansado por um efeito seu'],
  [/^your deck has 0 cards$/, () => 'seu deck estiver com 0 cartas'],
  [/^it is your second turn or later$/, () => 'já for o seu segundo turno ou depois'],
  [/^you have activated an Event with a base cost of (\d+) or more during this turn$/, (m) => `você tiver ativado um Evento com custo base ${m[1]} ou mais neste turno`],
  [/^your opponent's Character has been KO'd during this turn$/, () => 'um Personagem do oponente tiver sido nocauteado neste turno'],
  [/^the number of (?:your Characters|cards in your hand) is at least (\d+) less than the number (?:of your opponent's Characters|in your opponent's hand)$/, (m) => `você tiver pelo menos ${m[1]} ${/hand/.test(m[0]) ? 'cartas a menos na mão' : 'Personagens a menos'} que o oponente`],
  [/^the total cost of your Characters is (\d+) or more$/, (m) => `a soma dos custos dos seus Personagens for ${m[1]} ou mais`],
  [/^the chosen Character has a cost equal to the number of DON!! cards given to it$/, () => 'o custo desse Personagem for igual ao número de DON!! anexados a ele'],
  [new RegExp(`^you have (${N}) with (\\d+) power or more on your field and there are no other (${N}) cards$`), (m) => `você tiver ${m[1]} com ${m[2]} de poder ou mais no seu campo e não houver outra carta ${m[3]}`],
  [/^either you or your opponent has 0 Life cards$/, () => 'você ou o oponente estiver com 0 cartas de Vida'],
  [/^you have (\d+)( or more) cards$/, (m) => `você tiver ${m[1]}${lm(m[2])} cartas`],
  [/^you have (\d+) or (\d+) or more DON!! cards on your field$/, (m) => `você tiver ${m[1]} ou então ${m[2]} ou mais DON!! no seu campo`],
  [/^you have no (.+)$/, (m) => obj(m[1], (n) => `você não tiver ${n.t.replace(/^carta «/, 'a carta «')}`)],
  [/^you have (.+)$/, (m) => obj(m[1], (n) => `você tiver ${withArt(n).replace(/^carta «/, 'a carta «')}`)],
  [/^you would take damage$/, () => 'você fosse levar dano'],
  // "would be …" (proteções)
  [/^(.+) would be removed from the field by your opponent's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse sair do campo por efeito do oponente`)],
  [/^(.+) would be removed from the field$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse sair do campo`)],
  [/^(.+) would be KO'd by your opponent's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse ser ${ko(n)} por efeito do oponente`)],
  [/^(.+) would be KO'd by an effect$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse ser ${ko(n)} por efeito`)],
  [/^(.+) would be KO'd in battle$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse ser ${ko(n)} em batalha`)],
  [/^(.+) would be KO'd$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse ser ${ko(n)}`)],
  [/^(.+) would be rested by your opponent's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} fosse ser ${agree(ADJ.rested, n.g, n.p)} por efeito do oponente`)],
]
const ko = (n: NP) => `nocautead${n.g === 'f' ? 'a' : 'o'}${n.p ? 's' : ''}`
const obj = (s: string, f: (n: NP) => string): string | null => {
  const n = np(s)
  return n && f(n)
}

function cond(s: string): string | null {
  for (const [x, f] of CONDS) {
    const m = x.exec(s)
    const r = m && f(m)
    if (r) return tidy(r)
  }
  for (const m of s.matchAll(/,? (and|or) (?:if )?/g)) {
    const a = cond(s.slice(0, m.index))
    if (!a) continue
    const rest = s.slice(m.index + m[0].length)
    const b = cond(rest) ?? (/^you have /.test(s) ? cond(`you have ${rest}`) : /^your opponent has /.test(s) ? cond(`your opponent has ${rest}`) : /^your Leader /.test(s) ? cond(`your Leader ${rest}`) : null)
    if (b) return `${a} ${m[1] === 'and' ? 'e' : 'ou'} ${b}`
  }
  return null
}

/* ---------- acontecimentos ("When …") ---------- */
const EVENTS: [RegExp, (m: RegExpExecArray) => string | null][] = [
  [/^(.+) (?:is|are) KO'd$/, (m) => obj(m[1], (n) => `${withArt(n)} ${n.p ? 'forem' : 'for'} ${ko(n)}`)],
  [/^(.+) (?:is|are) KO'd by your opponent's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} ${n.p ? 'forem' : 'for'} ${ko(n)} por efeito do oponente`)],
  [/^(.+) (?:is|are) KO'd by an effect$/, (m) => obj(m[1], (n) => `${withArt(n)} ${n.p ? 'forem' : 'for'} ${ko(n)} por efeito`)],
  [/^(.+) becomes rested$/, (m) => obj(m[1], (n) => `${withArt(n)} ficar ${agree(ADJ.rested, n.g, n.p)}`)],
  [/^(.+) becomes rested by your opponent's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} ficar ${agree(ADJ.rested, n.g, n.p)} por efeito do oponente`)],
  [/^(.+) (?:is|are) returned to your DON!! deck$/, (m) => obj(m[1], (n) => `${withArt(n)} ${n.p ? 'voltarem' : 'voltar'} ao seu deck de DON!!`)],
  [/^(.+) (?:is|are) removed from the field by your opponent's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} sair do campo por efeito do oponente`)],
  [/^(.+) (?:is|are) removed from the field by your effect$/, (m) => obj(m[1], (n) => `${withArt(n)} sair do campo por um efeito seu`)],
  [/^you play (.+)$/, (m) => obj(m[1], (n) => `você jogar ${withArt(n)}`)],
  [/^your opponent plays a Character using a Character's effect$/, () => 'o oponente jogar um Personagem pelo efeito de um Personagem'],
  [/^your opponent plays (.+)$/, (m) => obj(m[1], (n) => `o oponente jogar ${withArt(n)}`)],
  [/^you activate an Event$/, () => 'você ativar um Evento'],
  [/^this (Leader|Character)'s attack deals damage to your opponent's Life$/, (m) => `o ataque ${m[1] === 'Leader' ? 'deste Líder' : 'deste Personagem'} causar dano à Vida do oponente`],
  [/^(.+) (?:is|are) returned to your DON!! deck by your effect$/, (m) => obj(m[1], (n) => `${withArt(n)} ${n.p ? 'voltarem' : 'voltar'} ao seu deck de DON!! por um efeito seu`)],
  [/^(.+) is returned to the owner's hand by your effect$/, (m) => obj(m[1], (n) => `${withArt(n)} voltar à mão do dono por um efeito seu`)],
  [/^this (Leader|Character) attacks or is attacked$/, (m) => `${THIS[m[1]].t} atacar ou for atacado`],
  [/^this Leader or any of your Characters is given a DON!! card$/, () => 'este Líder ou algum dos seus Personagens receber um DON!!'],
  [new RegExp(`^you activate (?:a |an )?(${K}|Event)$`), (m) => `você ativar ${m[1] === 'Event' ? 'um Evento' : m[1]}`],
  [new RegExp(`^a (${K}) activates$`), (m) => `um ${m[1]} for ativado`],
  [/^(?:a |your )?card is trashed from your hand by an effect$/, () => 'uma carta da sua mão for descartada por efeito'],
  [new RegExp(`^a card is trashed from your hand by your (${T}) type card's effect$`), (m) => `uma carta da sua mão for descartada pelo efeito de uma carta sua do tipo ${m[1]}`],
  [/^a card is added to your hand from your Life$/, () => 'uma carta da sua Vida for para a sua mão'],
  [/^you draw a card outside of your Draw Phase$/, () => 'você comprar uma carta fora da sua Fase de Compra'],
  [/^(.+) (?:is|are) removed from the field by an effect$/, (m) => obj(m[1], (n) => `${withArt(n)} sair do campo por efeito`)],
  [/^(.+) (?:is|are) removed from the field$/, (m) => obj(m[1], (n) => `${withArt(n)} sair do campo`)],
  [/^(.+) is removed from the field by your opponent's effect or KO'd$/, (m) => obj(m[1], (n) => `${withArt(n)} sair do campo por efeito do oponente ou for ${ko(n)}`)],
  [/^(.+) becomes rested by your opponent's Character's effect$/, (m) => obj(m[1], (n) => `${withArt(n)} ficar ${agree(ADJ.rested, n.g, n.p)} pelo efeito de um Personagem do oponente`)],
  [/^(.+) attacks your opponent's Leader$/, (m) => obj(m[1], (n) => `${withArt(n)} atacar o Líder do oponente`)],
  [/^(.+) attacks or is attacked$/, (m) => obj(m[1], (n) => `${withArt(n)} atacar ou for atacado`)],
  [/^you only have (.+)$/, (m) => obj(m[1], (n) => `você só tiver ${n.t}`)],
  [/^a (.+) card is played from your trash$/, (m) => obj(`a ${m[1]} card`, (n) => `${n.t} for jogada do seu lixo`)],
  [/^your opponent attacks$/, () => 'o oponente atacar'],
  [/^your opponent activates an Event$/, () => 'o oponente ativar um Evento'],
  [/^your opponent activates (.+)$/, (m) => (new RegExp(`^(?:an? )?${K}$`).test(m[1]) ? `o oponente ativar ${m[1].replace(/^an? /, '')}` : null)],
  [/^this Character's attack deals damage to your opponent's Life$/, () => 'o ataque deste Personagem causar dano à Vida do oponente'],
  [/^this (Character|Leader) battles (?:and KO's )?your opponent's Character$/, (m) => `${THIS[m[1]].t} batalhar contra um Personagem do oponente`],
  [/^this Leader attacks or is attacked$/, () => 'este Líder atacar ou for atacado'],
  [/^you take damage$/, () => 'você levar dano'],
  [/^you deal damage to your opponent's Life$/, () => 'você causar dano à Vida do oponente'],
  [/^(?:a|1 or more) DON!! cards? (?:is|are) given to (.+)$/, (m) => obj(m[1], (n) => `um DON!! for anexado ${to(n)}`)],
  [/^a card is removed from your Life cards$/, () => 'uma carta sair da sua Vida'],
  [/^a card is removed from your or your opponent's Life cards$/, () => 'uma carta sair da sua Vida ou da Vida do oponente'],
  [/^a card is removed from your opponent's Life cards$/, () => 'uma carta sair da Vida do oponente'],
  [/^(?:a card|cards?) (?:is|are) trashed from your hand by (?:your effect|an effect)$/, () => 'uma carta da sua mão for descartada por efeito'],
  [/^your number of Life cards becomes (\d+)$/, (m) => `sua Vida chegar a ${m[1]} cartas`],
  [/^(.+) attacks$/, (m) => obj(m[1], (n) => `${withArt(n)} ${n.p ? 'atacarem' : 'atacar'}`)],
]
/** "your opponent activates an Event or [Blocker]": o sujeito vale para os dois lados. */
const evTail = (s: string, tail: string): string | null => {
  const v = /^your opponent activates /.exec(s)
  if (!v || /^(?:your|you|a|this) /.test(tail)) return event(tail)
  if (/^(?:an )?Event$/.test(tail)) return 'um Evento'
  return new RegExp(`^(?:an? )?${K}$`).test(tail) ? tail.replace(/^an? /, '') : null
}
function event(s: string): string | null {
  for (const [x, f] of EVENTS) {
    const m = x.exec(s)
    const r = m && f(m)
    if (r) return tidy(r)
  }
  const or = /,? or (?:when )?/.exec(s)
  if (or) {
    const [a, b] = [event(s.slice(0, or.index)), evTail(s, s.slice(or.index + or[0].length))]
    if (a && b) return `${a} ou ${b}`
  }
  return null
}

/* ---------- ações ---------- */
/** Verbos no imperativo e no infinitivo; o resto da frase vem da função. */
type Act = [RegExp, string, string, (m: RegExpExecArray) => string | null]
const o1 = (m: RegExpExecArray) => obj(m[1], withArt)
const ACTS: Act[] = [
  [/^KO or rest (.+)$/, 'nocauteie ou descanse', 'nocautear ou descansar', o1],
  [/^[Dd]raw up to (\d+) cards$/, 'compre', 'comprar', (m) => `até ${m[1]} cartas`],
  [/^[Tt]rash cards from the top of your Life cards until you have (\d+) Life cards?$/, 'coloque', 'colocar', (m) => `cartas do topo da sua Vida no lixo até ficar com ${m[1]}`],
  [/^[Tt]rash the same number of cards from your hand$/, 'descarte', 'descartar', () => 'a mesma quantidade de cartas da sua mão'],
  [/^[Tt]rash the same number of cards from the top of your deck as you did from your hand$/, 'coloque', 'colocar', () => 'no lixo, do topo do seu deck, a mesma quantidade de cartas que descartou da mão'],
  [/^[Dd]raw cards equal to the number (?:of cards trashed|you returned to your deck)$/, 'compre', 'comprar', (m) => (/trashed/.test(m[0]) ? 'a mesma quantidade de cartas que foi descartada' : 'a mesma quantidade de cartas que devolveu ao deck')],
  [/^[Rr]eturn all cards in your hand to your deck$/, 'devolva', 'devolver', () => 'todas as cartas da sua mão ao seu deck'],
  [/^[Rr]eturn (\d+) cards from your trash to your deck$/, 'devolva', 'devolver', (m) => `${m[1]} cartas do seu lixo ao seu deck`],
  [/^shuffle it$/, 'embaralhe', 'embaralhar', () => 'o deck'],
  [/^reorganize them$/, 'reordene', 'reordenar', () => 'essas cartas'],
  [/^take an extra turn after this one$/, 'jogue', 'jogar', () => 'mais um turno depois deste'],
  [/^[Ss]wap the base power of the selected (Characters|cards) with each other$/, 'troque', 'trocar', (m) => `entre si o poder base ${m[1] === 'cards' ? 'das cartas escolhidas' : 'dos Personagens escolhidos'}`],
  [/^[Ss]et the (base )?(power|cost) of (.+) to (\d+)$/, 'mude', 'mudar', (m) => obj(m[3], (n) => `para ${m[4]} o ${m[2] === 'power' ? 'poder' : 'custo'}${m[1] ? ' base' : ''} ${of(n)}`)],
  [/^[Rr]eturn (.+) to the owner's hand or the bottom of their deck$/, 'devolva', 'devolver', (m) => obj(m[1], (n) => `${withArt(n)} à mão ou à base do deck do dono`)],
  [/^[Rr]eturn (.+) to the bottom of the owner's deck$/, 'devolva', 'devolver', (m) => obj(m[1], (n) => `${withArt(n)} à base do deck do dono`)],
  [/^place it at the bottom of their deck$/, 'coloque', 'colocar', () => 'essa carta na base do deck do dono'],
  [/^return it to the owner's hand$/, 'devolva', 'devolver', () => 'essa carta à mão do dono'],
  [/^[Pp]lace (?:the opponent's Character you battled with) at the bottom of the owner's deck$/, 'coloque', 'colocar', () => 'o Personagem do oponente que batalhou com ele na base do deck do dono'],
  [/^place the 1 Character played by this effect at the bottom of the owner's deck$/, 'coloque', 'colocar', () => 'o Personagem jogado por este efeito na base do deck do dono'],
  [/^place them back in their Life area$/, 'coloque', 'colocar', () => 'essas cartas de volta na Vida dele'],
  [/^[Pp]lace (.+) at the top or bottom of their Life cards$/, 'coloque', 'colocar', (m) => obj(m[1], (n) => `${withArt(n)} no topo ou na base da Vida do dono`)],
  [/^return DON!! cards from your field to your DON!! deck until you have the same number of DON!! cards on your field as your opponent$/, 'devolva', 'devolver', () => 'DON!! do seu campo ao seu deck de DON!! até ter a mesma quantidade de DON!! no campo que o oponente'],
  [/^[Pp]lay 1 card$/, 'jogue', 'jogar', () => '1 dessas cartas'],
  [/^[Pp]lay 1 of the revealed cards$/, 'jogue', 'jogar', () => '1 das cartas reveladas'],
  [/^play the other card rested(?: if it has a cost of (\d+) or less)?$/, 'jogue', 'jogar', (m) => `a outra carta, já descansada${m[1] ? `, se ela tiver custo ${m[1]} ou menos` : ''}`],
  [/^[Gg]ive (.+?) (up to \d+(?: rested)? DON!! cards?)( each)?$/, 'anexe', 'anexar', (m) => {
    const [a, d] = [/^your Leader and (?:1 Character|all of your Characters)$/.test(m[1]) ? { t: /all/.test(m[1]) ? 'ao seu Líder e a todos os seus Personagens' : 'ao seu Líder e a 1 Personagem' } : obj(m[1], to), np(m[2])]
    return a && d && `${d.t} ${typeof a === 'string' ? a : a.t}${m[3] ? ' (cada)' : ''}`
  }],
  [/^[Gg]ive (?:your opponent's Leader and all of their Characters) (−\d+) power$/, 'dê', 'dar', (m) => `${m[1]} de poder ao Líder e a todos os Personagens do oponente`],
  [/^[Gg]ive (up to \d+)(?: total)? of your currently given DON!! cards to (.+)$/, 'passe', 'passar', (m) => obj(m[2], (n) => `${m[1].replace('up to', 'até')} dos DON!! já anexados às suas cartas para ${n.t}`)],
  [/^[Gg]ive (up to \d+) DON!! cards? from your opponent's cost area to (.+)$/, 'anexe', 'anexar', (m) => obj(m[2], (n) => `${m[1].replace('up to', 'até')} DON!! da área de custo do oponente ${to(n)}`)],
  [/^[Gg]ive (up to \d+) DON!! card from its owner's cost area to its owner's Leader or 1 of their Characters$/, 'anexe', 'anexar', (m) => `${m[1].replace('up to', 'até')} DON!! da área de custo do dono ao Líder do dono ou a 1 dos Personagens dele`],
  [/^activate this effect$/, 'ative', 'ativar', () => 'este efeito'],
  [/^[Aa]ctivate the («[gk]\d+») effect of (.+)$/, 'ative', 'ativar', (m) => obj(m[2], (n) => `o efeito ${m[1]} ${of(n)}`)],
  [/^add it$/, 'adicione', 'adicionar', () => 'essa carta'],
  [/^trash that card$/, 'coloque', 'colocar', () => 'essa carta no lixo'],
  [/^[Dd]raw (\d+) cards?$/, 'compre', 'comprar', (m) => `${m[1]} carta${m[1] === '1' ? '' : 's'}`],
  [/^[Dd]raw a card$/, 'compre', 'comprar', () => '1 carta'],
  [/^[Dd]raw cards? so that you have (\d+) cards in your hand$/, 'compre', 'comprar', (m) => `até ter ${m[1]} cartas na mão`],
  [/^KO (it|them)$/, 'nocauteie', 'nocautear', (m) => (m[1] === 'it' ? 'esse Personagem' : 'esses Personagens')],
  [/^KO (.+)$/, 'nocauteie', 'nocautear', o1],
  [/^[Rr]est (it|them)$/, 'descanse', 'descansar', (m) => (m[1] === 'it' ? 'essa carta' : 'essas cartas')],
  [/^[Rr]est (.+)$/, 'descanse', 'descansar', o1],
  [/^[Tt]rash (it|them)$/, 'coloque', 'colocar', (m) => (m[1] === 'it' ? 'essa carta no lixo' : 'essas cartas no lixo')],
  [/^[Tt]rash the rest$/, 'coloque', 'colocar', () => 'o resto no lixo'],
  [/^[Tt]rash your hand$/, 'descarte', 'descartar', () => 'a sua mão inteira'],
  [/^[Tt]rash (.+ from your hand)$/, 'descarte', 'descartar', o1],
  [/^[Tt]rash cards? from your hand until you have (\d+) cards in your hand$/, 'descarte', 'descartar', (m) => `cartas da sua mão até ficar com ${m[1]}`],
  [/^[Tt]rash (.+)$/, 'coloque', 'colocar', (m) => obj(m[1], (n) => `${withArt(n)} no lixo`)],
  [/^[Pp]lay (it|them|that card|this card)$/, 'jogue', 'jogar', (m) => ({ it: 'essa carta', them: 'essas cartas', 'that card': 'essa carta' })[m[1]] ?? 'esta carta'],
  [/^[Pp]lay (?:it|that card|the revealed card) (?:as )?rested$/, 'jogue', 'jogar', () => 'essa carta descansada'],
  [/^[Pp]lay (.+?),? (?:as )?rested$/, 'jogue', 'jogar', (m) => obj(m[1], (n) => `${withArt(n)}, já ${agree(ADJ.rested, n.g, n.p)}`)],
  [/^[Pp]lay (.+)$/, 'jogue', 'jogar', o1],
  [/^[Ss]et (it|them) as active$/, 'deixe', 'deixar', (m) => (m[1] === 'it' ? 'essa carta ativa' : 'essas cartas ativas')],
  [/^[Ss]et (.+) as active$/, 'deixe', 'deixar', (m) => obj(m[1], (n) => `${agree(ADJ.active, n.g, n.p)} ${withArt(n)}`)],
  [/^[Ll]ook at (.+)$/, 'olhe', 'olhar', o1],
  [/^[Rr]eveal (it|them)$/, 'revele', 'revelar', (m) => (m[1] === 'it' ? 'essa carta' : 'essas cartas')],
  [/^[Rr]eveal (.+)$/, 'revele', 'revelar', o1],
  [/^(?:[Aa]dd|[Pp]ut) (it|them|that card|the revealed card) to (.+)$/, 'adicione', 'adicionar', (m) => {
    const d = find(ADD_TO, m[2])
    return d && `${m[1] === 'them' ? 'essas cartas' : 'essa carta'} ${d}`
  }],
  [/^[Aa]dd (.+?) (?:as rested|rested)(?: from your DON!! deck)?$/, 'adicione', 'adicionar', (m) => obj(m[1], (n) => `${withArt(n)} ${agree(ADJ.rested, n.g, n.p)} do seu deck de DON!!`)],
  [/^[Aa]dd (.+?) as active(?: from your DON!! deck)?$/, 'adicione', 'adicionar', (m) => obj(m[1], (n) => `${withArt(n)} ${agree(ADJ.active, n.g, n.p)} do seu deck de DON!!`)],
  [/^[Aa]dd (.+) to (.+?)$/, 'adicione', 'adicionar', (m) => {
    const d = find(ADD_TO, m[2])
    return d && obj(m[1], (n) => `${withArt(n)} ${d}`)
  }],
  [/^[Aa]dd (.+)$/, 'adicione', 'adicionar', o1],
  [/^[Rr]eturn (.+) to (.+?)$/, 'devolva', 'devolver', (m) => {
    const d = find(ADD_TO, m[2])
    return d && (/^(?:it|them)$/.test(m[1]) ? `${m[1] === 'it' ? 'essa carta' : 'essas cartas'} ${d}` : obj(m[1], (n) => `${withArt(n)} ${d}`))
  }],
  [/^(?:[Pp]lace|[Pp]ut|[Rr]eturn) the (?:rest|remaining cards) (at .+)$/, 'coloque', 'colocar', (m) => {
    const d = find(DEST, m[1])
    return d && `o resto ${d}`
  }],
  [/^(?:[Pp]lace|[Pp]ut) (it|them|that card|the revealed card) ((?:at|back|in|on) .+)$/, 'coloque', 'colocar', (m) => {
    const d = find(DEST, m[2])
    return d && `${m[1] === 'them' ? 'essas cartas' : 'essa carta'} ${d}`
  }],
  [/^(?:[Pp]lace|[Pp]ut) (.+?) (at .+)$/, 'coloque', 'colocar', (m) => {
    const d = find(DEST, m[2])
    return d && obj(m[1], (n) => `${withArt(n)} ${d}`)
  }],
  [/^[Gg]ive ([−+]\d+) (power|cost) to (.+)$/, 'dê', 'dar', (m) => obj(m[3], (n) => `${m[1]} de ${m[2] === 'cost' ? 'custo' : 'poder'} ${to(n)}`)],
  [/^[Gg]ive (.+?) ([−+]\d+) (power|cost)$/, 'dê', 'dar', (m) => obj(m[1], (n) => `${m[2]} de ${m[3] === 'cost' ? 'custo' : 'poder'} ${to(n)}`)],
  [/^[Gg]ive (.+? DON!! cards?) to its owner's Leader or (\d+) of their Characters$/, 'anexe', 'anexar', (m) => obj(m[1], (n) => `${n.t} ao Líder do dono ou a ${m[2]} dos Personagens dele`)],
  [/^[Gg]ive (.+? DON!! cards?)(?: each)? to (.+)$/, 'anexe', 'anexar', (m) => {
    const a = np(m[1])
    const l = /^(your Leader) or (\d+ of your Characters)$/.exec(m[2])
    const b = l ? `ao seu Líder ou a ${np(l[2])!.t}` : obj(m[2], to)
    return a && b && `${a.t} ${b}`
  }],
  [/^[Tt]urn (.+?) (face-up|face-down)$/, 'vire', 'virar', (m) => obj(m[1], (n) => `${withArt(n)} para ${m[2] === 'face-up' ? 'cima' : 'baixo'}`)],
  [/^[Ss]huffle your deck$/, 'embaralhe', 'embaralhar', () => 'o seu deck'],
  [/^[Cc]hoose a cost$/, 'escolha', 'escolher', () => 'um custo'],
  [/^[Cc]hoose one$/, 'escolha', 'escolher', () => 'uma opção'],
  [/^(?:[Ss]elect|[Cc]hoose) (.+)$/, 'escolha', 'escolher', o1],
  [/^[Aa]ctivate this card's («[gk]\d+») effect$/, 'ative', 'ativar', (m) => `o efeito ${m[1]} desta carta`],
  [/^[Aa]ctivate (.+)$/, 'ative', 'ativar', o1],
  [/^[Nn]egate the effect of up to (\d+) of each of your opponent's Leader and Character cards$/, 'anule', 'anular', (m) => `o efeito de até ${m[1]} Líder e até ${m[1]} Personagem do oponente`],
  [/^[Nn]egate the effects? of (.+)$/, 'anule', 'anular', (m) => obj(m[1], (n) => `o efeito ${of(n)}`)],
  [/^[Dd]eal (\d+) damage to your opponent$/, 'cause', 'causar', (m) => `${m[1]} de dano ao oponente`],
  [/^take (\d+) damage$/, 'leve', 'levar', (m) => `${m[1]} de dano`],
  [/^[Cc]hange the (?:attack target|target of the attack) to (.+)$/, 'mude', 'mudar', (m) => obj(m[1], (n) => `o alvo do ataque para ${withArt(n)}`)],
  [/^make this Character the new target of the attack$/, 'faça', 'fazer', () => 'deste Personagem o novo alvo do ataque'],
]

/** Ganhos de um sujeito: "+1000 power", "[Rush]", "[Blocker] and +1 cost". */
function gain(s: string): string | null {
  const p = s.split(/,? and |, /)
  const out = p.map((x) => {
    let m = /^an additional (\+\d+) power$/.exec(x)
    if (m) return `mais ${m[1]} de poder`
    m = /^([+−]\d+) (power|cost|Counter)$/.exec(x)
    if (m) return `${m[1]} de ${m[2] === 'cost' ? 'custo' : m[2] === 'power' ? 'poder' : 'Counter'}`
    return new RegExp(`^${K}$`).test(x) ? x : null
  })
  return out.every(Boolean) ? joinAnd(out.slice(0, -1).join(', ') + (out.length > 1 ? ' e ' : '') + out[out.length - 1]) : null
}

/** Frases com sujeito. */
const STATES: [RegExp, (m: RegExpExecArray) => string | null][] = [
  [/^[Tt]his effect can be activated when (.+)$/, (m) => {
    const e = event(m[1])
    return e && `este efeito pode ser ativado quando ${e}`
  }],
  [/^[Tt]his effect can be activated at the start of your turn$/, () => 'este efeito pode ser ativado no começo do seu turno'],
  [/^this effect is negated$/, () => 'este efeito é anulado'],
  [/^(.+?)(?:'s|') effects? (?:is|are) negated$/, (m) => obj(m[1], (n) => `o efeito ${of(n)} fica anulado`)],
  [new RegExp(`^[Yy]our( opponent's)? («[gk]\\d+») effects are negated$`), (m) => (m[1] ? `os efeitos ${m[2]} do oponente ficam anulados` : `os seus efeitos ${m[2]} ficam anulados`)],
  [new RegExp(`^all of your (${N}) cards' base power and this Character's base power become (\\d+)$`), (m) => `o poder base de todas as suas cartas ${m[1]} e deste Personagem passa a ser ${m[2]}`],
  [/^this Character's base power becomes the same as (?:the power of )?your opponent's (attacking Leader or Character|Leader)$/, (m) => `o poder base deste Personagem fica igual ao do ${m[1] === 'Leader' ? 'Líder do oponente' : 'Líder ou Personagem atacante do oponente'}`],
  [/^your monocolored Leader's base power becomes (\d+)$/, (m) => `o poder base do seu Líder de uma só cor passa a ser ${m[1]}`],
  [/^(.+?) can attack Characters on the turn in which (?:it is|they are) played$/, (m) => obj(m[1], (n) => `${withArt(n)} ${pode(n)} atacar Personagens no turno em que ${n.p ? 'são jogados' : 'é jogado'}`)],
  [/^none of (.+?) can be KO'd by (your opponent's )?effects$/, (m) => obj(`none of ${m[1]}`, (n) => `${n.t} pode ser ${ko(n)} por efeitos${m[2] ? ' do oponente' : ''}`)],
  [new RegExp(`^your opponent cannot activate (up to \\d+|a) (${K}) Character that has (\\d+) (?:or (less|more) )?power(?: or (less|more))?$`), (m) => `o oponente não pode ativar o ${m[2]} de ${m[1] === 'a' ? 'um' : m[1].replace('up to', 'até')} Personagem com ${powOf(undefined, m[3], m[4] ?? m[5])}`],
  [new RegExp(`^(.+?) cannot activate (${K})$`), (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ativar ${m[2]}`)],
  [/^(.+?) cannot attack unless (your opponent has|there is) (.+)$/, (m) => {
    const [a, b] = [np(m[1]), np(m[3])]
    return a && b && `${withArt(a)} só ${pode(a)} atacar se ${m[2] === 'there is' ? 'houver' : 'o oponente tiver'} ${b.t}`
  }],
  [new RegExp(`^[Yy]our opponent cannot attack any card other than the Character (${N})$`), (m) => `o oponente só pode atacar o Personagem ${m[1]}`],
  [/^(.+?) cannot attack (your opponent's Characters .+)$/, (m) => {
    const [a, b] = [np(m[1]), np(m[2])]
    return a && b && `${withArt(a)} não ${pode(a)} atacar ${withArt(b)}`
  }],
  [/^(.+?) cannot be KO'd or rested by your opponent's effects$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${ko(n)} nem ${agree(ADJ.rested, n.g, n.p)} por efeitos do oponente`)],
  [/^(.+?) cannot be rested by your opponent's Leader and Character effects$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${agree(ADJ.rested, n.g, n.p)} por efeitos de Líder ou Personagem do oponente`)],
  [/^(.+?) cannot be KO'd by effects of (.+)$/, (m) => {
    const [a, b] = [np(m[1]), np(m[2].replace(/without the («a\d+») attribute/, 'without $1'))]
    return a && b && `${withArt(a)} não ${pode(a)} ser ${ko(a)} por efeitos ${of(b)}`
  }],
  [/^(.+?) cannot be removed from the field by your effects$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} sair do campo pelos seus efeitos`)],
  [/^this card in your hand cannot be played by effects$/, () => 'esta carta na sua mão não pode ser jogada por efeitos'],
  [/^[Yy]our opponent places (\d+) (cards|Events) from their trash at the bottom of their deck$/, (m) => `o oponente coloca ${m[1]} ${m[2] === 'cards' ? 'cartas' : 'Eventos'} do lixo dele na base do deck dele`],
  [/^(?:they|[Yy]our opponent must) (trash|place) (\d+) cards? from their hand( at the bottom of their deck)?$/, (m) => `${/^they/.test(m[0]) ? 'ele' : 'o oponente'} ${/^they/.test(m[0]) ? '' : 'precisa '}${m[1] === 'trash' ? (/^they/.test(m[0]) ? 'descarta' : 'descartar') : /^they/.test(m[0]) ? 'coloca' : 'colocar'} ${m[2]} carta${m[2] === '1' ? '' : 's'} da mão${m[3] ? ' na base do deck dele' : ''}`],
  [/^[Yy]our opponent returns (\d+) of their (active )?Characters to the owner's hand$/, (m) => `o oponente devolve ${m[1]} dos Personagens${m[2] ? ' ativos' : ''} dele à mão do dono`],
  [/^[Yy]our opponent returns all cards in their hand to their deck$/, () => 'o oponente devolve todas as cartas da mão ao deck dele'],
  [/^shuffles their deck$/, () => 'embaralha o deck dele'],
  [/^reveals their hand$/, () => 'revela a mão dele'],
  [/^[Yy]our opponent chooses (\d+) cards? from your hand$/, (m) => `o oponente escolhe ${m[1]} carta${m[1] === '1' ? '' : 's'} da sua mão`],
  [/^[Yy]our opponent reveals (that card|those cards)$/, (m) => `o oponente revela ${m[1] === 'that card' ? 'essa carta' : 'essas cartas'}`],
  [/^[Yy]our opponent may trash (\d+) card from the top of their Life cards$/, (m) => `o oponente pode colocar ${m[1]} carta do topo da Vida dele no lixo`],
  [/^[Yy]our opponent may return (\d+) of their active DON!! cards to their DON!! deck$/, (m) => `o oponente pode devolver ${m[1]} dos DON!! ativos dele ao deck de DON!! dele`],
  [/^[Yy]our opponent may add 1 DON!! card from their DON!! deck and set it as active$/, () => 'o oponente pode adicionar 1 DON!! do deck de DON!! dele e deixar esse DON!! ativo'],
  [/^[Yy]our opponent plays up to (\d+) Character card with a cost of (\d+) or less from their hand$/, (m) => `o oponente joga até ${m[1]} carta de Personagem com custo ${m[2]} ou menos da mão dele`],
  [/^[Yy]ou(?: and your opponent) trash cards from your hands until you each have (\d+) cards in your hands$/, (m) => `você e o oponente descartam cartas da mão até cada um ficar com ${m[1]}`],
  [/^you win the game$/, () => 'você vence a partida'],
  [/^you take (\d+) damage$/, (m) => `você leva ${m[1]} de dano`],
  [/^you lose at the end of the turn in which your deck becomes 0 cards$/, () => 'você perde no fim do turno em que seu deck ficar com 0 cartas'],
  [/^you win the game instead of losing$/, () => 'você vence a partida em vez de perder'],
  [/^[Uu]nder the rules of this game, you do not lose when your deck has 0 cards$/, () => 'pelas regras do jogo, você não perde quando seu deck fica com 0 cartas'],
  [/^[Uu]nder the rules of this game, your DON!! deck consists of (\d+) cards$/, (m) => `pelas regras do jogo, seu deck de DON!! tem ${m[1]} cartas`],
  [/^[Uu]nder the rules of this game, (also treat .+)$/, (m) => {
    const r = phrase(m[1], 'imp')
    return r && `pelas regras do jogo, ${r}`
  }],
  [/^(the next time you play .+? from your hand during this turn), the cost will be reduced by (\d+)$/, (m) => obj(m[1].replace(/^the next time you play /, '').replace(/ during this turn$/, ''), (n) => `na próxima vez que você jogar ${n.t} neste turno, o custo diminui em ${m[2]}`)],
  [/^[Tt]he cost of playing (.+) will be reduced by (\d+)$/, (m) => obj(m[1], (n) => `o custo para jogar ${n.t} diminui em ${m[2]}`)],
  [/^[Yy]our Character cards are played rested$/, () => 'suas cartas de Personagem entram em campo descansadas'],
  [/^[Tt]he selected cards will not become active in your opponent's next Refresh Phase$/, () => 'as cartas escolhidas não ficam ativas na próxima Fase de Desvirar do oponente'],
  [/^(.+?) will not become active in the next Refresh Phase$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${n.p ? 'ficam' : 'fica'} ${agree(ADJ.active, n.g, n.p)} na próxima Fase de Desvirar`)],
  [/^all Characters with a cost of (\d+) or less do not become active in your and your opponent's Refresh Phases$/, (m) => `nenhum Personagem com custo ${m[1]} ou menos fica ativo nas Fases de Desvirar, suas e do oponente`],
  [/^if you have any DON!! cards on your field, 1 DON!! card placed during your DON!! Phase is given to your Leader$/, () => 'se você tiver algum DON!! no campo, 1 dos DON!! colocados na sua Fase de DON!! é anexado ao seu Líder'],
  [/^[Tt]he Character played with this effect gains (.+)$/, (m) => {
    const g = gain(m[1])
    return g && `o Personagem jogado por este efeito ganha ${g}`
  }],
  [/^(?:[Aa]ll|All of your) (.+?) (?:in your hand )?without a Counter have a (\+\d+) Counter$/, (m) => obj(m[1].replace(/^of your /, ''), (n) => `todas as suas ${n.t.replace(/^carta /, 'cartas ')}${/in your hand/.test(m[0]) ? ' na mão' : ''} sem Counter têm Counter de ${m[2]}`)],
  [/^[Tt]he counter of all of your Character cards with (\d+) power in your hand becomes (\+\d+)$/, (m) => `o Counter de todas as suas cartas de Personagem com ${m[1]} de poder na mão passa a ser ${m[2]}`],
  [/^[Aa]pply each of the following effects based on the number of cards in your trash$/, () => 'aplique cada um destes efeitos conforme o número de cartas no seu lixo'],
  [new RegExp(`^if the selected card attacks during this turn, your opponent cannot activate (${K})$`), (m) => `se a carta escolhida atacar neste turno, o oponente não pode ativar ${m[1]}`],
  [new RegExp(`^your opponent cannot activate (${K}) whenever your Leader attacks$`), (m) => `o oponente não pode ativar ${m[1]} quando seu Líder atacar`],
  [new RegExp(`^your opponent cannot activate (${K}) when the card given these DON!! cards attacks$`), (m) => `o oponente não pode ativar ${m[1]} quando a carta que recebeu esses DON!! atacar`],
  [new RegExp(`^[Yy]our Leader and all of your Characters that do not have a type including (${Q}) have their effects negated$`), (m) => `o seu Líder e todos os seus Personagens sem tipo que inclui ${m[1]} ficam com os efeitos anulados`],
  [/^(.+?),? gains? (.+?)(?: for every (.+))?$/, (m) => {
    const g = gain(m[2])
    const n = subj(m[1])
    if (!g || !n) return null
    let every = ''
    if (m[3]) {
      const e = np(m[3])
      if (!e) return null
      every = ` para cada ${e.t}`
    }
    return `${withArt(n)} ${n.p ? 'ganham' : 'ganha'} ${g}${every}`
  }],
  [/^(.+?) cannot be KO'd in battle$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${ko(n)} em batalha`)],
  [new RegExp(`^(.+?) cannot be KO'd in battle by (${list(A)}) attribute (?:cards|Characters)$`), (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${ko(n)} em batalha por cartas com o atributo ${joinOr(m[2])}`)],
  [/^(.+?) cannot be KO'd in battle by Leaders$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${ko(n)} em batalha por Líderes`)],
  [/^(.+?) cannot be KO'd by (?:your opponent's )effects$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${ko(n)} por efeitos do oponente`)],
  [/^(.+?) cannot be KO'd by effects$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${ko(n)} por efeitos`)],
  [/^(.+?) cannot be KO'd$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${ko(n)}`)],
  [/^(.+?) cannot be removed from the field by your opponent's effects$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} sair do campo por efeitos do oponente`)],
  [/^(.+?) cannot be rested by your opponent's effects$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${agree(ADJ.rested, n.g, n.p)} por efeitos do oponente`)],
  [/^(.+?) cannot be rested$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} ser ${agree(ADJ.rested, n.g, n.p)}`)],
  [/^(.+?) cannot attack$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} atacar`)],
  [/^(.+?) cannot attack a Leader$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${pode(n)} atacar um Líder`)],
  [/^(.+?) can also attack (?:your opponent's )?active Characters$/, (m) => obj(m[1], (n) => `${withArt(n)} também ${pode(n)} atacar Personagens ativos`)],
  [/^(.+?) can attack Characters$/, (m) => obj(m[1], (n) => `${withArt(n)} ${pode(n)} atacar Personagens`)],
  [/^(.+?) will not become active in (your opponent's|your) next Refresh Phase$/, (m) => obj(m[1], (n) => `${withArt(n)} não ${n.p ? 'ficam' : 'fica'} ${agree(ADJ.active, n.g, n.p)} na ${m[2] === 'your' ? 'sua próxima Fase de Desvirar' : 'próxima Fase de Desvirar do oponente'}`)],
  [/^(.+?)(?:'s|') base power becomes (\d+)$/, (m) => obj(m[1], (n) => `o poder base ${of(n)} passa a ser ${m[2]}`)],
  [/^(.+?)(?:'s|') base power becomes the same as (.+?)(?:'s|') (base )?power$/, (m) => {
    const [a, b] = [np(m[1]), np(m[2])]
    return a && b && `o poder base ${of(a)} fica igual ao poder${m[3] ? ' base' : ''} ${of(b)}`
  }],
  [/^the base power of (.+) becomes (\d+)$/, (m) => obj(m[1], (n) => `o poder base ${of(n)} passa a ser ${m[2]}`)],
  [/^[Yy]our opponent trashes (.+?)(?: from their hand)?$/, (m) => (/from their hand$/.test(m[0]) ? obj(m[1], (n) => `o oponente descarta ${n.t} da mão`) : null)],
  [/^[Yy]our opponent places (.+?) from their hand at the bottom of their deck$/, (m) => obj(m[1], (n) => `o oponente coloca ${n.t} da mão na base do deck dele`)],
  [/^[Yy]our opponent (?:returns|places) (.+?) from their field to their DON!! deck$/, (m) => obj(m[1], (n) => `o oponente devolve ${n.t} do campo ao deck de DON!! dele`)],
  [/^[Yy]our opponent draws (\d+) cards?$/, (m) => `o oponente compra ${m[1]} carta${m[1] === '1' ? '' : 's'}`],
  [/^[Yy]our opponent chooses one$/, () => 'o oponente escolhe uma opção'],
  [/^[Yy]our opponent rests (.+)$/, (m) => obj(m[1].replace(/ of their /, ' of your '), (n) => `o oponente descansa ${n.t.replace(/seus /, 'próprios ').replace(/suas /, 'próprias ')}`)],
  [/^[Yy]our opponent adds (\d+) cards? from (?:the top of )?their Life cards to their hand$/, (m) => `o oponente adiciona ${m[1]} carta${m[1] === '1' ? '' : 's'} da própria Vida à mão`],
  [new RegExp(`^[Yy]our opponent cannot activate (?:a )?(${K})$`), (m) => `o oponente não pode ativar ${m[1]}`],
  [new RegExp(`^[Yy]our opponent cannot activate (?:a |the )?(${K}) (?:of|Character that has|if) (.+)$`), (m) => obj(m[2], (n) => `o oponente não pode ativar o ${m[1]} ${of(n)}`)],
  [/^[Yy]ou cannot play (.+?)(?: to your field)?$/, (m) => obj(m[1], (n) => `você não pode jogar ${n.t}`)],
  [/^[Yy]ou cannot play any (.+)$/, (m) => obj(m[1], (n) => `você não pode jogar nenhuma ${n.t}`)],
  [/^[Yy]ou cannot add Life cards to your hand using your own effects$/, () => 'você não pode adicionar cartas da Vida à mão com os seus próprios efeitos'],
  [/^[Yy]ou cannot set DON!! cards as active using Character effects$/, () => 'você não pode deixar DON!! ativos com efeitos de Personagem'],
  [/^[Yy]ou cannot draw cards using your own effects$/, () => 'você não pode comprar cartas com os seus próprios efeitos'],
  [/^[Yy]ou cannot attack a Leader$/, () => 'você não pode atacar um Líder'],
  [new RegExp(`^[Aa]lso treat this card's name as (${N}(?: and ${N})*)$`), (m) => `o nome desta carta também conta como ${joinAnd(m[1])}`],
  [new RegExp(`^[Uu]nder the rules of this game, you (?:can only include (.+) in your deck)$`), (m) => obj(m[1], (n) => `pelas regras do jogo, você só pode colocar ${n.t} no seu deck`)],
  [/^[Uu]nder the rules of this game, you may have any number of this card in your deck$/, () => 'pelas regras do jogo, você pode ter qualquer quantidade desta carta no seu deck'],
  [/^[Uu]nder the rules of this game, you cannot include (.+) in your deck$/, (m) => obj(m[1], (n) => `pelas regras do jogo, você não pode colocar ${n.t} no seu deck`)],
  [new RegExp(`^(.+?) (?:has|have) (${K})$`), (m) => obj(m[1], (n) => `${withArt(n)} ${n.p ? 'têm' : 'tem'} ${m[2]}`)],
]
const pode = (n: NP) => (n.p ? 'podem' : 'pode')
/** Sujeito: "this Character", "it", "Up to 1 of your …". */
const subj = (s: string) => (/^[Ii]t$/.test(s) ? { t: 'essa carta', g: 'f' as G, p: false } : /^[Tt]hey$/.test(s) ? { t: 'essas cartas', g: 'f' as G, p: true } : np(low(s)))
const low = (s: string) => (/^(?:This|That|Your|Up|All|Each|The|Another|An?|Any) /.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

const low1 = (s: string) => (/^(?:KO|DON!!)/.test(s) ? s : s[0].toLowerCase() + s.slice(1))
const PER: Record<string, string> = {
  'card trashed': 'carta descartada',
  "Character KO'd": 'Personagem nocauteado',
  'DON!! card given to that Character': 'DON!! anexado a esse Personagem',
}
const memo = new Map<string, string | null>()
/** Uma frase (sem ponto final, sem etiquetas na frente). null = não deu para traduzir inteira. */
function phrase(s0: string, form: Form): string | null {
  const s = low(s0.trim())
  const key = `${form}|${s}`
  if (memo.has(key)) return memo.get(key)!
  memo.set(key, null)
  const r = phrase0(s, form)
  const out = r && tidy(r)
  memo.set(key, out)
  return out
}
function phrase0(s: string, form: Form): string | null {
  if (!s) return null
  const one = oneOff(low1(s), form)
  if (one) return one
  let m = /^(?:Then|then),? (.+)$/.exec(s)
  if (m) {
    const r = phrase(m[1], form)
    if (r) return `depois, ${r}`
  }
  m = /, according to the rules$/.exec(s)
  if (m) {
    const r = phrase(s.slice(0, m.index), form)
    if (r) return `${r}, de acordo com as regras`
  }
  // Condição ou acontecimento na frente: tenta cada vírgula como fim.
  m = /^(If|if|When|when|Whenever) /.exec(s)
  if (m) {
    const body = s.slice(m[0].length)
    for (const c of body.matchAll(/, /g)) {
      const a = /f$/.test(m[1]) ? cond(body.slice(0, c.index)) : event(body.slice(0, c.index))
      const b = a && phrase(body.slice(c.index + 2), form)
      if (a && b) return `${/f$/.test(m[1]) ? 'se' : 'quando'} ${a}, ${b}`
    }
    for (const [x, pt] of DUR) {
      const a = x.exec(s)
      const r = a && oneOff(low1(s.slice(0, a.index)), form)
      if (r) return r + pt
    }
    return null
  }
  m = /^[Aa]t the end of this (turn|battle), (.+)$/.exec(s)
  if (m) {
    const r = phrase(m[2], form)
    return r && `no fim ${m[1] === 'turn' ? 'deste turno' : 'desta batalha'}, ${r}`
  }
  m = /^[Yy]ou (?:may|can) (.+)$/.exec(s)
  if (m) {
    const r = phrase(m[1], 'inf')
    if (r) return `você pode ${r}`
  }
  for (const [x, imp, inf, f] of ACTS) {
    const a = x.exec(s)
    const r = a && f(a)
    if (r) return `${form === 'imp' ? imp : inf} ${r}`
  }
  for (const [x, f] of STATES) {
    const a = x.exec(s)
    const r = a && f(a)
    if (r) return r
  }
  for (const [x, pt] of DUR) {
    const a = x.exec(s)
    const r = a && phrase(s.slice(0, a.index), form)
    if (r) return r + pt
  }
  // "… if you have 3 or less Life cards"
  for (const c of [...s.matchAll(/,? if /g)].reverse()) {
    const [a, b] = [phrase(s.slice(0, c.index), form), cond(s.slice(c.index + c[0].length))]
    if (a && b) return `${a} se ${b}`
  }
  // "… for every card trashed", "Draw 1 card when …"
  m = /^(.+?) for (?:every|each(?: of)?) (.+)$/.exec(s)
  if (m) {
    const [a, b] = [phrase(m[1], form), PER[m[2]] ?? np(m[2].replace(/^your (?=.*Characters)/, '1 of your '))?.t.replace(/^1 (?=d[oa]s )/, 'um ')]
    if (a && b) return `${a} para cada ${b}`
  }
  m = /^(.+) when (.+)$/.exec(s)
  if (m) {
    const [a, b] = [phrase(m[1], form), event(m[2])]
    if (a && b) return `${a} quando ${b}`
  }
  m = /^(?:until the end of your opponent's next turn|during your opponent's turn), (.+)$/i.exec(s)
  if (m) {
    const r = phrase(m[1], form)
    if (r) return `${/^until/i.test(s) ? 'até o fim do próximo turno do oponente' : 'durante o turno do oponente'}, ${r}`
  }
  // Duas ações na mesma frase.
  for (const c of s.matchAll(/(?:;|,)? and (?:then )?|; |, then |, /g)) {
    const a = phrase(s.slice(0, c.index), form)
    if (!a) continue
    const rest = s.slice(c.index + c[0].length)
    const g = gain(rest)
    // "… and gains [Rush]" / "… and cannot be K.O.'d": mesmo sujeito.
    if (/^(?:gains?|cannot) /.test(rest) && / /.test(c[0])) {
      const same = phrase(`this Character ${rest}`, form)
      if (same) return `${a} e ${same.replace(/^este Personagem /, '')}`
    }
    const b = phrase(rest, form)
    if (b) return `${a}${/, exceto [^,]*$/.test(a) && !/^[;,]/.test(c[0]) ? ',' : ''}${/and/.test(c[0]) ? (/then/.test(c[0]) ? ' e depois' : ' e') : c[0] === ', then ' ? ' e depois' : c[0][0]} ${pron(a, b)}`
    if (g) return `${a} e ${g}`
  }
  return null
}

/**
 * Frases que só existem numa carta ou duas. # = número, @ = nome, tipo ou palavra-chave; na tradução, #1, @2… dizem qual.
 * "imperativo|infinitivo " no começo quando a frase pode vir depois de "você pode".
 */
const ONE_OFF: Record<string, string> = {
  "KO up to # of your opponent's Characters with a total power of # or less": 'nocauteie|nocautear até #1 dos Personagens do oponente cujo poder somado seja #2 ou menos',
  "KO your opponent's Characters with a total cost of # or less": 'nocauteie|nocautear Personagens do oponente cujos custos somados sejam #1 ou menos',
  'place this card and # card from your hand at the bottom of your deck': 'coloque|colocar esta carta e #1 carta da sua mão na base do deck',
  'rest your Leader @': 'descanse|descansar o seu Líder @1',
  'set your Leader @ as active': 'deixe|deixar ativo o seu Líder @1',
  "draw # card if you have # or less cards in your hand and haven't drawn a card using this Leader's effect during this turn": 'compre|comprar #1 carta se tiver #2 ou menos cartas na mão e ainda não tiver comprado com o efeito deste Líder neste turno',
  'when your deck is reduced to #, you win the game instead of losing': 'quando seu deck ficar com #1 cartas, você vence a partida em vez de perder',
  'add up to # card from the top of your deck to the top of your Life cards instead of drawing # card': 'adicione|adicionar até #1 carta do topo do seu deck ao topo da sua Vida em vez de comprar #2 carta',
  'reveal a total of up to # @ or @ cards': 'revele|revelar no total até #1 cartas @1 ou @2',
  'reveal a total of up to # @ type Character cards or @': 'revele|revelar no total até #1 cartas entre Personagens do tipo @1 e @2',
  "at the end of a battle in which this Character battles your opponent's Character with a cost of # or less, place the opponent's Character you battled with at the bottom of the owner's deck": 'no fim de uma batalha entre este Personagem e um Personagem do oponente com custo #1 ou menos, coloque esse Personagem do oponente na base do deck do dono',
  "at the end of a battle in which this Character battles your opponent's Character, you may KO the opponent's Character you battled with": 'no fim de uma batalha entre este Personagem e um Personagem do oponente, você pode nocautear esse Personagem do oponente',
  "choose up to # of your opponent's Characters with a cost of # or less instead of a Character with a cost of # or less": 'escolha|escolher até #1 dos Personagens do oponente com custo #2 ou menos em vez de um com custo #3 ou menos',
  'if your Character with # power or more would be KO\'d, you may give that Character −# power during this turn instead of that Character being KO\'d': 'se seu Personagem com #1 de poder ou mais fosse ser nocauteado, você pode dar −#2 de poder a ele durante este turno em vez disso',
  "KO up to # of your opponent's Characters with a cost of # or less, or return it to the owner's hand": 'nocauteie|nocautear até #1 dos Personagens do oponente com custo #2 ou menos, ou devolva esse Personagem à mão do dono',
  'trash # @ type card from your hand or # @ from your hand or field': 'descarte|descartar #1 carta do tipo @1 da sua mão ou coloque no lixo #2 carta @2 da sua mão ou do seu campo',
  'rest this card and # of your @ cards': 'descanse|descansar esta carta e #1 das suas cartas @1',
  'rest this card and # of your DON!! cards': 'descanse|descansar esta carta e #1 dos seus DON!!',
  'this Character gains +# power during this turn for every # cards placed at the bottom of your deck': 'este Personagem ganha +#1 de poder durante este turno para cada #2 cartas colocadas na base do deck',
  'select up to # @ type card with a cost of # or less from your hand and play it or add it to the top of your Life cards face-up': 'escolha|escolher até #1 carta do tipo @1 com custo #2 ou menos da sua mão e jogue essa carta ou adicione ao topo da sua Vida com a face para cima',
  'select up to # @ type Character with a cost of # or less from your trash and play it or add it to the top of your Life cards face-up': 'escolha|escolher até #1 Personagem do tipo @1 com custo #2 ou menos do seu lixo e jogue essa carta ou adicione ao topo da sua Vida com a face para cima',
  "until the end of your opponent's next turn, none of the selected Characters can attack unless your opponent trashes # cards from their hand whenever they attack": 'até o fim do próximo turno do oponente, os Personagens escolhidos só podem atacar se o oponente descartar #1 cartas da mão a cada ataque',
  "play up to # @ from your hand with a cost of # or more that is equal to or less than the number of DON!! cards on your opponent's field": 'jogue|jogar até #1 carta @1 da sua mão com custo #2 ou mais que seja igual ou menor que o número de DON!! no campo do oponente',
  "select up to # of your opponent's Characters, and give # Character −# power and the other −# power": 'escolha|escolher até #1 dos Personagens do oponente e dê −#3 de poder a #2 deles e −#4 de poder ao outro',
  "if your Character @ would be KO'd by an effect, you may trash this Character instead": 'se seu Personagem @1 fosse ser nocauteado por efeito, você pode colocar este Personagem no lixo em vez disso',
  'this Character gains @, @ or @': 'este Personagem ganha @1, @2 ou @3',
  'when one of your Characters with the @ attribute and without @ is KO\'d, add up to # card from the top of your deck to the top of your Life cards': 'quando um dos seus Personagens com o atributo @1 e sem @2 for nocauteado, adicione até #1 carta do topo do seu deck ao topo da sua Vida',
  "rest up to # of your opponent's Characters with a cost of # or less and, if you don't have @, play up to # @ from your hand": 'descanse|descansar até #1 dos Personagens do oponente com custo #2 ou menos e, se você não tiver @1, jogue até #3 carta @2 da sua mão',
  "none of your Characters can be KO'd by effects": 'nenhum dos seus Personagens pode ser nocauteado por efeitos',
  "none of your Characters can be KO'd by your opponent's effects": 'nenhum dos seus Personagens pode ser nocauteado por efeitos do oponente',
  'KO any number of your @ type Characters with a cost of # or less': 'nocauteie|nocautear qualquer quantidade dos seus Personagens do tipo @1 com custo #1 ou menos',
  'if you have # or less active DON!! cards, you may rest any number of your DON!! cards': 'se você tiver #1 ou menos DON!! ativos, pode descansar qualquer quantidade dos seus DON!!',
  'up to # of your @ Characters gains @, @ or @': 'até #1 dos seus Personagens @1 ganha @2, @3 ou @4',
  "KO up to # of your opponent's Characters with a cost # or less": 'nocauteie|nocautear até #1 dos Personagens do oponente com custo #2 ou menos',
  "once per turn, this Character cannot be KO'd by your opponent's effects": 'uma vez por turno, este Personagem não pode ser nocauteado por efeitos do oponente',
  "this Character cannot be KO'd by effects of Characters without the @ attribute": 'este Personagem não pode ser nocauteado por efeitos de Personagens sem o atributo @1',
  "this Character cannot be KO'd in battle by Characters without the @ attribute": 'este Personagem não pode ser nocauteado em batalha por Personagens sem o atributo @1',
  "this Character cannot be KO'd in battle by @ attribute Leaders or Characters": 'este Personagem não pode ser nocauteado em batalha por Líderes ou Personagens com o atributo @1',
  'if your Leader has the @ type, you have # or less Life cards and your opponent has # or more rested cards, give this card in your hand −# cost': 'se seu Líder for do tipo @1, você tiver #1 ou menos cartas de Vida e o oponente tiver #2 ou mais cartas descansadas, dê −#3 de custo a esta carta na sua mão',
  "return up to # Character with a cost of # or less to the owner's hand or place it at the bottom of their deck": 'devolva|devolver até #1 Personagem com custo #2 ou menos à mão do dono ou coloque na base do deck do dono',
  "return up to # Character with a cost of # or less to the owner's hand or place it at the bottom of the owner's deck": 'devolva|devolver até #1 Personagem com custo #2 ou menos à mão do dono ou coloque na base do deck do dono',
  "if this Leader battles your opponent's Character during this turn, set this Leader as active": 'se este Líder batalhar contra um Personagem do oponente neste turno, deixe este Líder ativo',
  "if this Character battles your opponent's Character, set this card as active": 'se este Personagem batalhar contra um Personagem do oponente, deixe esta carta ativa',
  "this effect can be activated when your opponent plays a Character with a base cost of # or more, or when your opponent plays a Character using a Character's effect": 'este efeito pode ser ativado quando o oponente jogar um Personagem com custo base #1 ou mais, ou quando jogar um Personagem pelo efeito de um Personagem',
  'for every DON!! card rested this way, this Leader or up to # of your @ type Characters gains +# power during this battle': 'para cada DON!! descansado assim, este Líder ou até #1 dos seus Personagens do tipo @1 ganha +#2 de poder durante esta batalha',
  "for every @ type card on your field, give up to # of your opponent's Characters −# power during this turn": 'para cada carta do tipo @1 no seu campo, dê −#2 de poder a até #1 dos Personagens do oponente durante este turno',
  'if you have any DON!! cards on your field, # DON!! card placed during your DON!! Phase is given to your Leader': 'se você tiver algum DON!! no campo, #1 dos DON!! colocados na sua Fase de DON!! é anexado ao seu Líder',
  'under the rules of this game, you cannot include Events with a cost of # or more in your deck and at the start of the game, play up to # @ type Stage card from your deck': 'pelas regras do jogo, você não pode colocar Eventos com custo #1 ou mais no seu deck e, no começo da partida, joga até #2 carta de Estágio do tipo @1 do seu deck',
  'play up to # black @ type Character card with a cost equal to or less than the number of DON!! cards on your field from your hand': 'jogue|jogar até #1 carta de Personagem preta do tipo @1 da sua mão com custo igual ou menor que o número de DON!! no seu campo',
  "give up to # of your opponent's # cost Characters −# power": 'dê|dar −#3 de poder a até #1 dos Personagens do oponente com custo #2',
  "give −# power during this turn to up to # of your opponent's Characters with a DON!! card given": 'dê|dar −#1 de poder durante este turno a até #2 dos Personagens do oponente com DON!! anexado',
  'you lose at the end of the turn in which your deck becomes # cards': 'você perde no fim do turno em que seu deck ficar com #1 cartas',
  'up to # of your @ Characters gains @ and the @ attribute': 'até #1 dos seus Personagens @1 ganha @2 e o atributo @3',
  'this Character gains +# power during this turn per # cost on the revealed card': 'este Personagem ganha +#1 de poder durante este turno para cada #2 de custo da carta revelada',
  'up to # of your @ Characters or up to # of your Characters with a type including @, with # power or more, gains @': 'até #1 dos seus Personagens @1 ou até #2 dos seus Personagens com tipo que inclui @2, com #3 de poder ou mais, ganha @3',
  'change the target of that attack to this Leader or to one of your @ type Character cards': 'mude|mudar o alvo desse ataque para este Líder ou para um dos seus Personagens do tipo @1',
  'trash this Character with a cost of # or more': 'coloque|colocar este Personagem no lixo, se ele tiver custo #1 ou mais',
  'play up to # @, up to # @, and up to # @, with a cost of # or less from your trash': 'jogue|jogar do seu lixo até #1 carta @1, até #2 carta @2 e até #3 carta @3, com custo #4 ou menos',
  'play up to # each of @, @, and @ with a cost of # from your hand': 'jogue|jogar da sua mão até #1 carta de cada: @1, @2 e @3, com custo #2',
  'trash # card from your hand or rest # of your DON!! cards': 'descarte|descartar #1 carta da sua mão ou descansar #2 dos seus DON!!',
  'when your Leader with a type including @ attacks or is attacked, you may trash # card from your hand to activate this effect': 'quando seu Líder com tipo que inclui @1 atacar ou for atacado, você pode descartar #1 carta da sua mão para ativar este efeito',
  "place all of your opponent's Characters with a base cost of # at the bottom of the owner's deck in any order of the owner's choosing": 'coloque|colocar todos os Personagens do oponente com custo base #1 na base do deck do dono, na ordem que o dono escolher',
  "place up to # Character with a cost of # or less and up to # Character with a cost of # or less at the bottom of the owner's deck in any order of the owner's choosing": 'coloque|colocar até #1 Personagem com custo #2 ou menos e até #3 Personagem com custo #4 ou menos na base do deck do dono, na ordem que o dono escolher',
  'up to # of your Leader or Charactes gains +# power': 'até #1 entre o seu Líder e os seus Personagens ganha +#2 de poder',
  'your opponent may trash # cards from their hand': 'o oponente pode descartar #1 cartas da mão dele',
  'if you only have Characters without a Counter, this card in your hand has a +# Counter': 'se você só tiver Personagens sem Counter, esta carta na sua mão tem Counter de +#1',
  'play up to # @ type cards with different card names and a total cost of # or less from your hand': 'jogue|jogar da sua mão até #1 cartas do tipo @1 com nomes diferentes e custos somados de #2 ou menos',
  "this Character gains +# cost, and if it is your opponent's turn, this Character gains +# power": 'este Personagem ganha +#1 de custo e, se for o turno do oponente, ganha +#2 de poder',
  'all of your Characters with both the @ and @ types gain @ and +# power': 'todos os seus Personagens que são ao mesmo tempo dos tipos @1 e @2 ganham @3 e +#1 de poder',
  'all of your Characters with both the @ and @ types gain +# power': 'todos os seus Personagens que são ao mesmo tempo dos tipos @1 e @2 ganham +#1 de poder',
  'up to # of your Characters with both the @ and @ types gains +# power': 'até #1 dos seus Personagens que são ao mesmo tempo dos tipos @1 e @2 ganha +#2 de poder',
  "apply each of the following effects based on this Character's power": 'aplique cada um destes efeitos conforme o poder deste Personagem',
  'all Stage cards in your hand have a +# Counter': 'todas as cartas de Estágio na sua mão têm Counter de +#1',
  'when a Character is played from your trash, draw # cards and trash # card from your hand': 'quando um Personagem for jogado do seu lixo, compre #1 cartas e descarte #2 carta da sua mão',
  'DON!! −#': 'pague|pagar DON!! −#1',
  'if your Leader is @, this Characters gains @ and +# power': 'se seu Líder for @1, este Personagem ganha @2 e +#1 de poder',
  'give up to a total of # of your Leader or Characters # rested DON!! Card each': 'anexe|anexar #2 DON!! descansado a cada um de até #1 entre o seu Líder e os seus Personagens',
  "when a card is trashed from your hand by your @ Leader's effect, if you have no other @, draw # card": 'quando uma carta da sua mão for descartada pelo efeito do seu Líder @1, se você não tiver outra carta @2, compre #1 carta',
  'draw # Card': 'compre|comprar #1 carta',
  'trash all of your Life cards': 'coloque|colocar todas as suas cartas de Vida no lixo',
  'trash all Characters and play up to a total of # @ type Character cards with different card names from your deck or trash': 'coloque|colocar todos os Personagens no lixo e jogue no total até #1 cartas de Personagem do tipo @1 com nomes diferentes do seu deck ou do seu lixo',
  'your opponent adds # card from their Life area to their hand': 'o oponente adiciona #1 carta da Vida dele à mão',
  'draw cards equal to the number you placed at the bottom of your deck': 'compre|comprar a mesma quantidade de cartas que colocou na base do deck',
  "your opponent places # of their Characters at the bottom of the owner's deck": 'o oponente coloca #1 dos Personagens dele na base do deck do dono',
  "return any number of Characters on your field to the owner's hand": 'devolva|devolver qualquer quantidade de Personagens do seu campo à mão do dono',
  'up to # of your Leader or Character cards gains +# power during this battle for every returned Character': 'até #1 entre o seu Líder e os seus Personagens ganha +#2 de poder durante esta batalha para cada Personagem devolvido',
  "if your Leader has the @ type or a type including @, place up to # of your opponent's Characters with # power or less at the bottom of the owner's deck": 'se seu Líder for do tipo @1 ou de um tipo que inclui @2, coloque até #1 dos Personagens do oponente com #2 de poder ou menos na base do deck do dono',
  'all Characters with a cost of # or # cannot attack': 'nenhum Personagem com custo #1 ou #2 pode atacar',
  "negate the effects of your opponent's Leader and all of their Characters": 'anule|anular os efeitos do Líder e de todos os Personagens do oponente',
  "if either you or your opponent has # DON!! cards on the field, this Character cannot be removed from the field by your opponent's effects": 'se você ou o oponente tiver #1 DON!! no campo, este Personagem não pode sair do campo por efeitos do oponente',
  'if either you or your opponent has # DON!! cards on the field, your Leader gains +# power': 'se você ou o oponente tiver #1 DON!! no campo, seu Líder ganha +#2 de poder',
  'under the rules of this game, you can only include @ type cards in your deck and when your deck is reduced to #, you win the game instead of losing': 'pelas regras do jogo, você só pode colocar cartas do tipo @1 no seu deck e, quando seu deck ficar com #1 cartas, você vence a partida em vez de perder',
  'up to # of your Characters without an @ effect and with a cost of # or less gains @': 'até #1 dos seus Personagens sem efeito @1 e com custo #2 ou menos ganha @2',
  'your opponent rests # of their active DON!! cards at the start of their next Main Phase': 'o oponente descansa #1 dos DON!! ativos dele no começo da próxima Fase Principal dele',
  "if this Character would be rested by your opponent's Character's effect, you may rest # of your other Characters instead": 'se este Personagem fosse ser descansado pelo efeito de um Personagem do oponente, você pode descansar #1 dos seus outros Personagens em vez disso',
  "this effect can be activated when this Character is rested by your opponent's effect": 'este efeito pode ser ativado quando este Personagem for descansado por efeito do oponente',
  'your opponent cannot activate @ if that Leader or Character attacks': 'o oponente não pode ativar @1 se esse Líder ou Personagem atacar',
  "KO up to # of your opponent's @ Characters with a cost of # or less": 'nocauteie|nocautear até #1 dos Personagens do oponente com @1 e custo #2 ou menos',
  "rest up to # of your opponent's @ Characters": 'descanse|descansar até #1 dos Personagens do oponente com @1',
  'look at # cards from the top of your deck and return them to the top or bottom of the deck': 'olhe|olhar #1 cartas do topo do seu deck e devolva essas cartas ao topo ou à base do deck',
  'when this Character battles @ attribute Characters, this Character gains +# power': 'quando este Personagem batalhar contra Personagens com o atributo @1, este Personagem ganha +#1 de poder',
  'your opponent chooses # card from their hand and trashes it': 'o oponente escolhe #1 carta da mão dele e descarta',
  "none of your Characters can be KO'd": 'nenhum dos seus Personagens pode ser nocauteado',
  'play up to # @ type or @ attribute Character card with a cost of # or less other than @ from your hand rested': 'jogue|jogar da sua mão, já descansada, até #1 carta de Personagem do tipo @1 ou com o atributo @2 com custo #2 ou menos, exceto @3',
  'your face-up Life cards are placed at the bottom of your deck instead of being added to your hand': 'suas cartas de Vida viradas para cima vão para a base do seu deck em vez de ir para a mão',
  'look at all your Life cards': 'olhe|olhar todas as suas cartas de Vida',
  'place # card at the top of your deck and place the rest back in your Life area': 'coloque|colocar #1 carta no topo do seu deck e o resto de volta na sua Vida',
  'place # at the top of your deck and place the rest back in your Life area': 'coloque|colocar #1 no topo do seu deck e o resto de volta na sua Vida',
  'if the selected Character attacks during this turn, your opponent cannot activate @': 'se o Personagem escolhido atacar neste turno, o oponente não pode ativar @1',
  'if the selected card attacks during this turn, your opponent cannot activate @': 'se a carta escolhida atacar neste turno, o oponente não pode ativar @1',
  'return # total of your currently given DON!! cards to your cost area rested': 'devolva|devolver no total #1 dos seus DON!! anexados à sua área de custo, descansados',
  'play up to # Character card with a cost of # or less that is either @ or has the @ attribute from your hand': 'jogue|jogar da sua mão até #1 carta de Personagem com custo #2 ou menos que seja @1 ou tenha o atributo @2',
  'during the turn in which a card in your hand is trashed by an effect, give this card in your hand −# cost': 'no turno em que uma carta da sua mão for descartada por efeito, dê −#1 de custo a esta carta na sua mão',
}
const oneOff = (s: string, form: Form): string | null => {
  const n: string[] = []
  const w: string[] = []
  const key = s.replace(/«[a-z]\d+»|\d+/g, (x) => (x[0] === '«' ? (w.push(x), '@') : (n.push(x), '#')))
  const pt = ONE_OFF[key]
  if (!pt) return null
  const v = /^(\S+)\|(\S+) /.exec(pt)
  const t = v ? `${form === 'imp' ? v[1] : v[2]} ${pt.slice(v[0].length)}` : pt
  return t.replace(/#(\d)/g, (_x, i: string) => n[Number(i) - 1] ?? '?').replace(/@(\d)/g, (_x, i: string) => w[Number(i) - 1] ?? '?')
}

/** Custo e efeito ("You may rest this Character: Draw 1 card"). */
function sentence(s: string): string | null {
  const m = /^(.+?): ?(.*)$/.exec(s)
  if (m) {
    const c = cost(m[1])
    if (!c) return null
    if (!m[2]) return `${c}:`
    const e = sentence(m[2])
    return e && `${c}: ${e}`
  }
  const r = phrase(s, 'imp') ?? (/^(?:DON!! −|[①-➓])/.test(s) ? cost(s) : null)
  return r && cap(r)
}
/** Custos: "DON!! −1", "➀", e ações, separados por espaço, vírgula ou "and". */
function cost(s: string): string | null {
  const m = /^((?:DON!! −\d+|[①②③④⑤➀➁➂➃➄])(?: ?«r\d+»)?),?(?: and)? ?(.*)$/.exec(s.trim())
  if (m) {
    if (!m[2]) return m[1]
    const r = cost(m[2])
    return r && `${m[1]} ${r}`
  }
  const r = phrase(s, 'imp')
  return r && cap(r)
}
/** "it"/"them" depois de DON!!: "e descanse esse DON!!". */
const pron = (a: string, b: string) =>
  /deste Personagem/.test(a) ? b.replace(/^essa carta (?=ganha|não)/, 'ele ') :
  /DON!! (?:a mais|do seu deck de DON!!)$/.test(a)
    ? b.replace(/^(descanse|deixe) essa carta( ativa)?/, (_x, v: string, k?: string) => `${v} esse DON!!${k ? ' ativo' : ''}`).replace(/^(descanse|deixe) essas cartas( ativas)?/, (_x, v: string, k?: string) => `${v} esses DON!!${k ? ' ativos' : ''}`)
    : b
const cap = (s: string) => s.replace(/^\s*\S/, (x) => x.toUpperCase())

/* ---------- texto inteiro ---------- */

export type CardTr = { text: string; /** Frases que ficaram em inglês. */ missed: string[] }

export function translateCard(src: string): CardTr {
  const keep: string[] = []
  const missed: string[] = []
  const put = (kind: string, v: string) => `«${kind}${keep.push(v) - 1}»`
    let s = src
    .replace(/[’]/g, "'")
    .replace(/＜/g, '<')
    .replace(/＞/g, '>')
    .replace(/[-–－](?=\d)/g, '−')
    .replace(/K\.O\./g, (x, at: number) => (src.slice(0, at).lastIndexOf('[') > src.slice(0, at).lastIndexOf(']') ? x : 'KO'))
    .replace(/card\(s\)/g, 'cards')
  s = s.replace(/\[([^\]]*)\]/g, (x, k: string) => {
    const don = /^DON!! x\d+$/.test(k)
    const kind = KEYWORDS.test(k) ? 'k' : don || TAGS[k] ? 'g' : 'n'
    return put(kind, kind === 'g' && !don ? `[${TAGS[k]}]` : x)
  })
  s = s.replace(/\{[^}]*\}/g, (x) => put('t', x)).replace(/"[^"]*"/g, (x) => put('q', x)).replace(/<[^>]*>/g, (x) => put('a', x))
  s = s.replace(/\s*\(([^)]*)\)/g, (x, r: string) => {
    const hit = REMINDERS.find(([y]) => y.test(r.trim()))
    if (!hit) return x
    return ` ${put('r', `(${r.trim().replace(hit[0], hit[1])})`)} `
  })
  const back = (t: string) => {
    let r = t
    for (let i = 0; i < 3 && /«[a-z]\d+»/.test(r); i++) r = r.replace(/«[a-z](\d+)»/g, (_x, i2: string) => keep[Number(i2)])
    return r
  }
  // Linhas: etiquetas na frente, depois frases terminadas em ponto.
  const parts = s.split(/(\n+|<br>|•|(?<=[.:])\s*- (?=[A-Z])|(?<=\.)\s*(?=[A-Z«\/])|(?<=«[gr]\d+»)\s*(?=[A-Z]))/)
  let out = ''
  for (const part of parts) {
    // Etiquetas soltas ("«g1» «g2» / «k3»") no começo passam direto.
    const m = /^(\s*(?:(?:«[gkr]\d+»|\/)\s*)*)([\s\S]*?)(\.?)(\s*)$/.exec(part)!
    const [, tags, body, dot, tail] = m
    if (!body.trim() || body.trim() === '-' || body.trim() === '•') {
      out += part
      continue
    }
    const r = sentence(body.trim())
    if (!r) missed.push(back(body.trim()))
    out += tags + (r ?? body) + dot + tail
  }
  // Fecha a vírgula do "exceto …" no meio da frase.
  out = out.replace(/(, exceto (?:est[ea] [^\s,]+|do tipo «t\d+»|«n\d+»)(?:(?:,| ou| e) «[nt]\d+»)*) (?=(?!ou «|e «|do tipo)[a-zà-ú])/g, '$1, ')
  out = out.replace(/([.»])(?=[«A-ZÀ-Ý•])/g, '$1 ').replace(/ {2,}/g, ' ').replace(/ ([.,:])/g, '$1').replace(/\bKO\b/g, 'K.O.')
  return { text: back(out).trim(), missed }
}

const cache = new Map<string, string>()
/** Texto da carta em português. */
export function cardTextPt(src: string): string {
  // Outros jogos: texto oficial em português, quando a carta tem; sem ele, fica o inglês.
  const official = cardPt(src)
  if (official || !ONE_PIECE) return official ?? src
  let r = cache.get(src)
  if (r == null) {
    try {
      r = translateCard(src).text
    } catch {
      r = src
    }
    cache.set(src, r)
  }
  return r
}

/** Só a condição ("you have 3 or less Life cards" → "você tiver 3 ou menos cartas de Vida"). */
export function condTextPt(text: string): string {
  const m = /^Se (.*), compre 1 carta\.$/.exec(cardTextPt(`If ${text}, draw 1 card.`))
  return m ? m[1] : text
}

const CATEGORY: Record<string, string> = { Character: 'Personagem', Leader: 'Líder', Event: 'Evento', Stage: 'Estágio' }
/** Categoria e cores da carta em português ("Evento", "Amarelo"). */
export const categoryPt = (c: string) => CATEGORY[c] ?? c
export const colorPt = (c: string) => {
  const w = COLORS[c.toLowerCase()]
  return w ? w[0][0].toUpperCase() + w[0].slice(1) : c
}
