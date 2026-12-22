/**
 * Primeira partida guiada: partida de verdade contra o robô, com os dois decks já em ordem,
 * e um treinador que olha a mesa e diz o próximo passo. Se o jogador fizer outra coisa, a dica se adapta.
 */
import type { Card } from '../decks/cards'
import { playCost } from './contFx'
import { hasKeyword, hasKw, hasTag, MAX_CHARS, powerOf, type AttackMsg } from './rules'
import { newGame, type VCard, type VState } from './virtual'

/** Vidas na partida guiada (menos que o normal, para acabar em uns 7 turnos). */
export const GUIDED_LIFE = 3

/** top = as primeiras cartas do deck, nesta ordem: 5 da mão, 3 da vida (a 1ª é a de cima) e as compras de cada turno. */
type GuidedDeck = { name: string; leader: string; cards: Record<string, number>; top: string[] }

const MY_DECK: GuidedDeck = {
  name: 'Chapéu de Palha (guiado)',
  leader: 'ST01-001',
  cards: { 'ST01-002': 4, 'ST01-003': 4, 'ST01-004': 4, 'ST01-005': 4, 'ST01-006': 4, 'ST01-007': 4, 'ST01-008': 4, 'ST01-009': 4, 'ST01-010': 4, 'ST01-011': 4, 'ST01-012': 4, 'ST01-013': 4, 'ST01-014': 2 },
  top: [
    ...['ST01-006', 'ST01-009', 'ST01-012', 'ST01-011', 'ST01-010'], // Chopper, Vivi, Luffy, Brook, Franky
    ...['ST01-002', 'ST01-007', 'ST01-003'], // vida: Usopp ([Trigger]), Nami, Karoo
    ...['ST01-010', 'ST01-008', 'ST01-013', 'ST01-008'],
  ],
}
const BOT_DECK: GuidedDeck = {
  name: 'Piratas das Feras (guiado)',
  leader: 'ST04-001',
  cards: { 'ST04-002': 4, 'ST04-003': 4, 'ST04-004': 4, 'ST04-005': 4, 'ST04-006': 4, 'ST04-007': 4, 'ST04-008': 4, 'ST04-009': 4, 'ST04-010': 4, 'ST04-011': 4, 'ST04-012': 4, 'ST04-013': 4, 'ST04-014': 2 },
  top: [
    ...['ST04-007', 'ST04-012', 'ST04-012', 'ST04-011', 'ST04-003'], // Sheepshead, Page One ×2, Black Maria, Kaido
    ...['ST04-013', 'ST04-002', 'ST04-009'], // vida: X.Drake, Ulti (counter +2000), Ginrummy
    ...['ST04-003', 'ST04-010', 'ST04-014'],
  ],
}

function stacked(d: GuidedDeck): VState {
  const g = newGame({ name: d.name, leader: d.leader, cards: d.cards, updated: 0 })
  const pool = [...g.hand, ...g.deck]
  const top = d.top.map((id) => pool.splice(pool.findIndex((c) => c.id === id), 1)[0])
  const all = [...top, ...pool]
  return {
    ...g,
    hand: all.slice(0, 5),
    life: all.slice(5, 5 + GUIDED_LIFE).reverse(),
    deck: all.slice(5 + GUIDED_LIFE),
    started: true,
  }
}
/** Os dois lados prontos para o turno 1: [você, robô]. */
export const guidedStart = (): [VState, VState] => [stacked(MY_DECK), stacked(BOT_DECK)]

/** Onde clicar agora: vale o primeiro caminho cujo "when" (seletor) existe na tela. */
export type Way = { when?: string; hi: string; text?: string }
export type Tip = {
  /** Identifica a dica; muda quando o passo muda. */
  id: string
  /** Assunto ensinado: na segunda vez o texto é curto. */
  topic: string
  title: string
  text: string
  /** Só leitura: tem o botão "Entendi". */
  info?: boolean
  /** Dá para pular a sugestão (a próxima dica aparece). */
  skip?: boolean
  ways?: Way[]
}

