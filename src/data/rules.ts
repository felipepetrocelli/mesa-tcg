/** Guia de regras do One Piece Card Game, em português e com palavras nossas (resumo para jogar, não o texto oficial). */

import type { GameRules } from '../games/types'

export type Keyword = { key: string; name: string; text: string }

/** Palavras-chave que aparecem no texto das cartas: a regex acha no efeito, o texto explica. */
export const KEYWORDS: (Keyword & { re: RegExp })[] = [
  { key: 'On Play', re: /\[On Play\]/, name: 'Ao jogar [On Play]', text: 'Acontece quando a carta é jogada da mão (ou por efeito) para o campo. Se ela sair e for jogada de novo, acontece de novo.' },
  { key: 'When Attacking', re: /\[When Attacking\]/, name: 'Ao atacar [When Attacking]', text: 'Acontece quando você declara o ataque com a carta, antes do oponente decidir bloqueio e counters.' },
  { key: 'On Block', re: /\[On Block\]/, name: 'Ao bloquear [On Block]', text: 'Acontece quando este Personagem usa o [Blocker] e vira o novo alvo do ataque.' },
  { key: 'On K.O.', re: /\[On K\.O\.\]/, name: 'Ao ser derrotado [On K.O.]', text: 'Acontece quando a carta é derrotada (K.O.), seja em batalha ou por efeito. O efeito é usado mesmo com a carta saindo do campo.' },
  { key: "On Your Opponent's Attack", re: /\[On Your Opponent's Attack\]/, name: 'No ataque do oponente', text: 'Você pode usar quando o oponente declara um ataque, depois dos efeitos de ataque dele.' },
  { key: 'End of Your Turn', re: /\[End of Your Turn\]/, name: 'Fim do seu turno', text: 'Acontece na sua Fase Final, antes de passar a vez.' },
  { key: 'Activate: Main', re: /\[Activate: ?Main\]/, name: 'Ativar [Activate: Main]', text: 'Você escolhe usar na sua Fase Principal, fora de batalha, pagando o custo se houver.' },
  { key: 'Main', re: /\[Main\]/, name: 'Principal [Main] (Evento)', text: 'Evento que você joga da mão na sua Fase Principal, pagando o custo em DON!!. Depois de resolver, vai para o lixo.' },
  { key: 'Counter', re: /\[Counter\]/, name: 'Counter (Evento)', text: 'Evento que você usa na defesa, no turno do oponente, durante a batalha. Paga o custo e resolve o efeito (normalmente dar poder).' },
  { key: 'Trigger', re: /\[Trigger\]/, name: 'Trigger', text: 'Quando você leva dano e esta carta sai da sua vida, pode revelar e usar o efeito em vez de colocá-la na mão.' },
  { key: 'Once Per Turn', re: /\[Once Per Turn\]/, name: 'Uma vez por turno', text: 'O efeito só pode ser usado uma vez em cada turno.' },
  { key: 'Your Turn', re: /\[Your Turn\]/, name: 'Seu turno', text: 'O efeito só vale durante o seu turno.' },
  { key: "Opponent's Turn", re: /\[Opponent's Turn\]/, name: 'Turno do oponente', text: 'O efeito só vale durante o turno do oponente.' },
  { key: 'DON!! x', re: /\[DON!! x\d+\]/, name: 'DON!! xN', text: 'O efeito só vale se a carta tiver pelo menos N DON!! anexados a ela.' },
  { key: 'DON!! −', re: /DON!! [−-]\d+/, name: 'DON!! −N (custo)', text: 'Devolva N DON!! do seu campo ao deck de DON!! para pagar o efeito.' },
  { key: 'Blocker', re: /\[Blocker\]/, name: 'Blocker', text: 'Quando o oponente ataca, você pode descansar este Personagem para ele virar o novo alvo. Se o atacante tiver poder igual ou maior, ele é derrotado.' },
  { key: 'Rush: Character', re: /\[Rush: Character\]/, name: 'Rush: Character', text: 'Pode atacar no turno em que foi jogado, mas só Personagens do oponente (não o Líder).' },
  { key: 'Rush', re: /\[Rush\](?!:)/, name: 'Rush', text: 'Pode atacar no mesmo turno em que foi jogado.' },
  { key: 'Double Attack', re: /\[Double Attack\]/, name: 'Double Attack', text: 'Se o ataque acertar o Líder, causa 2 de dano em vez de 1.' },
  { key: 'Banish', re: /\[Banish\]/, name: 'Banish', text: 'O dano que esta carta causa manda a vida para o lixo em vez da mão, e o [Trigger] não é usado.' },
  { key: 'Unblockable', re: /\[Unblockable\]/, name: 'Unblockable', text: 'O oponente não pode usar [Blocker] contra este ataque (counters ainda valem).' },
]

/** Palavras-chave de uma carta (efeito + trigger), na ordem do guia. */
export function keywordsIn(text: string | null | undefined): Keyword[] {
  if (!text) return []
  const out: Keyword[] = []
  for (const k of KEYWORDS) if (k.re.test(text) && !(k.key === 'Main' && /\[Activate: ?Main\]/.test(text) && !/(^|[^:] ?)\[Main\]/.test(text.replace(/\[Activate: ?Main\]/g, '')))) out.push(k)
  return out
}

export type RuleSection = { title: string; items: string[] }

/** Guia do jogo para quem está começando. */
export const RULES: RuleSection[] = [
  {
    title: 'Objetivo',
    items: [
      'Cada jogador tem 1 Líder e um deck de 50 cartas (até 4 cópias de cada), além de 10 DON!! separados.',
      'Você vence quando o Líder do oponente leva dano estando com 0 cartas de vida, ou quando o oponente precisa comprar e o deck dele acabou.',
    ],
  },
  {
    title: 'Começo da partida',
    items: [
      'Primeiro os dados: quem tirar o maior escolhe quem começa.',
      'Depois, embaralhe e compre 5 cartas. Uma vez, você pode devolver a mão inteira e comprar 5 de novo (mulligan).',
      'Coloque cartas do topo do deck, viradas para baixo, como vida: a quantidade é a vida do seu Líder.',
      'Alguns efeitos viram cartas da vida para cima: os dois jogadores veem essas cartas. No app, dois cliques numa vida sua viram a carta.',
      'Quem começa não compra carta e recebe só 1 DON!! no primeiro turno.',
    ],
  },
  {
    title: 'Fases do turno',
    items: [
      'Desvirar: tudo que está descansado (Líder, Personagens, DON!!) fica ativo de novo.',
      'Compra: compre 1 carta.',
      'DON!!: coloque 2 DON!! do deck de DON!! na área de custo (1 no primeiro turno de quem começa), até ter 10.',
      'Principal: jogue cartas pagando DON!!, anexe DON!! (cada um dá +1000 de poder no seu turno), use efeitos e ataque.',
      'Final: efeitos de fim de turno e a vez passa.',
    ],
  },
  {
    title: 'Jogar cartas',
    items: [
      'Para jogar, descanse DON!! ativos iguais ao custo. Personagens ficam no campo (máximo 5); Eventos resolvem e vão para o lixo; Estágio fica na área de estágio (1).',
      'Com 5 Personagens, para jogar outro você manda um do campo para o lixo.',
    ],
  },
  {
    title: 'Ataque e defesa',
    items: [
      'Ninguém ataca no primeiro turno de cada jogador. Personagens só atacam no turno seguinte ao que entraram (menos com [Rush]).',
      'Para atacar, descanse o Líder ou um Personagem ativo e escolha o alvo: o Líder do oponente ou um Personagem descansado dele.',
      'O defensor pode usar um [Blocker] e depois counters: descartar cartas da mão com valor de Counter (+1000/+2000) ou usar Eventos [Counter].',
      'Se o poder do atacante for igual ou maior que o do alvo, o ataque acerta: Personagem é derrotado (lixo); Líder perde 1 vida, que vai para a mão (pode usar o [Trigger]).',
    ],
  },
  {
    title: 'Termos do dia a dia',
    items: [
      'Ativo / descansado: carta em pé está pronta; deitada já foi usada neste turno.',
      'K.O.: o Personagem é derrotado e vai para o lixo.',
      'Lixo: pilha de descarte, aberta para os dois.',
      'Valor de Counter: o número +1000/+2000 no lado da carta, usado só na defesa, descartando a carta.',
      'Custo: DON!! que você paga para jogar a carta. "Base" é o valor impresso, sem efeitos.',
    ],
  },
]

export default {
  sections: RULES,
  keywords: KEYWORDS,
  note: 'Resumo feito para jogar no app. Na dúvida, vale a regra oficial da Bandai.',
  search: 'Buscar (ex.: blocker, counter, vida, DON)',
} satisfies GameRules
