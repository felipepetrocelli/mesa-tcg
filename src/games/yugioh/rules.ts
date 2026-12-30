import type { GameRules } from '../types'

/** Guia de regras do Yu-Gi-Oh! TCG, em português e com palavras nossas (resumo para jogar, não o texto oficial). Os termos são os das cartas em português. */
const rules: GameRules = {
  search: 'Buscar (ex.: corrente, tributo, Xyz, Genesys)',
  sections: [
    {
      title: 'Como vencer',
      items: [
        'Levar os Pontos de Vida (PV) do oponente de 8000 a 0.',
        'O oponente precisar comprar uma carta e não ter mais nenhuma no Deck.',
        'Cumprir a condição de vitória de uma carta, como juntar as cinco partes do Exodia na mão.',
        'Uma partida oficial é melhor de 3 duelos.',
      ],
    },
    {
      title: 'O deck',
      items: [
        'Deck Principal: 40 a 60 cartas. Deck Adicional: até 15 (Fusão, Sincro, Xyz e Link). Deck Auxiliar: até 15, para trocar cartas entre um duelo e outro.',
        'No máximo 3 cartas com o mesmo nome, somando as três partes.',
        'A lista de proibidas e limitadas reduz esse número para algumas: nenhuma, 1 ou 2 cópias.',
        'Genesys: não há lista de proibidas. Cada carta forte custa pontos, e o deck todo pode somar até 100. Monstros Link e Pêndulo não entram.',
      ],
    },
    {
      title: 'Começo do duelo',
      items: ['Moeda ou dados decidem quem escolhe se começa. Do segundo duelo em diante, quem perdeu o anterior escolhe.', 'Cada jogador compra 5 cartas. Não há troca de mão.', 'Quem começa não compra carta e não tem Fase de Batalha no primeiro turno.'],
    },
    {
      title: 'As fases do turno',
      items: [
        '1. Fase de Compra: compre 1 carta.',
        '2. Fase de Apoio: resolva os efeitos que acontecem nela.',
        '3. Fase Principal 1: invoque, mude a posição dos monstros, ative e baixe Magias e Armadilhas.',
        '4. Fase de Batalha: cada monstro em Posição de Ataque pode atacar uma vez.',
        '5. Fase Principal 2: só existe se você passou pela Fase de Batalha. Vale o mesmo da Principal 1.',
        '6. Fase Final: quem tem mais de 6 cartas na mão descarta até ficar com 6.',
      ],
    },
    {
      title: 'Invocar monstros',
      items: [
        'Só 1 Invocação-Normal ou Baixar por turno. Níveis 1 a 4 não pedem tributo, 5 e 6 pedem 1, e 7 ou mais pedem 2.',
        'Invocações-Especiais não têm limite por turno.',
        'Monstro baixado fica deitado e virado para baixo, em defesa. Ele não pode mudar de posição no turno em que entrou.',
        'Fusão usa uma carta que faz a fusão. Sincro soma os Níveis com um Regulador. Xyz junta monstros do mesmo Nível, que ficam embaixo dele como matéria. Link usa monstros virados para cima e aponta para outras zonas.',
      ],
    },
    {
      title: 'Batalha',
      items: [
        'Ataque contra ataque: o de menor ATK é destruído, e o dono dele perde a diferença em PV. Com ATK igual, os dois são destruídos.',
        'Ataque contra defesa: se o ATK for maior que a DEF, o defensor é destruído e ninguém perde PV. Se for menor, quem atacou perde a diferença.',
        'Sem monstros do outro lado, o ataque é direto e tira o ATK inteiro.',
      ],
    },
    {
      title: 'Magias, Armadilhas e correntes',
      items: [
        'Armadilha precisa ser baixada antes e só pode ser ativada a partir do turno seguinte. Magia Rápida baixada também espera o turno seguinte.',
        'Velocidade 1: Magias comuns e efeitos de Ignição. Velocidade 2: Magias Rápidas, Armadilhas e Efeitos Rápidos. Velocidade 3: Armadilhas de Resposta.',
        'Para responder em corrente, use velocidade 2 ou mais, e nunca menor que a da carta respondida.',
        'A corrente se resolve de trás para a frente: a última carta ativada resolve primeiro.',
      ],
    },
    {
      title: 'Jogando pela câmera',
      items: [
        'Deixe à vista o campo todo, o Deck, o Cemitério, o Deck Adicional e as cartas banidas. A mão aparece só pelo verso.',
        'Mostre à câmera as cartas que o efeito manda revelar.',
        'Nos torneios oficiais por câmera, 13 cartas são proibidas porque dependem de o oponente conferir algo escondido. O app avisa nos números do deck.',
      ],
    },
  ],
  keywords: [
    { key: 'Destruir', name: 'Destruir', text: 'Mandar a carta do campo ao Cemitério, por batalha ou por efeito.' },
    { key: 'Banir', name: 'Banir', text: 'Tirar a carta do jogo. Ela fica separada, ao lado do Cemitério.' },
    { key: 'Oferecer como Tributo', name: 'Oferecer como Tributo', text: 'Mandar o próprio monstro ao Cemitério como custo.' },
    { key: 'Negar', name: 'Negar', text: 'A carta ou o efeito fica sem valer.' },
    { key: 'Alvo', name: 'Escolher como alvo', text: 'A carta afetada é escolhida ao ativar, não ao resolver.' },
    { key: 'Marcador', name: 'Marcador', text: 'Contagem colocada em cima de uma carta, como o Marcador de Magia.' },
    { key: 'Ficha', name: 'Ficha', text: 'Monstro criado por um efeito. Não faz parte do deck e some ao sair do campo.' },
    { key: 'Matéria', name: 'Matéria', text: 'Monstro usado para invocar outro. Embaixo de um Xyz, é gasta para usar o efeito dele.' },
  ],
  note: 'Resumo com base no livro de regras oficial da Konami. Se uma carta disser algo diferente daqui, vale a carta.',
}
export default rules