export type DefensePlan = 'take' | 'counter' | 'block'
export type GuidedCtx = {
  me: VState
  opp: VState
  turn: number
  myTurn: boolean
  byId: Map<string, Card>
  effects: Map<string, string | null>
  /** Janela da vez e de quem ela é. */
  front: string | null
  frontMine: boolean
  battle: { attack: AttackMsg; mine: boolean; n: number } | null
  plan: DefensePlan | null
  picking: VCard | null
  over: boolean
}

const cardEl = (c: VCard, half = '.my-half .mat') => `${half} [data-uid="${c.uid}"]`

/** Menor grupo de counters da mão que segura o ataque (null = não dá). */
export function countersFor(c: GuidedCtx, attack: AttackMsg): VCard[] | null {
  const tgt = [c.me.leader, ...c.me.chars].find((x) => x?.uid === attack.target.uid)
  if (!tgt) return null
  const need = attack.power - powerOf(tgt, c.byId.get(tgt.id), false) + 1
  const val = (x: VCard) => c.byId.get(x.id)?.counter ?? 0
  const hand = c.me.hand.filter((x) => val(x) > 0).sort((a, b) => val(a) - val(b))
  const one = hand.find((x) => val(x) >= need)
  if (one || need <= 0) return one && need > 0 ? [one] : []
  const out: VCard[] = []
  let sum = 0
  for (const x of hand.reverse()) {
    out.push(x)
    sum += val(x)
    if (sum >= need) return out
  }
  return null
}
const blockersOf = (c: GuidedCtx) => c.me.chars.filter((x) => !x.rested && x.uid !== c.battle?.attack.target.uid && hasKw(x, c.effects.get(x.id), 'Blocker'))

/** Como o treinador sugere defender: primeiro ensina cada jeito uma vez, depois protege a vida. */
export function defensePlan(c: GuidedCtx, seen: Set<string>): DefensePlan {
  const a = c.battle!.attack
  const cs = countersFor(c, a)
  const block = !a.unblockable && blockersOf(c).length > 0
  if (a.target.kind === 'char') return cs?.length === 1 ? 'counter' : 'take'
  const life = c.me.life.length
  if (life <= (a.doubleAttack ? 1 : 0)) return cs ? 'counter' : block ? 'block' : 'take'
  if (!seen.has('take')) return 'take'
  if (!seen.has('counter') && cs) return 'counter'
  if (block) return 'block'
  return life <= 1 && cs ? 'counter' : 'take'
}

const lpOf = (c: GuidedCtx) => (c.opp.leader ? powerOf(c.opp.leader, c.byId.get(c.opp.leader.id), false) : 0)
const pow = (c: GuidedCtx, x: VCard) => powerOf(x, c.byId.get(x.id), true)
const nameOf = (c: GuidedCtx, x: VCard) => c.byId.get(x.id)?.name ?? x.id
/** O Líder e um Personagem podem ter o mesmo nome (Luffy): o Líder é sempre "seu Líder". */
const who = (c: GuidedCtx, x: VCard) => (x.uid === c.me.leader?.uid ? 'seu Líder' : nameOf(c, x))
const inWho = (c: GuidedCtx, x: VCard) => (x.uid === c.me.leader?.uid ? 'no seu Líder' : `em ${nameOf(c, x)}`)
const cap = (t: string) => t[0].toUpperCase() + t.slice(1)

/** Quem ainda pode atacar neste turno. */
function attackersOf(c: GuidedCtx): VCard[] {
  if (c.turn <= 2) return []
  return [c.me.leader, ...c.me.chars].filter(
    (x): x is VCard => !!x && !x.rested && !hasTag(x, 'Não ataca') && (x === c.me.leader || x.playedTurn !== c.turn || hasKw(x, c.effects.get(x.id), 'Rush')),
  )
}
const weakRested = (c: GuidedCtx, a: VCard) => c.opp.chars.find((x) => x.rested && powerOf(x, c.byId.get(x.id), false) <= pow(c, a))

