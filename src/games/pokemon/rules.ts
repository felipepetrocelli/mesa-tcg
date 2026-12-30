import type { GameRules } from '../types'

/** Guia de regras do Pokémon TCG, em português e com palavras nossas (resumo para jogar, não o texto oficial). Os termos são os das cartas em português. */
const rules: GameRules = {
  search: 'Buscar (ex.: prêmio, veneno, recuar, mulligan)',
  sections: [
    {
      title: 'Como vencer',
      items: [
        'Pegar todas as suas cartas de Prêmio.',
        'Deixar o oponente sem nenhum Pokémon em jogo (nem Ativo, nem no Banco).',
        'O oponente precisar comprar a carta do começo do turno dele e não ter mais baralho.',
        'Se os dois vencerem ao mesmo tempo, quem venceu por mais motivos ganha. Empatou nisso: joga-se uma Morte Súbita, uma partida nova com 1 Prêmio para cada lado.',
      ],
    },
    {
      title: 'Começo da partida',
      items: [
        'Moeda ou dados: quem ganha escolhe quem começa, antes de ver a mão.',
        'Embaralhe as 60 cartas e compre 7.',
        'Escolha 1 Pokémon Básico da mão para ser o Ativo e, se quiser, até 5 para o Banco, todos virados para baixo.',
        'Separe as 6 cartas de cima do baralho, viradas para baixo e sem olhar: são os seus Prêmios.',
        'Os dois viram os Pokémon para cima e a partida começa.',
      ],
    },
    {
      title: 'Mulligan: mão sem Pokémon Básico',
      items: [
        'Mostre a mão ao oponente, embaralhe tudo de volta e compre 7 cartas de novo. Repita até ter um Pokémon Básico.',
        'Para cada mulligan seu, o oponente pode comprar 1 carta a mais, depois que os Prêmios estiverem separados. Se vier um Básico, ele pode ir para o Banco.',
        'Se os dois estão sem Básico, os dois refazem a mão e ninguém compra a mais por isso.',
      ],
    },
    {
      title: 'Primeiro turno',
      items: [
        'Quem começa compra carta normalmente, mas não pode atacar nem usar Apoiador no primeiro turno.',
        'Quem joga em segundo já pode atacar e usar Apoiador.',
        'Ninguém evolui Pokémon no próprio primeiro turno.',
        'Se uma carta disser que pode, vale a carta.',
      ],
    },
    {
      title: 'O seu turno',
      items: [
        '1. Compre 1 carta.',
        '2. Faça o que quiser, em qualquer ordem: Básicos no Banco (até 5 no total), evoluir, 1 Energia da mão, cartas de Treinador, Habilidades e recuar.',
        '3. Ataque, se puder. O ataque encerra o seu turno.',
        'Entre um turno e outro acontece o Checape Pokémon: é a hora de resolver veneno, queimadura, sono e paralisia.',
      ],
    },
    {
      title: 'Limites por turno',
      items: [
        '1 Energia ligada da mão.',
        '1 Apoiador.',
        '1 Estádio, que substitui o que estiver em jogo. Não dá para jogar um Estádio com o mesmo nome do que já está na mesa.',
        '1 recuo.',
        'Itens e Ferramentas Pokémon: quantos quiser. Cada Pokémon só leva 1 Ferramenta.',
      ],
    },
    {
      title: 'Evoluir e recuar',
      items: [
        'Básico vira Estágio 1, e Estágio 1 vira Estágio 2. A carta nova vai em cima da antiga.',
        'Um Pokémon não evolui no turno em que entrou em jogo, nem duas vezes no mesmo turno.',
        'Ao evoluir, ele mantém o dano, as Energias e a Ferramenta, e perde as Condições Especiais.',
        'Para recuar, descarte do Pokémon Ativo as Energias do custo de Recuo e troque ele por um do Banco. No Banco, ele também perde as Condições Especiais.',
      ],
    },
    {
      title: 'Atacar',
      items: [
        'Só o Pokémon Ativo ataca, e precisa ter as Energias do custo ligadas nele. Energia incolor é paga com qualquer tipo. As Energias continuam ligadas, a não ser que o ataque mande descartar.',
        'Ordem da conta: dano do ataque, com o que as cartas somam ou tiram do lado de quem ataca; depois a Fraqueza; depois a Resistência; por fim, os efeitos no Pokémon que defende.',
        'Fraqueza: o dano do tipo indicado dobra (×2). Resistência: o dano do tipo indicado cai 30. Vale o que está escrito na carta.',
        'Fraqueza e Resistência não contam para Pokémon no Banco, a não ser que a carta diga.',
        'Cada contador de dano vale 10. “Coloque contadores de dano” não é dano de ataque: não usa Fraqueza nem Resistência.',
      ],
    },
    {
      title: 'Nocaute e Prêmios',
      items: [
        'Um Pokémon com dano igual ou maior que o PS está Nocauteado: ele e tudo que estava ligado a ele vão para a pilha de descarte.',
        'O oponente de quem perdeu o Pokémon pega os Prêmios. Quem perdeu o Ativo escolhe outro do Banco para o lugar.',
        '1 Prêmio: Pokémon comum.',
        '2 Prêmios: Pokémon ex, Pokémon V, V-ASTRO (VSTAR), GX e os antigos EX.',
        '3 Prêmios: Pokémon ex de Megaevolução, VMAX e ALIADOS-GX (TAG TEAM).',
        'Na dúvida, leia a caixa de regras no pé da carta. Efeitos podem dar Prêmio a mais ou a menos.',
      ],
    },
    {
      title: 'Condições Especiais',
      items: [
        'Só o Pokémon Ativo fica com uma Condição Especial. Ela sai quando ele vai para o Banco ou evolui.',
        'Adormecido, Paralisado e Confuso não se juntam: a nova substitui a anterior. Envenenado e Queimado podem ficar junto com qualquer uma.',
        'No Checape Pokémon, resolva nesta ordem: Envenenado, Queimado, Adormecido, Paralisado.',
      ],
    },
    {
      title: 'Montar o deck',
      items: [
        '60 cartas, com pelo menos 1 Pokémon Básico.',
        'Até 4 cartas com o mesmo nome. Energia Básica não tem limite.',
        'Só 1 carta ÁS TÁTICO (ACE SPEC) e só 1 Pokémon Radiante no deck inteiro.',
      ],
    },
    {
      title: 'Formatos',
      items: [
        'Padrão: só cartas recentes, com as marcas de regulamentação H, I e J (a letra no canto de baixo da carta). A lista muda todo ano.',
        'Expandido: cartas da série Black & White em diante, com uma lista de cartas proibidas.',
        'Livre: vale o que vocês combinarem.',
      ],
    },
    {
      title: 'No app',
      items: [
        'Pegou um Prêmio? Clique em “Peguei 1 prêmio”: o oponente vê o número na hora. O app conta quantos faltam para você.',
        'Dano: escolha o valor em Marcadores e clique na carta, no vídeo. Clique em cima de um dano que já está lá para somar.',
        'Com um Pokémon Nocauteado, tire os marcadores dele do vídeo.',
      ],
    },
  ],
  keywords: [
    { key: 'Poisoned', name: 'Envenenado (Poisoned)', text: 'A cada Checape Pokémon, leva 1 contador de dano (10). Alguns ataques envenenam mais forte.' },
    { key: 'Burned', name: 'Queimado (Burned)', text: 'A cada Checape Pokémon, leva 2 contadores de dano (20). Depois, o dono joga uma moeda: cara, deixa de estar Queimado.' },
    { key: 'Asleep', name: 'Adormecido (Asleep)', text: 'Não ataca nem recua. A cada Checape Pokémon, o dono joga uma moeda: cara, acorda; coroa, continua Adormecido.' },
    { key: 'Paralyzed', name: 'Paralisado (Paralyzed)', text: 'Não ataca nem recua. Passa sozinho no Checape Pokémon depois do próximo turno do dono.' },
    { key: 'Confused', name: 'Confuso (Confused)', text: 'Pode recuar. Para atacar, joga uma moeda: cara, ataca normalmente; coroa, o ataque não acontece e ele leva 3 contadores de dano (30).' },
    { key: 'Ability', name: 'Habilidade (Ability)', text: 'Efeito do Pokémon que não é ataque: usar não encerra o turno. Muitas só valem uma vez por turno.' },
    { key: 'Rule Box', name: 'Caixa de Regras (Rule Box)', text: 'O aviso no pé de cartas como Pokémon ex e Pokémon V. Algumas cartas tratam diferente quem tem Caixa de Regras.' },
    { key: 'GX', name: 'Ataque GX', text: 'Cada jogador usa só 1 ataque GX por partida.' },
    { key: 'VSTAR Power', name: 'Poder V-ASTRO (VSTAR Power)', text: 'Cada jogador usa só 1 Poder V-ASTRO por partida, seja ataque ou Habilidade.' },
  ],
  note: 'Resumo feito para jogar no app. Na dúvida, vale o que está escrito na carta e o livro de regras oficial do Pokémon TCG.',
}
export default rules
