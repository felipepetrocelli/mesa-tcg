import type { GameRules } from '../types'

/** Guia de regras de Magic, em português e com palavras nossas (a política da Wizards não deixa copiar as regras dela). */
const rules: GameRules = {
  search: 'Buscar (ex.: combate, veneno, voar, comandante)',
  sections: [
    {
      title: 'Como vencer',
      items: [
        'Deixar o oponente com 0 de vida.',
        'O oponente precisar comprar uma carta com o grimório vazio.',
        'O oponente ter 10 ou mais marcadores de veneno.',
        'No Commander: causar 21 ou mais de dano de combate com o mesmo comandante.',
        'Algumas cartas dizem outros jeitos de vencer ou de perder.',
      ],
    },
    {
      title: 'Começo da partida',
      items: [
        'Dados ou moeda: quem ganha escolhe quem começa.',
        'Cada um começa com 20 de vida (40 no Commander) e compra 7 cartas.',
        'Mão ruim? Embaralhe e compre 7 de novo quantas vezes quiser. Quando ficar com a mão, ponha no fundo do grimório 1 carta para cada troca que fez.',
        'Quem começa não compra carta no primeiro turno.',
      ],
    },
    {
      title: 'O seu turno',
      items: [
        '1. Começo: desvire suas cartas, resolva o que acontece na manutenção e compre 1 carta.',
        '2. Primeira fase principal: baixe 1 terreno e conjure mágicas.',
        '3. Combate: ataque, se quiser.',
        '4. Segunda fase principal: ainda dá para conjurar mágicas e baixar o terreno do turno.',
        '5. Final: resolva os efeitos de fim de turno, descarte até ficar com 7 cartas e tire o dano das criaturas.',
      ],
    },
    {
      title: 'Terrenos e mana',
      items: [
        'Você pode baixar 1 terreno por turno, na sua fase principal.',
        'Vire o terreno para gerar mana e pague o custo escrito no canto da carta. O número é mana de qualquer cor.',
        'Mana que sobra some no fim de cada etapa ou fase.',
      ],
    },
    {
      title: 'Conjurar mágicas',
      items: [
        'Criaturas, artefatos, encantamentos, planeswalkers e feitiços: só na sua fase principal, com a pilha vazia.',
        'Mágicas instantâneas e cartas com Lampejo: a qualquer momento, também no turno do oponente.',
        'Tudo vai para a pilha, e o oponente pode responder. A última coisa que entrou resolve primeiro.',
        'Jogando pela câmera, diga o nome da mágica e o alvo, e espere o oponente dizer se responde.',
      ],
    },
    {
      title: 'Combate',
      items: [
        'Criatura que entrou neste turno não ataca, a não ser que tenha Ímpeto.',
        'Escolha os atacantes e vire-os. O oponente escolhe quem bloqueia; mais de uma criatura pode bloquear o mesmo atacante.',
        'Atacantes e bloqueadores causam dano ao mesmo tempo. Quem não foi bloqueado causa dano ao jogador ou ao planeswalker atacado.',
        'Criatura com dano igual ou maior que a resistência morre e vai para o cemitério.',
      ],
    },
    {
      title: 'Commander',
      items: [
        'Deck de 100 cartas, contando o comandante, com 1 cópia de cada carta. Só terrenos básicos se repetem.',
        'Todas as cartas precisam caber nas cores do comandante, contando os símbolos no texto.',
        'O comandante fica na zona de comando, e você pode conjurar ele de lá. Cada vez que ele volta para lá e você conjura de novo, custa 2 a mais.',
      ],
    },
    {
      title: 'Montar o deck',
      items: [
        'Nos outros formatos: 60 cartas ou mais, até 4 cópias de cada (terrenos básicos não têm limite) e reserva de até 15.',
        'Cada formato tem as suas cartas permitidas e banidas. O montador avisa quando uma carta não vale.',
      ],
    },
    {
      title: 'No app',
      items: [
        'Mude a sua vida no contador ao lado do seu nome: o oponente vê na hora. Clique no número para começar com 40 no Commander.',
        'Marcadores de +1/+1, lealdade e carga: escolha no painel e clique na carta, no vídeo.',
        'No fim do turno, tire os marcadores de dano das criaturas.',
      ],
    },
  ],
  keywords: [
    { key: 'Flying', name: 'Voar (Flying)', text: 'Só pode ser bloqueada por criaturas com Voar ou Alcance.' },
    { key: 'Reach', name: 'Alcance (Reach)', text: 'Pode bloquear criaturas com Voar.' },
    { key: 'Trample', name: 'Atropelar (Trample)', text: 'O dano que passa da resistência dos bloqueadores vai para o jogador ou planeswalker atacado.' },
    { key: 'Haste', name: 'Ímpeto (Haste)', text: 'Pode atacar e virar para usar habilidades no turno em que entrou.' },
    { key: 'Vigilance', name: 'Vigilância (Vigilance)', text: 'Não vira para atacar.' },
    { key: 'Deathtouch', name: 'Toque mortífero (Deathtouch)', text: 'Qualquer dano que ela causa a uma criatura é suficiente para destruir.' },
    { key: 'Lifelink', name: 'Vínculo com a vida (Lifelink)', text: 'Você ganha vida igual ao dano que ela causa.' },
    { key: 'First strike', name: 'Iniciativa (First strike)', text: 'Causa dano de combate antes das criaturas sem Iniciativa.' },
    { key: 'Double strike', name: 'Golpe duplo (Double strike)', text: 'Causa dano de combate duas vezes: junto com a Iniciativa e no dano normal.' },
    { key: 'Menace', name: 'Ameaçar (Menace)', text: 'Só pode ser bloqueada por duas ou mais criaturas.' },
    { key: 'Hexproof', name: 'Resistência a magia (Hexproof)', text: 'O oponente não pode escolher como alvo.' },
    { key: 'Ward', name: 'Salvaguarda (Ward)', text: 'Quando o oponente escolhe como alvo, ele paga o custo indicado ou a mágica é anulada.' },
    { key: 'Indestructible', name: 'Indestrutível (Indestructible)', text: 'Dano e efeitos de “destruir” não a destroem. Com resistência 0, ela ainda morre.' },
    { key: 'Flash', name: 'Lampejo (Flash)', text: 'Pode ser conjurada quando você poderia conjurar uma mágica instantânea.' },
    { key: 'Defender', name: 'Defensor (Defender)', text: 'Não pode atacar.' },
  ],
  note: 'Resumo feito para jogar no app, com palavras nossas. Na dúvida, vale o que está escrito na carta e as regras oficiais de Magic.',
}
export default rules