function defenseTip(c: GuidedCtx): Tip {
  const { attack, n } = c.battle!
  const plan = c.plan ?? 'take'
  const id = `def${n}`
  const atk = `${attack.attackerName} ataca com ${attack.power} de poder.`
  // Com um [Blocker] em pé, a janela pergunta primeiro do bloqueio.
  const blockStep = '.battle-step span.on:first-child + span'
  const end = '.battle-foot .primary'
  const noBlock: Way = { when: blockStep, hi: '.battle-body button.primary', text: `${atk} Desta vez não vamos bloquear: clique em "Não bloquear".` }
  if (plan === 'block') {
    const b = blockersOf(c)[0]
    return {
      id,
      topic: 'block',
      title: '🛡 Defesa: bloquear',
      text: `Pronto: o ataque agora é contra ${b ? nameOf(c, b) : 'o bloqueador'}, não contra o seu Líder. Ele pode ir para o lixo, mas a sua vida fica. Clique em "Concluir defesa".`,
      ways: [
        { when: blockStep, hi: b ? `.battle-body .pick[data-card-id="${b.id}"]` : '.battle-body .pick', text: `${atk} Quem tem [Blocker] pode entrar na frente do ataque. Clique em "🛡 Bloquear".` },
        { hi: end },
      ],
    }
  }
  if (plan === 'counter') {
    const cs = countersFor(c, attack) ?? []
    return {
      id,
      topic: 'counter',
      title: '✋ Defesa: counter',
      text: 'Agora a sua defesa passou o ataque: "resiste". Clique em "Concluir defesa". As cartas usadas vão para o lixo.',
      ways: [
        noBlock,
        ...cs.map((x) => ({
          when: `.battle-body .pick[data-card-id="${x.id}"]:not(.on)`,
          hi: `.battle-body .pick[data-card-id="${x.id}"]:not(.on)`,
          text: `${atk} Empate é do atacante, então a sua defesa precisa passar disso. Descarte ${nameOf(c, x)}: o +${c.byId.get(x.id)?.counter} no lado da carta é o counter dela, e só serve na defesa.`,
        })),
        { hi: end },
      ],
    }
  }
  const lastLife = attack.target.kind === 'leader' && !c.me.life.length
  return {
    id,
    topic: 'take',
    title: '💥 Você foi atacado',
    text:
      attack.target.kind === 'char'
        ? `${atk} O alvo é ${attack.target.name}. Dá para deixar cair e guardar as cartas da mão. Clique em "Concluir defesa".`
        : lastLife
          ? `${atk} Você está sem vida e sem como defender. Acontece! Clique em "Concluir defesa".`
          : `${atk} Quando o ataque é igual ou maior que a defesa, ele acerta. Aqui vale a pena levar o dano: você perde 1 vida, mas a carta da vida vai para a sua mão. Clique em "Concluir defesa".`,
    ways: [noBlock, { hi: end }],
  }
}

function fxTip(c: GuidedCtx, giveTo: VCard | null): Tip {
  return {
    id: 'fx',
    topic: 'fx',
    title: '✨ Efeito de carta',
    text: 'Pronto. Clique no botão de concluir para fechar o efeito.',
    ways: [
      ...(giveTo ? [{ when: `.eq-cand[data-card-id="${giveTo.id}"]:not(.on)`, hi: `.eq-cand[data-card-id="${giveTo.id}"]:not(.on)`, text: `Escolha ${who(c, giveTo)} e depois clique em "Confirmar".` }] : []),
      { when: '.eq-choose .eq-cand.on', hi: '.eq-choose .row .primary', text: 'Agora clique em "Confirmar".' },
      { when: '.eq-choose', hi: '.eq-choose .eq-cand', text: 'Escolha a carta que recebe o efeito e clique em "Confirmar".' },
      { when: '.eq-actions button:not(.done):not(:disabled)', hi: '.eq-actions button:not(.done):not(:disabled)', text: 'Esta janela mostra o texto da carta (em inglês) e botões com o que ela faz. Clique no botão destacado para usar.' },
      { hi: '.eq-foot .primary' },
    ],
  }
}

