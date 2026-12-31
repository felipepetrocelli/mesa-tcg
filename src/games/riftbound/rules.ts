import type { GameRules } from '../types'

/** Guia de regras de Riftbound, em português e com palavras nossas (resumo para jogar, não o texto oficial). Os termos das cartas ficam em inglês, como estão nelas. */
const rules: GameRules = {
  search: 'Buscar (ex.: conquistar, runa, Hidden, mulligan)',
  sections: [
    {
      title: 'Como vencer',
      items: [
        'No um contra um, vence quem chega a 8 pontos com mais pontos que o oponente. Em duplas são 11 pontos por time.',
        'Conquistar (Conquer): tomar o controle de um campo de batalha dá 1 ponto.',
        'Manter (Hold): começar o seu turno ainda controlando um campo de batalha dá 1 ponto.',
        'Cada campo de batalha só dá ponto uma vez por turno para cada jogador.',
        'O último ponto: ao conquistar, ele só vale se você pontuou em todos os campos de batalha neste turno. Se não, você compra 1 carta no lugar. Pontos por manter ou por efeito de carta não têm essa trava.',
      ],
    },
    {
      title: 'Começo da partida',
      items: [
        'A Lenda vai para a zona dela e o Campeão escolhido para a zona de campeão, os dois virados para cima.',
        'No um contra um, cada jogador traz 3 campos de batalha e usa 1 por partida.',
        'Embaralhe o deck principal e o deck de runas separados e compre 4 cartas.',
        'Mulligan: separe até 2 cartas da mão, compre a mesma quantidade e só depois ponha as separadas no fundo do deck.',
        'No um contra um, quem joga em segundo canaliza 1 runa a mais no primeiro turno.',
      ],
    },
    {
      title: 'O seu turno',
      items: [
        '1. Despertar: deixe tudo pronto (em pé).',
        '2. Início: marque os pontos dos campos de batalha que você manteve.',
        '3. Canalizar: ponha 2 runas do deck de runas na mesa.',
        '4. Comprar: compre 1 carta.',
        '5. Principal: jogue cartas e mova unidades.',
        '6. Fim: o dano some das unidades e os efeitos “neste turno” acabam.',
      ],
    },
    {
      title: 'Energia, Poder e Força',
      items: [
        'Energia (Energy) é o número do custo: vire uma runa para ter 1.',
        'Poder (Power) é o símbolo de domínio do custo: recicle uma runa desse domínio, que vai para o fundo do deck de runas.',
        'Força (Might) é o quanto a unidade causa e aguenta de dano.',
        'Energia e Poder que sobrarem não passam para o próximo turno.',
      ],
    },
    {
      title: 'Mover e combater',
      items: [
        'Unidades entram viradas (cansadas), na base. Equipamentos entram prontos.',
        'Para mover, vire a unidade: da base para um campo de batalha, ou de volta. De um campo direto para outro, só com Ganking.',
        'Campo sem unidades inimigas: há um confronto (Showdown), em que os dois podem usar cartas Action e Reaction. Se só você ficar lá, conquista o campo.',
        'Campo com unidades inimigas: há combate. Depois do confronto, os dois lados causam dano ao mesmo tempo, igual à Força das suas unidades.',
        'A unidade morre quando o dano nela chega à sua Força. Quem sobrevive perde o dano marcado no fim do combate e no fim do turno.',
      ],
    },
    {
      title: 'Montar o deck',
      items: [
        '1 Lenda. Ela define o campeão e os domínios: todas as cartas precisam ser desses domínios ou sem domínio.',
        '40 cartas no deck principal, contando o Campeão escolhido, que tem a marca da Lenda.',
        'Até 3 cartas com o mesmo nome. As cartas [Unique] só entram 1 vez.',
        'Até 3 cartas de assinatura (Signature) no total, todas do campeão da Lenda.',
        '12 runas dos domínios da Lenda e 3 campos de batalha de nomes diferentes.',
        'Reserva de até 10 cartas, só em torneio. As cópias contam junto com o deck principal.',
      ],
    },
    {
      title: 'No app',
      items: [
        'Pontuou? Clique em “Marquei 1 ponto”: o oponente vê o número na hora.',
        'Use os marcadores no vídeo para dano, Força e estados. Tire o dano no fim do combate e do turno.',
        'O marcador “Já pontuou” ajuda a lembrar que o campo de batalha não dá outro ponto neste turno.',
        'O app não confere as jogadas: quem aplica as regras são os jogadores.',
      ],
    },
  ],
  keywords: [
    { key: 'Accelerate', name: 'Accelerate', text: 'Pague o custo a mais para a unidade entrar pronta.' },
    { key: 'Action', name: 'Action', text: 'Pode ser jogada no seu turno ou em um confronto.' },
    { key: 'Reaction', name: 'Reaction', text: 'Pode ser jogada a qualquer hora, até antes de outro feitiço ou habilidade resolver.' },
    { key: 'Ambush', name: 'Ambush', text: 'Pode ser jogada como Reaction em um campo de batalha onde você tem unidades.' },
    { key: 'Assault', name: 'Assault', text: 'Ganha Força enquanto ataca: +1, ou o número ao lado da palavra.' },
    { key: 'Shield', name: 'Shield', text: 'Ganha Força enquanto defende: +1, ou o número ao lado da palavra.' },
    { key: 'Tank', name: 'Tank', text: 'O dano do combate precisa ser dado a ela primeiro.' },
    { key: 'Backline', name: 'Backline', text: 'O dano do combate vai para ela por último.' },
    { key: 'Buff', name: 'Buff', text: 'Marcador de +1 de Força. Cada unidade só pode ter um.' },
    { key: 'Deathknell', name: 'Deathknell', text: 'O efeito acontece quando a unidade morre.' },
    { key: 'Deflect', name: 'Deflect', text: 'O oponente paga Poder a mais para escolher a unidade com feitiço ou habilidade.' },
    { key: 'Deploy', name: 'Deploy', text: 'Só pode ser jogada em um campo de batalha. Morre quando um oponente pontua por manter aquele campo.' },
    { key: 'Disarm', name: 'Disarm', text: 'Ao atacar, tira Força de uma unidade inimiga do mesmo campo neste turno.' },
    { key: 'Empower', name: 'Empower / Empowered', text: 'Pague o custo para fortalecer a carta. Fortalecida, ela ganha o efeito escrito em Empowered, até uma carta tirar.' },
    { key: 'Equip', name: 'Equip', text: 'Pague o custo para ligar o equipamento a uma unidade sua.' },
    { key: 'Quick-Draw', name: 'Quick-Draw', text: 'Equipamento com Reaction: ao ser jogado, já fica ligado a uma unidade sua.' },
    { key: 'Weaponmaster', name: 'Weaponmaster', text: 'Ao ser jogada, pode equipar um equipamento seu pagando menos.' },
    { key: 'Flow', name: 'Flow', text: 'Pode ser jogada do descarte pelo custo de Flow. Depois é banida.' },
    { key: 'Ganking', name: 'Ganking', text: 'Pode ir de um campo de batalha direto para outro.' },
    { key: 'Hidden', name: 'Hidden', text: 'Pague Poder para deixar a carta virada para baixo em um campo que você controla. Do próximo turno em diante, ela pode ser jogada de graça como Reaction.' },
    { key: 'Hunt', name: 'Hunt', text: 'Ganha XP quando a unidade conquista ou mantém um campo.' },
    { key: 'Level', name: 'Level', text: 'O efeito vale enquanto você tiver a quantidade de XP indicada.' },
    { key: 'Legion', name: 'Legion', text: 'O efeito vale se você já jogou outra carta neste turno.' },
    { key: 'Mighty', name: 'Mighty', text: 'Unidade com 5 ou mais de Força.' },
    { key: 'Predict', name: 'Predict', text: 'Olhe a carta de cima do deck principal. Se quiser, mande para o fundo.' },
    { key: 'Vision', name: 'Vision', text: 'Ao jogar a unidade, olhe a carta de cima do deck principal. Se quiser, mande para o fundo.' },
    { key: 'Repeat', name: 'Repeat', text: 'Pague o custo a mais para repetir o efeito do feitiço.' },
    { key: 'Stun', name: 'Stun', text: 'A unidade não causa dano de combate neste turno.' },
    { key: 'Temporary', name: 'Temporary', text: 'Morre no começo do turno do dono, antes de pontuar.' },
    { key: 'Burn', name: 'Burn', text: 'Ponha no descarte essa quantidade de cartas de cima do seu deck principal.' },
  ],
  note: 'Resumo feito para jogar no app, pelas regras oficiais de 09/10/2026. Na dúvida, vale o que está escrito na carta e o livro de regras oficial de Riftbound.',
}
export default rules