/** Carta da mão que o treinador sugere jogar: a mais cara que dá para pagar, guardando os counters altos. */
export function suggestPlay(c: GuidedCtx): { card: VCard; cost: number } | null {
  if (c.me.chars.length >= MAX_CHARS) return null
  // Na hora de fechar o jogo, sobram 3 DON!! para os atacantes.
  const keep = !c.opp.life.length && attackersOf(c).length ? 3 : 0
  const val = (x: VCard) => c.byId.get(x.id)?.counter ?? 0
  return (
    c.me.hand
      .flatMap((card) => {
        const cd = c.byId.get(card.id)
        return cd?.category === 'Character' ? [{ card, cost: playCost(cd, c.me, c.byId, c.effects) }] : []
      })
      .filter((x) => x.cost <= c.me.donActive - keep)
      .sort((a, b) => b.cost - a.cost || val(a.card) - val(b.card))[0] ?? null
  )
}

/** Quem deve receber DON!!: primeiro quem está a 1 ou 2 de alcançar o Líder, depois quem tem menos. */
function donTarget(c: GuidedCtx, left: number): VCard | null {
  const lp = lpOf(c)
  const at = attackersOf(c)
  const need = (x: VCard) => Math.ceil((lp - pow(c, x)) / 1000)
  const almost = at.filter((x) => need(x) > 0 && need(x) <= Math.min(2, left)).sort((a, b) => need(a) - need(b))[0]
  return almost ?? at.filter((x) => need(x) <= 0).sort((a, b) => (a.don ?? 0) - (b.don ?? 0))[0] ?? null
}

/** Próxima dica para a situação da mesa (null = nada a dizer). */
export function nextTip(c: GuidedCtx, seen: Set<string>): Tip | null {
  if (c.over) return null
  const first = (t: string) => !seen.has(t)
  const leader = c.me.leader
  if (!leader) return null

  // Janelas abertas vêm antes de tudo.
  if (c.battle && c.front === 'battle') return c.battle.mine ? defenseTip(c) : { id: `atk${c.battle.n}`, topic: 'wait', title: '⚔️ Ataque no ar', text: 'O robô decide se bloqueia ou usa counters. Espere um instante.' }
  if (c.front === 'trigger' && c.frontMine)
    return {
      id: 'trigger',
      topic: 'trigger',
      title: '✨ Sorte: [Trigger]!',
      text: 'Algumas cartas têm [Trigger]: quando saem da vida, você pode usar o efeito na hora, de graça, em vez de levá-las para a mão. Clique em "Ativar o efeito".',
      ways: [{ hi: '.card-choice.trigger .primary' }],
    }
  if (c.front === 'fx' && c.frontMine) return fxTip(c, c.myTurn && c.turn > 2 ? donTarget(c, 1) : null)
  if (c.front) return c.frontMine ? null : { id: `bot${c.turn}`, topic: 'bot', title: '🤖 Vez do robô', text: 'O robô está usando o efeito de uma carta.' }

  if (!c.myTurn)
    return {
      id: `bot${c.turn}`,
      topic: 'bot',
      title: '🤖 Vez do robô',
      text: c.turn === 2 ? 'Ele também compra carta, recebe DON!! e joga. Quem joga em segundo já começa com 2 DON!!. Observe o campo de cima.' : 'Observe o que ele joga. Se ele atacar, você vai poder se defender.',
    }

  if (c.picking) {
    const reach = pow(c, c.picking) >= lpOf(c)
    const ch = reach ? undefined : weakRested(c, c.picking)
    return {
      id: `pick${c.picking.uid}`,
      topic: 'pick',
      title: '🎯 Escolha o alvo',
      text: ch ? `Clique em ${nameOf(c, ch)}: ele está descansado (deitado), então pode ser atacado.` : 'Clique no Líder do robô, no campo de cima.',
      ways: [{ hi: ch ? cardEl(ch, '.opp-half') : '.opp-half .a-leader .vp-card' }],
    }
  }

  // Explicações, uma vez cada.
  const info = (id: string, title: string, text: string, hi?: string): Tip | null => (first(id) ? { id, topic: id, title, text, info: true, ways: hi ? [{ hi }] : undefined } : null)
  const life = c.opp.life.length
  const lesson =
    (c.turn === 1 &&
      (info('oi', '👋 Sua primeira partida', 'Você é o Luffy e joga contra o Kaido do robô. Ganha quem acertar o Líder do outro quando ele já está sem vida. Eu digo cada passo, e você faz a jogada no tabuleiro.') ||
        info('vida', '❤️ Líder e vida', `O Luffy é o seu Líder, e esta pilha de cartas viradas é a vida dele: cada ataque que passa tira uma. Para esta partida ser curta, cada lado começa com ${GUIDED_LIFE} vidas (o normal são 4 ou 5).`, '.my-half .a-life') ||
        info('mao', '🃏 Sua mão', 'Você começa com 5 cartas, e só você vê. O número no canto de cima, à esquerda, é o custo. O número grande no alto, à direita, é o poder. Numa partida normal você pode trocar a mão inicial uma vez.', '.my-half .vhand') ||
        info('don', '💰 DON!!', 'DON!! é a sua energia: paga o custo das cartas. Quem começa recebe 1 no primeiro turno, e depois são 2 por turno, até 10.', '.my-half .a-cost'))) ||
    (c.turn >= 3 && info('turno', '🔄 Começo do turno', 'No começo de cada turno seu, tudo que estava deitado fica em pé, você compra 1 carta e ganha 2 DON!!. O app faz isso sozinho. A partir de agora, já dá para atacar.', '.my-half .a-cost')) ||
    (life < GUIDED_LIFE && life > 0 && info('dano', '🎉 Acertou!', `O Líder do robô perdeu 1 vida e agora tem ${life}. A carta da vida foi para a mão dele, então quem apanha também ganha opções.`, '.opp-half .a-life')) ||
    (life === 0 && info('final', '🏁 Falta um ataque', 'O robô está sem vida: o próximo ataque que acertar o Líder dele ganha a partida. Ele vai gastar bloqueadores e counters para se salvar, então ataque com todos que puder.', '.opp-half .a-leader')) ||
    (c.turn > 3 &&
      c.opp.chars.some((x) => x.rested) &&
      info('descansado', '😴 Personagem descansado', 'Quem ataca fica deitado (descansado) até o próximo turno do dono. Um Personagem deitado também pode ser alvo do seu ataque: se você tiver poder igual ou maior, ele vai para o lixo.', cardEl(c.opp.chars.find((x) => x.rested)!, '.opp-half')))
  if (lesson) return lesson

  // Jogar uma carta.
  const t = c.turn
  const play = suggestPlay(c)
  if (play && !seen.has(`skip:play${t}`)) {
    const eff = c.effects.get(play.card.id)
    const nm = nameOf(c, play.card)
    const why = hasKeyword(eff, 'Rush')
      ? `${nm} tem [Rush]: é forte e pode atacar no mesmo turno em que entra.`
      : hasKeyword(eff, 'Blocker')
        ? `${nm} é fraco, mas tem [Blocker]: ele pode entrar na frente de um ataque e proteger o seu Líder.`
        : `${nm} custa ${play.cost} e entra no campo como Personagem. Personagens só atacam a partir do turno seguinte.`
    const el = `.my-half .vhand [data-uid="${play.card.uid}"]`
    return {
      id: `play${t}:${play.card.uid}`,
      topic: 'play',
      title: `🃏 Jogue ${nm}`,
      text: `${why} ${first('play') ? 'Clique na carta da mão. A borda destacada mostra qual é.' : 'Clique na carta.'}`,
      skip: true,
      ways: [
        { when: '.vhand.min', hi: '.hand-min-btn', text: 'Abra a sua mão para ver as cartas.' },
        { when: `${el}.sel`, hi: '.vactions button.primary', text: `Agora clique em "Jogar". O app paga ${play.cost} DON!! sozinho.` },
        { hi: el },
      ],
    }
  }

  const at = attackersOf(c)
  // Efeito do Líder (Luffy): 1 DON!! descansado para alguém.
  const rec = donTarget(c, 1)
  if (t > 3 && rec && c.me.donRested > 0 && leader.opt !== t && c.effects.get(leader.id)?.includes('rested DON!!') && !seen.has(`skip:lead${t}`))
    return {
      id: `lead${t}`,
      topic: 'lead',
      title: '⚡ Efeito do Líder',
      text: `Uma vez por turno, seu Líder dá 1 DON!! já gasto a uma carta sua. ${cap(who(c, rec))} vai de ${pow(c, rec)} para ${pow(c, rec) + 1000} de poder. Clique em "⚡ Ativar" nele.`,
      skip: true,
      ways: [{ hi: '.my-half .a-leader .vc-fx' }],
    }

  // Dar DON!!.
  const don = c.me.donActive > 0 ? donTarget(c, c.me.donActive) : null
  if (don && !seen.has(`skip:don${t}`)) {
    return {
      id: `don${t}:${don.uid}:${don.don ?? 0}`,
      topic: 'don+',
      title: '💪 Dê DON!! a quem vai atacar',
      text: first('don+')
        ? `DON!! que sobra também vira força: cada um dá +1000 de poder até o fim do seu turno, e volta para você no turno seguinte. Clique ${inWho(c, don)}.`
        : `Mais 1000 de poder para ${who(c, don)}: clique na carta.`,
      skip: true,
      ways: [{ when: `${cardEl(don)}.sel`, hi: '.vactions .don-btn', text: `Agora clique em "+1 DON!!" para ir a ${pow(c, don) + 1000}.` }, { hi: cardEl(don) }],
    }
  }

  // Atacar: os mais fracos primeiro, para o robô gastar a defesa antes do mais forte.
  const lp = lpOf(c)
  const reach = at.filter((x) => pow(c, x) >= lp).sort((a, b) => pow(c, a) - pow(c, b))[0]
  const a = reach ?? at.find((x) => weakRested(c, x))
  if (a && !seen.has(`skip:atk${t}:${a.uid}`)) {
    const nm = who(c, a)
    return {
      id: `atk${t}:${a.uid}`,
      topic: 'atk',
      title: `⚔️ Ataque com ${nm}`,
      text: first('atk')
        ? `${a === leader ? 'Seu Líder também ataca. Ele' : cap(nm)} tem ${pow(c, a)} de poder, e o Líder do robô tem ${lp}: igual ou maior acerta. Clique ${inWho(c, a)}.`
        : `${cap(nm)} tem ${pow(c, a)} de poder${reach ? `, e o Líder do robô tem ${lp}` : ''}. Clique na carta.`,
      skip: true,
      ways: [{ when: `${cardEl(a)}.sel`, hi: '.vactions .attack-btn', text: first('atk') ? `${cap(nm)} tem ${pow(c, a)} de poder, e o Líder do robô tem ${lp}: igual ou maior acerta. Quem ataca fica deitado até o seu próximo turno. Clique em "⚔️ Atacar".` : 'Agora clique em "⚔️ Atacar".' }, { hi: cardEl(a) }],
    }
  }

  return {
    id: `pass${t}`,
    topic: 'pass',
    title: '➡️ Passe o turno',
    text: t === 1 ? 'Seu DON!! acabou, e ninguém ataca no primeiro turno. Clique em "Passar turno".' : 'Você já fez tudo o que valia a pena. Clique em "Passar turno".',
    ways: [{ hi: '.solo-turn button.primary' }],
  }
}
