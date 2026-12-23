import type { Lesson } from './types'

/** Aulas por líder, em português: um Líder de deck pronto por entrada. */
export default {
  'OP18-060': {
    style: 'Jogar do lixo', hard: 2,
    idea: 'O lixo é a sua segunda mão. Uma vez por turno, quando um Personagem seu entra em campo vindo do lixo, você compra 2 e descarta 1, e a carta descartada pode ser o próximo a voltar. Com um Personagem de 8000 de poder base ou mais em campo, o Líder ainda troca 1 carta da mão por 1 DON!! ativo.',
    plan: [
      'Encha o lixo e procure peças: Saint Gunko de custo 1 e Abyss Pentagram fazem as duas coisas, e I\'m Late, I\'m Very Late!! acha um Holy Knights.',
      'Com 4 DON!!, I\'ll Make the Call ou a Saint Gunko de custo 1 trazem do lixo um Holy Knights de custo 6 ou menos. É aqui que o Líder começa a comprar cartas todo turno.',
      'Desça Saint Shamrock: no turno em que entra, ele traz outro Holy Knights do lixo. Cerberus dá [Rush] ou [Unblockable] a ele para o golpe final.',
    ],
    keys: [
      ['OP18-084', 'Por 4 DON!! joga do lixo um Holy Knights de custo até 6. Fica em campo e repete todo turno.'],
      ['OP18-119', 'Entra com outro corpo do lixo e, se for nocauteado, volta descartando 1 carta. Com 9000 de poder, liga o DON!! do Líder.'],
      ['OP18-088', 'Com 6 DON!! ou mais em campo, nocauteia um Personagem de custo 4 ou menos ao entrar.'],
      ['OP18-093', 'Bloqueador que também é counter de 2000. O Saint Killingham preto o traz do lixo de graça.'],
    ],
    care: ['A compra do Líder é uma por turno: não gaste duas voltas do lixo no mesmo turno se uma basta.', 'Descarte o que você quer jogar do lixo. Guarde na mão os counters e o Saint Shamrock, que o lixo não traz de volta.'],
    why: {
      hand: 'Fique. Abyss Pentagram e a Saint Gunko de custo 1 já enchem o lixo nos primeiros turnos e acham as peças que faltam. Killingham e Shamrock viram o meio e o fim da partida, e Cerberus é um counter de 2000 enquanto espera.',
      turn: 'O efeito da Saint Gunko traz do lixo um Holy Knights de custo até 6 por 4 DON!!, e como ele vem do lixo o seu Líder compra 2 cartas. Jogar o mesmo Personagem da mão custa mais e não liga o Líder. Ainda sobram 3 DON!!.',
      win: [
        'São dois ataques contra um bloqueador e 4000 de counter na mão. Com 3 DON!! no Killingham e 4 no Líder, os dois chegam a 9000, que é 5000 + 4000. Ele só consegue parar um.',
        'São precisos dois acertos. Sommers com 1 DON!! chega a 7000 e passa pelo counter de 2000 da mão. O último ataque tem que vencer também a carta que ele pega da vida, um evento de +3000: por isso os 5 DON!! no Líder, 10000 = 5000 + 2000 + 3000.',
      ],
    },
  },
  'OP09-042': {
    style: 'Personagens grandes', hard: 2,
    idea: 'Por 5 DON!! descansados e 1 carta descartada, o Líder joga da mão um Personagem Cross Guild de qualquer custo. Na prática, a partir de 5 DON!! todo Personagem grande do deck custa 5 e uma carta.',
    plan: [
      'Junte cartas: Mr.3 de custo 1, o evento Cross Guild e a Alvida de custo 4 trocam cartas fracas por peças grandes.',
      'No turno de 5 ou 6 DON!!, use o Líder para descer a Alvida de custo 9: ela compra 2 e ainda joga outro Cross Guild de custo até 8 da mão.',
      'Com o campo cheio, use o Líder com 5 DON!! e pague outra carta com o resto. O Buggy de custo 10 fecha o campo e tira um Personagem do oponente.',
    ],
    keys: [
      ['EB05-021', 'O melhor alvo do Líder: dois Personagens grandes por 5 DON!!.'],
      ['ST25-003', 'Compra 2, descarta 1, joga outro de custo até 4 e protege seus Cross Guild de efeitos.'],
      ['OP09-048', 'Bloqueador de 7000 que compra 2 e descarta 1.'],
      ['OP18-047', 'Deixa o Líder com [Unblockable] no turno: serve para fechar a partida.'],
    ],
    care: ['Depois do efeito da Alvida de custo 9 você não joga mais Personagens no turno. Jogue os pequenos antes.', 'O Buggy de custo 10 vai para o fundo do deck se você não tiver 5 Personagens de custo 5 ou mais. Com dois grandes em campo, Cabaji, Mohji e a Alvida de custo 4 passam a contar.'],
    why: {
      hand: 'Fique. Com a Alvida de custo 9 na mão, o efeito do Líder com 5 DON!! já põe dois Personagens grandes em campo. Mr.3 procura mais peças no primeiro turno, e Mohji e Cabaji são counters de 2000.',
      turn: 'A Alvida deixa um corpo de 5000 e ainda compra 3 e descarta 2. No próximo turno o efeito do Líder vai pedir uma peça grande e uma carta para descartar, e ela procura as duas. Mr.3 só ajuda se sair de campo, e o Mr.1 não resolve nada agora.',
      win: [
        'O Mr.1 ataca primeiro com 2 DON!!. Se ele bloquear, o Líder com 4 DON!! chega a 9000, que é 5000 + os 4000 de counter da mão. Se ele gastar counter no Mr.1, use o efeito do Líder: o Buggy de custo 10 tira o bloqueador, e o Líder ataca com o que sobrou.',
        'São precisos dois acertos. Mr.1 com 3 DON!! chega a 6000 e vence o counter de 1000. A carta da vida é outro counter de 1000: o Líder precisa de 7000, então guarde 2 DON!! para ele.',
      ],
    },
  },
  'OP18-079': {
    style: 'Defesa com a vida', hard: 3,
    idea: 'O Líder descansa com 2 DON!!, descarta uma carta CP e põe a carta do topo do deck na sua vida. Quase todo o CP9 tem [Trigger], então atacar a sua vida pode custar caro para o oponente.',
    plan: [
      'Use o Líder nos turnos em que atacar com 5000 não faria diferença. Charlotte Pudding troca uma carta com [Trigger] por 3.',
      'Kalifa e Kaku põem uma carta CP da mão na vida, virada para cima: você escolhe qual [Trigger] espera o oponente.',
      'Rob Lucci e Jabra tiram vida do oponente direto. Com 10 DON!!, Buster Call tira todos os Personagens da mesa, os seus e os dele, e põe até 3 Vice-Almirantes diferentes deste deck, um deles com [Rush].',
    ],
    keys: [
      ['OP18-100', '7000 de poder, compra 1 e prepara um [Trigger] na vida.'],
      ['OP18-113', 'Tira 1 vida ao entrar e outra se for nocauteado, sem ativar [Trigger].'],
      ['OP18-105', 'Counter de 2000. Na vida, ativa o [Trigger] de outra carta CP da sua mão.'],
      ['OP18-117', 'Vira a mesa no fim, mas joga fora toda a sua vida: use para vencer logo.'],
    ],
    care: ['Usar o Líder o deixa descansado: naquele turno ele não ataca.', 'Vida virada para cima é informação: o oponente vê o [Trigger] que vem. Kalifa e Kaku também podem pôr a carta no fundo da vida, para mais tarde.'],
    why: {
      hand: 'Troque. Todas as cartas custam 6 ou mais: você passaria os primeiros turnos sem jogar nada, e só a Kalifa serve de counter. O deck precisa de Spandam, Pudding ou Fukurou no começo.',
      turn: 'Com 2 vidas, a prioridade é não cair. Kalifa deixa um corpo de 7000, compra 1 e coloca na vida uma carta CP da mão, tudo de uma vez. O efeito do Líder dá a mesma vida, mas cobra 2 DON!!, 1 carta e o descanso do Líder sem deixar ninguém em campo.',
      win: [
        'Comece com Kalifa a 7000. Se ele gastar os 4000 de counter nela, o ataque do Líder entra e Momonga, que tem [Rush], fecha. Se deixar passar, esqueça o Momonga: com os 7 DON!!, o Líder chega a 12000, mais do que tudo o que ele tem na mão com a carta da vida.',
        'O Líder com 1 DON!! chega a 6000 e vence o counter de 1000. Aí jogue Rob Lucci: ao entrar, ele descarta a última vida. Jabra ataca com 8000, exatamente 5000 + 1000 + os 2000 da carta que ele pegou da vida.',
      ],
    },
  },
  'OP17-039': {
    style: 'Ataque que compra cartas', hard: 2,
    idea: 'Ao atacar com o Líder, descarte 1 carta e revele a do topo: se for Rocks Pirates, compre 2. Quase todo o deck é Rocks Pirates, então cada ataque do Líder costuma render uma carta a mais e escolher o que fica na mão.',
    plan: [
      'Ataque com o Líder todo turno em que puder, mesmo sem passar: a compra vale o ataque. Kyo e Don Marlon são bons corpos enquanto isso.',
      'Edward.Newgate por 6 DON!! vira +3000 no Líder uma vez por turno, atacando ou defendendo.',
      'Rocks.D.Xebec de custo 10 joga até dois Rocks Pirates da mão, de custo somado até 9. Depois, os eventos de custo 0 protegem a vantagem.',
    ],
    keys: [
      ['OP17-118', 'Até três Personagens num turno só. Na mão, vale 2000 de counter se nenhum Personagem seu tem counter.'],
      ['OP17-040', '8000 de poder por 6 DON!!, compra 1 e fortalece o Líder.'],
      ['OP17-044', 'Descansado, obriga o oponente a atacar só ele: protege Líder e campo.'],
      ['OP17-055', 'Evento de custo 0: +2000 na defesa ou, por 1 DON!!, Rocks sem bloqueio no seu turno.'],
    ],
    care: ['Poucas cartas têm counter escrito: sua defesa são os eventos de custo 0. Guarde um ou dois.', 'Descarte para o Líder a carta repetida ou cara demais para agora, nunca o evento de que vai precisar na defesa.'],
    why: {
      hand: 'Troque. São três Shikis de custo 7 e um Newgate de custo 6: antes disso só o Kaido entra em campo. Nenhuma dessas cartas tem counter, então você tomaria os primeiros ataques sem defesa.',
      turn: 'Captain John é um corpo de 6000 e, enquanto está descansado, o oponente só pode atacar ele. Descanse o próprio John para comprar 1 e descartar 1: a proteção já fica ligada. Kyo e Gloriosa também entram, mas o Líder continua exposto.',
      win: [
        'São precisos dois acertos. Captain John ataca com 6000 e vence o counter de 1000. A carta da vida é um evento de +3000, por isso todos os 4 DON!! vão para o Líder: 9000 = 5000 + 1000 + 3000.',
        'Gloriosa põe o Yamato bloqueador no fundo do deck. O Newgate acerta com 8000. Com 1 DON!! e o efeito do Newgate (descarte 1 carta: +3000 ao Líder), o Líder chega a 9000 e passa pelo counter de 2000 da carta da vida.',
      ],
    },
  },
  'OP18-021': {
    style: 'Estágios', hard: 2,
    idea: 'Uma vez por turno, o Líder devolve 1 DON!! e joga da mão um Estágio de custo até 5. Os Estágios deste deck compram 1 carta e devolvem o DON!! ao entrar, então a troca sai quase de graça. E cada Estágio na mão vale 3000 de counter.',
    plan: [
      'Iceburg acha até dois Estágios ou Water Seven. Use o Líder desde o primeiro turno em que tiver um Estágio na mão.',
      'Franky de custo 6 joga outro Personagem ou Estágio da mão e, com um Estágio de custo 5 em campo, descansa um Personagem do oponente.',
      'Monkey.D.Luffy de custo 6 tem [Rush] quando o oponente tem 5 DON!! ou mais, e pode devolver 2 DON!! ativos para atacar de novo.',
    ],
    keys: [
      ['OP18-034', 'Duas cartas por 6 DON!!, e abre caminho para os ataques.'],
      ['EB02-061', 'Ataca no turno em que entra e pode atacar duas vezes, ao custo de levar 1 vida para a mão.'],
      ['OP18-076', 'Na defesa, descanse o Estágio: +1000 no Líder e em até dois Personagens.'],
      ['OP18-027', '6000 de poder que ativa 2 DON!!: na prática custa 3.'],
    ],
    care: ['Só existe um Estágio em campo por vez: use o efeito do atual antes de trocar.', 'Não jogue todos os Estágios: na mão, cada um segura um ataque de 7000 no Líder.'],
    why: {
      hand: 'Fique. Iceburg procura duas cartas no segundo turno, e o Líder joga um desses Estágios por turno devolvendo só 1 DON!!. Enquanto esperam na mão, cada Estágio vale 3000 de counter.',
      turn: 'Use o Líder antes de gastar DON!!: por 1 DON!! devolvido ele joga da mão um Estágio de custo 5, que compra 1 carta e põe 1 DON!! de volta descansado. Você ainda fica com 6 DON!! ativos, o bastante para jogar o Luffy ou o Franky de custo 6 no mesmo turno.',
      win: [
        'Basta um acerto. Zoro & Sogeking com 6000 obriga o oponente a gastar pelo menos 2000 de counter. O Líder com os 4 DON!! chega a 9000, e o que sobrou na mão dele só alcança 4000.',
        'São precisos dois acertos. Zoro & Sogeking com 1 DON!! chega a 7000 e vence o counter de 2000. A carta da vida é mais um counter de 2000: o Líder precisa dos outros 4 DON!!, 9000 = 5000 + 2000 + 2000.',
      ],
    },
  },
  'ST10-002': {
    style: 'Turno extra', hard: 3,
    idea: 'O Líder tem 6000 de poder e só 3 vidas. Ele ganha 1 DON!! ativo se você tiver 0 ou pelo menos 8 em campo: chega primeiro nos 10 DON!! e volta rápido depois de gastar tudo no turno extra.',
    plan: [
      'Acelere: Yamato, Bon Kurei e Zoro-Juurou põem DON!! a mais em campo enquanto as Namis procuram peças.',
      'Com 8 DON!! ou mais, use o Líder no começo de cada turno. Zoro e Gol.D.Roger dão +2000 ao Líder também na defesa.',
      'Monkey.D.Luffy de custo 10 devolve 10 DON!! e dá um turno extra. Com 0 DON!!, o Líder dá 1 ativo, e com ele Nico Robin compra 3 e devolve mais 4.',
    ],
    keys: [
      ['OP05-119', 'O plano do deck: 12000 de poder e um turno a mais.'],
      ['EB05-033', 'Depois do turno extra, refaz a mão e os DON!!. Antes disso, é counter de 2000.'],
      ['EB04-007', '9000 de poder e +2000 no Líder até o fim do turno do oponente.'],
      ['OP17-074', 'Bloqueador que acelera 1 DON!!.'],
    ],
    care: ['O Luffy de custo 10 manda seus outros Personagens para o fundo do deck: ataque com eles antes.', 'O efeito do Líder é um por turno: no turno do Luffy, use-o só depois de devolver os 10 DON!!.'],
    why: {
      hand: 'Troque. Só a Nico Robin sai antes do turno de 7 DON!!, e ela também é o único counter. As outras quatro são cartas de fim de partida: uma basta, quatro travam a mão.',
      turn: 'O Líder tem que vir primeiro: com 8 DON!! ou mais em campo ele adiciona 1 DON!! ativo, e de 9 você vai a 10. Isso paga o Luffy de custo 10, que devolve os 10 DON!! e dá outro turno só para você. Jogar o Roger ou atacar antes atrapalha essa conta.',
      win: [
        'São dois ataques de 6000 contra um bloqueador e um counter de 1000. Os 5 DON!! vão todos para o Yamato, que tem 1000 de poder, e o Líder já ataca com 6000 sozinho. Ele só consegue parar um.',
        'O Zoro com 9000 já vence os 4000 de counter da mão, então não precisa de DON!!. O Líder leva os 4 e chega a 10000, que vence os 4000 da mão mais os 1000 da carta da vida.',
      ],
    },
  },
  'OP14-001': {
    style: 'Troca de poder', hard: 3,
    idea: 'Uma vez por turno, o Líder troca o poder base de dois Personagens Supernovas ou Heart Pirates. Um grande que já atacou ou acabou de entrar empresta o poder dele para um pequeno, que vira atacante.',
    plan: [
      'Ponha Supernovas baratos em campo: Luffy de custo 1, Basil Hawkins e Urouge. Eles são os que recebem o poder.',
      'Jewelry Bonney de custo 5 é a melhor jogada do meio: 7000 de poder, compra 2 e joga até dois Personagens de 2000 ou menos.',
      'Trafalgar Law e Zoro entram com [Rush]. Ataque com o grande, troque o poder e ataque de novo com o pequeno.',
    ],
    keys: [
      ['EB05-001', 'Compra 2, enche o campo e serve de fonte de poder para a troca.'],
      ['OP14-004', 'Com 5000 ou mais ganha [Rush]: entra, recebe o poder na troca e ataca.'],
      ['OP14-002', 'Com 5000 ou mais, ao atacar compra 1 e nocauteia um Personagem de até 3000 de poder base.'],
      ['OP14-009', '10000 com [Rush]. Na defesa, descarta 2 e empresta o poder dele ao Líder.'],
    ],
    care: ['A troca vale só neste turno e mexe no poder base: DON!! e bônus ficam com quem já estavam.', 'Lucky.Roux, Koby e Edward.Newgate não são Supernovas nem Heart Pirates: não entram na troca do Líder.'],
    why: {
      hand: 'Troque. Luffy procura uma peça e Koby é counter, mas as outras três custam 9 e 10 e ficam paradas quase a partida toda. O plano do Law precisa de Personagens pequenos e da Jewelry Bonney de custo 5.',
      turn: 'Ataque com a Bonney primeiro, com os 7000 dela. Depois que ela descansou, use o Líder para trocar o poder base dela com um Supernova pequeno, como o Urouge: são dois ataques de 7000, e o Urouge ainda compra 1 ao atacar. Trocar antes desperdiça o ataque da Bonney.',
      win: [
        'São dois ataques de 6000 contra um bloqueador e um counter de 1000: 4 DON!! no Hawkins e 1 no Líder. Ele só consegue parar um. O efeito do Líder nem é preciso aqui.',
        'São precisos dois acertos em três ataques, e ele tem um bloqueador. Lucky.Roux e Koby com 3 DON!! cada chegam a 5000. O Líder com 1 DON!! ataca por último com 6000, porque a carta da vida é um counter de 1000.',
      ],
    },
  },
  'EB05-010': {
    style: 'Vida e dois ataques', hard: 2,
    idea: 'Uma vez por turno, o Líder deixa ativo de novo um Personagem de atributo Sabedoria com 6000 de poder ou menos: ele ataca duas vezes, ou ataca e fica em pé. E, quando um deles sem [Blocker] é nocauteado, você ganha 1 vida (uma vez por turno).',
    plan: [
      'Atlas e Lilith procuram peças. Charlotte Pudding de custo 3 troca uma carta com [Trigger] por 3.',
      'Nico Robin de custo 6 joga da mão outro Sabedoria de custo até 5: com Nami, são dois corpos de 6000 e 1 vida.',
      'Ataque com um de 6000, ative-o com o Líder e ataque de novo. Shanks de custo 10 descansa todos os Personagens do oponente e ataca no mesmo turno.',
    ],
    keys: [
      ['EB05-016', 'Dois Personagens por 6 DON!!. O melhor turno do meio da partida.'],
      ['EB05-055', '6000 de poder e 1 vida. É Sabedoria, então o Líder a ativa.'],
      ['EB05-052', 'Pode ir para o lixo no lugar de você levar o dano.'],
      ['OP17-022', '[Rush] de 12000 e nenhum bloqueador em pé.'],
    ],
    care: ['O Líder só ativa quem tem Sabedoria e até 6000 de poder: dar DON!! antes passa do limite. Ataque, ative e só então dê os DON!!.', 'Trafalgar Law, Shanks e Sweet 3 Generals não são Sabedoria.'],
    why: {
      hand: 'Troque. Olvia e Nojiko não têm poder, e os dois Shanks só entram com 10 DON!!. Faltam a Charlotte Pudding, que compra cartas, e a Nico Robin de custo 6, que põe dois corpos em campo.',
      turn: 'A Nico Robin de custo 6 entra no seu turno e traz da mão, de graça, outro Personagem de Sabedoria de custo até 5: a Pudding. E a Pudding, ao entrar, ainda pode trocar uma carta com [Trigger] por 3 novas. São as duas jogadas pelo preço de uma.',
      win: [
        'O efeito do Líder faz a Lilith atacar duas vezes. Lilith e Líder batem com 5000 cada: ele só tem um counter de 1000 para parar um deles. Depois ative a Lilith e dê os 2 DON!! que sobraram: 7000 vence os 2000 da carta da vida.',
        'São quatro ataques, porque o Líder ativa a Olvia de novo, e ele precisa levar três. O Estágio na mão do Franky vale 3000 de counter e para um deles. Guarde 1 DON!! para o segundo ataque da Olvia: 6000 vence os 1000 da carta da vida.',
      ],
    },
  },
  'OP18-022': {
    style: 'Vários ataques do Líder', hard: 3,
    idea: 'Com 3 DON!! no Líder, ao atacar ele pode ficar ativo de novo e atacar outra vez. O preço: ele não desvira na sua próxima fase de desvirar. O deck é feito para pagar esse preço, com cartas que ativam o Líder.',
    plan: [
      'Procure Gonbe e Chimney com Nami e com o evento Shoot Down That Flag. Juntos, descansam e ativam o Líder para mais um ataque.',
      'Nico Robin de custo 4 ativa uma carta Water Seven e 1 DON!! no fim do turno. O Líder é Water Seven: ela o deixa em pé para defender e para atacar no turno seguinte.',
      'Junte tudo num turno: Líder com 3 DON!! ataca, fica ativo, ataca de novo, Chimney o ativa e ele ataca pela terceira vez.',
    ],
    keys: [
      ['OP18-028', 'Com Gonbe em campo, um ataque a mais do Líder.'],
      ['OP18-025', 'Metade do combo. Descansado no fim do turno, ativa o Líder.'],
      ['OP18-031', 'Ativa o Líder e 1 DON!! todo fim de turno.'],
      ['OP18-036', 'Vai para o lixo no fim do turno: compra 1 e ativa o Líder. Na mão, é counter de 2000.'],
    ],
    care: ['Só use o efeito do Líder se for vencer ou se tiver como ativá-lo no fim do turno. Sem isso, ele passa o próximo turno descansado.', 'O bônus dos DON!! só vale no seu turno: na defesa, conte com os counters.'],
    why: {
      hand: 'Troque. São quatro eventos e um Luffy sem poder: ninguém para atacar nem para defender. O deck vence com um campo de Nami, Nico Robin e Zoro & Sogeking, e os eventos entram depois.',
      turn: 'A Nico Robin é o maior corpo que você pode jogar e, no fim do seu turno, ativa 1 carta Water Seven e 1 DON!!. O seu Líder é Water Seven: ataque com ele e ele volta ativo para a defesa. Gonbe e Sanji sozinhos não mudam o campo.',
      win: [
        'O Líder ataca, e ele bloqueia ou perde a vida. Chimney ativa o Líder de novo. Com 3 DON!!, ele chega a 8000 e o próprio efeito o ativa mais uma vez: os dois ataques finais vencem os 2000 de counter que ele pode ter.',
        'São precisos três acertos, sem bloqueador do outro lado. Zoro & Sogeking com 1 DON!! ataca com 7000 e o Líder com 3 ataca com 8000. O efeito do Líder o ativa, e o último DON!! faz 9000: vence os 2000 da mão mais as duas cartas da vida.',
      ],
    },
  },
  'OP13-004': {
    style: 'Personagens de custo alto', hard: 1,
    idea: 'Com 1 DON!! no Líder e um Personagem de custo 8 ou mais em campo, seu Líder e todos os seus Personagens ganham +1000. Jaguar.D.Saul, Ripley e Loki ganham +12 de custo sozinhos: basta um deles para ligar tudo.',
    plan: [
      'Usopp e Sanji preparam a mão e o lixo. Com 4 ou 5 vidas o Líder tem só 4000 de poder: não se assuste em perder a primeira ou a segunda vida.',
      'No turno de 4 DON!!, desça Jaguar.D.Saul ou Ripley. Com custo 12 em campo, seus Personagens de custo 2 ganham +3000 e viram atacantes de 5000.',
      'Monkey.D.Luffy de custo 8 entra com [Rush] e traz um pequeno do lixo. Com 1 DON!! no Líder, todo o campo sobe mais 1000.',
    ],
    keys: [
      ['OP17-089', 'Por 4 DON!!, liga o campo inteiro e ainda procura uma carta Elbaph.'],
      ['EB05-047', 'Liga o campo e, descartando 1, traz um de custo 2 do lixo. Na mão, é counter de 2000.'],
      ['OP17-119', '8000 (11000 no turno do oponente), difícil de nocautear.'],
      ['OP17-084', 'Com custo 12 em campo, deixa um atacante com [Unblockable] neste turno.'],
    ],
    care: ['Tudo depende do Personagem de custo 12. Quando puder, tenha dois em campo.', 'O bônus do Líder pede 1 DON!! nele: dê esse DON!! antes do primeiro ataque do turno.'],
    why: {
      hand: 'Fique. Saul e Ripley contam como custo 16 em campo: com 1 DON!! no Líder, todos ganham +1000 já no turno de 4 DON!!. Usopp procura mais Elbaph, e Docking Six dá sequência no turno de 5.',
      turn: 'O Docking Six é um corpo de 7000 que ainda joga do lixo, de graça, um Chapéu de Palha de custo 2 ou menos, como a Nico Robin ou o Usopp, que ganham +3000 com o Saul em campo. São dois atacantes a mais por 5 DON!!. Loki custa 6 e entra sozinho.',
      win: [
        'São precisos três acertos em quatro ataques, e ele só tem um counter de 1000 na mão. Saul bate com 6000 primeiro. Depois, 1 DON!! no Líder dá +1000 a todos: Chopper e Brook atacam com 5000, e o Líder fecha com 7000, que vence o +2000 do evento que está na vida.',
        'Com 1 DON!! no Líder todos ganham +1000 e você tem quatro ataques de 6000 ou mais. Cabaji para um com o counter de 2000 e o Mihawk bloqueia outro. Os dois que sobram são os que faltavam.',
      ],
    },
  },
  'OP15-058': {
    style: 'Poucos DON!!, muitas cartas', hard: 3,
    idea: 'Seu deck de DON!! tem só 6 cartas, mas a partir do segundo turno o Líder devolve ao campo até 5 por turno: 1 ativo e 4 descansados, que vão para um Personagem. Cada DON!! que você gasta com DON!! −1 volta no turno seguinte.',
    plan: [
      'Use o Líder em todo turno, sem falta, a partir do segundo. No seu terceiro turno você já joga com 6 DON!!.',
      'Gaste DON!! à vontade: Ohm, Satori e Shura compram 1 por DON!! −1, e os eventos de custo 0 compram ou tiram Personagens do campo.',
      'Enel de custo 6 é quem vence: 10000 de poder enquanto você tiver 6 DON!! ou menos, e os efeitos do oponente não o tiram do campo.',
    ],
    keys: [
      ['OP15-118', 'Desce no seu terceiro turno. Dali em diante, os DON!! descansados do Líder vão para ele.'],
      ['OP15-067', 'Custo 1 com [Rush]: ataca com os DON!! que o Líder dá.'],
      ['OP05-077', '−5000 num Personagem: abre caminho ou o deixa fraco para um ataque.'],
      ['OP15-075', 'Remoção de custo 0 no seu turno, +2000 na defesa.'],
    ],
    care: ['Use os DON!! −1 antes do efeito do Líder: ele só devolve o que está no deck de DON!!.', 'Os 4 DON!! descansados precisam de um Personagem em campo: jogue um antes de usar o Líder.'],
    why: {
      hand: 'Troque. Só o Ohm é Personagem, e com 2000 de poder. Os eventos gastam DON!! e não seguram o campo, e os 4 DON!! descansados do Líder precisam de um Personagem que valha a pena. Procure o Enel de custo 6 ou o Trafalgar Law.',
      turn: 'Use o Líder em todo turno: ele devolve 1 DON!! ativo e dá até 4 descansados a um Personagem, que ataca muito mais forte. Aqui você vai a 5 DON!! ativos, o bastante para jogar o Senor Pink de custo 5. O Law e o Varie gastam DON!! antes de o Líder trabalhar.',
      win: [
        'Basta um acerto, e ele tem um bloqueador e um counter de 2000. São três ataques de 5000: o seu Líder, Shura com os 3 DON!! descansados que o efeito do Líder dá, e Ohm com os DON!! ativos que sobraram. Ele para dois.',
        'São precisos dois acertos. O Líder com 1 DON!! chega a 6000 e vence o counter de 1000. Depois use o efeito dele em Shura: 3 DON!! descansados mais os 2 ativos fazem 7000, que vence o 1000 da mão e o 1000 da vida.',
      ],
    },
  },
  'OP13-001': {
    style: 'Defesa com DON!!', hard: 2,
    idea: 'Com 1 DON!! no Líder, no ataque do oponente você pode descansar DON!! ativos: cada um dá +2000 ao Líder ou a um Personagem Chapéu de Palha. Só funciona com 5 DON!! ativos ou menos. DON!! que sobra no seu turno vira defesa.',
    plan: [
      'As Namis de custo 1 e o Thousand Sunny procuram peças. Já nos primeiros turnos, deixe 1 DON!! no Líder e 1 ou 2 ativos.',
      'Sanji de custo 5 ativa 2 DON!! ao entrar e mais 1 no fim do turno. Franky de custo 6 põe outro Personagem em campo junto.',
      'Nami de custo 4 ativa até 5 DON!! no fim do turno, e Luffy de custo 9 ativa 3 na hora: você joga cartas caras e ainda defende com tudo.',
    ],
    keys: [
      ['OP13-027', '7000 de poder que na prática custa 2 e deixa defesa pronta.'],
      ['OP14-031', 'Descansa dois Personagens do oponente e devolve até 5 DON!! para a defesa.'],
      ['OP18-118', 'O fim de jogo: 10000 de poder, com 3 DON!! ativos de volta.'],
      ['OP05-038', '+4000 e, descartando 1, ativa até 3 DON!!, que viram mais defesa no mesmo turno.'],
    ],
    care: ['Sem DON!! dado ao Líder não há defesa: é o primeiro a separar no turno.', 'Com 6 DON!! ativos ou mais o efeito não liga. No fim da partida, gaste até sobrarem 5.'],
    why: {
      hand: 'Fique. Thousand Sunny procura uma peça no primeiro turno, Nico Robin entra com 4 DON!! e os dois Sanjis de custo 5 devolvem DON!! para a defesa do Líder. Um Luffy de custo 9 é o fim de partida que basta.',
      turn: 'O Franky joga da mão, de graça, o Sanji de custo 5. O Sanji ativa 2 DON!! ao entrar e mais 1 no fim do turno: são dois corpos de 7000 e DON!! ativos para o efeito do Líder. Dê 1 deles ao Líder, senão a defesa não liga. Jogar o Sanji ou o Brook direto dá só metade disso.',
      win: [
        'São precisos dois acertos em três ataques, contra um bloqueador. Nami com 3 DON!! chega a 5000, e Sanji já tem 7000. O Líder com 1 DON!! fica por último com 6000, porque a carta da vida é um counter de 1000.',
        'São precisos três acertos, e ele não tem counter na mão: só as cartas que pegar da vida. Ataque do menor para o maior: Sanji 5000, Líder 6000 (vence 1000) e Franky 8000 (vence 1000 + 2000).',
      ],
    },
  },
  'OP18-041': {
    style: 'Troca que favorece você', hard: 1,
    idea: 'Quando um Baroque Works seu de 3000 de poder base ou mais é nocauteado, você compra 1 carta e o oponente descarta 1. Trocar Personagem por Personagem sempre deixa você na frente, então ataque sem medo.',
    plan: [
      'Desça corpos baratos de 3000 e ataque. Eles não têm [Blocker]: servem para pressionar e render cartas quando caem.',
      'Os Personagens de custo 5 e 6 trazem outro da mão: Mr.5 joga um de custo até 3, Mr.1 & Miss Doublefinger joga um de custo até 5 e tem [Rush].',
      'Mr.0 & Ms. All Sunday compra 2 e dá até 2 DON!! descansados para o Líder e para cada Personagem: o campo todo bate mais forte no mesmo turno.',
    ],
    keys: [
      ['OP18-048', '[Rush] e mais um corpo de até custo 5.'],
      ['OP18-050', 'Bloqueador de 6000 que impede um Personagem de custo até 7 de atacar.'],
      ['OP18-046', 'Compra 2 e fortalece o campo inteiro. Na defesa, deixa o Líder com 7000.'],
      ['OP18-054', 'Protege seus Baroque Works de efeitos descartando 1. Na mão, é counter de 2000.'],
    ],
    care: ['O efeito vale para nocaute. Voltar para a mão, ir para o fundo do deck ou para o lixo por efeito não conta.', 'Quem tem menos de 3000 de poder base, como Mr.3 de custo 1, não liga o Líder.'],
    why: {
      hand: 'Fique. Há jogada para quase todo turno: Mr.4 no de 2, Mr.3 no de 4, Goldenweek ou Mr.2 no de 5 e Mr.0 & Ms. All Sunday no de 9. Quatro das cinco cartas ainda servem de counter.',
      turn: 'O Mr.2 usa os 5 DON!! do turno, deixa um corpo de 6000 e olha 5 cartas para pegar mais um Baroque Works. O DON!! descansado que ele dá ainda aumenta o ataque do Líder. As outras opções deixam em campo corpos que caem para qualquer ataque.',
      win: [
        'Basta um acerto em três. Mr.1 com 3 DON!!, Mr.2 e o Líder com 1 atacam todos com 6000. Para parar um ataque de 6000 ele precisa de dois counters de 1000, e tem três: ele defende um, bloqueia outro, e o terceiro entra.',
        'Mr.2 com 1 DON!! ataca com 7000. Se ele bloquear, o Líder com 3 DON!! chega a 8000 e vence os 3000 de counter. Se ele gastar os counters no Mr.2, divida: Mr.3 com 3 DON!! e o Líder atacam com 5000 cada, e o bloqueador só para um.',
      ],
    },
  },
  'OP18-001': {
    style: 'Ataque rápido', hard: 1,
    idea: 'Seus Personagens que são Animal e Alabasta ao mesmo tempo têm [Rush] e +1000 de poder. Cada um que desce já ataca. E, uma vez por turno, quando um Alabasta seu é nocauteado, você compra 1.',
    plan: [
      'Vivi de custo 1 procura peças. No turno de 3 DON!!, Karoo já entra atacando com 5000.',
      'Todo turno, jogue um Animal com [Rush] e ataque o Líder. Vivi de custo 2 dá mais +1000 a todos eles.',
      'Pell e Chaka também têm [Rush] e compram 2 descartando um Personagem pequeno: a mão não acaba e os ataques não param.',
    ],
    keys: [
      ['OP18-004', 'Com 6000 ganha [Banish], com 7000 ganha [Unblockable]. Com Vivi de custo 2 e 1 DON!!, já não dá para bloquear.'],
      ['OP18-011', '+1000 em todos os Animais e, no turno do oponente, bloqueadora de 6000.'],
      ['EB02-001', '8000 com [Rush] por 5 DON!!.'],
      ['OP18-009', 'Com 9 DON!!, vai para o lixo e traz um Karoo da mão: um ataque a mais.'],
    ],
    care: ['Vivi, Igaram, Pell e Chaka não são Animais: não ganham o bônus do Líder.', 'Não segure Personagens para depois: neste deck, um turno sem descer atacante é um turno perdido.'],
    why: {
      hand: 'Troque. As cinco cartas custam 5: você passaria quatro turnos só olhando. O deck é rápido e quer começar com a Vivi de custo 1 ou 2 e o Igaram, para os Super Spot-Billed Duck Troops já atacarem com 6000 ou mais no turno de 4 DON!!.',
      turn: 'A Miss Buckingham Stussy está descansada com 5000, e o Accelegator já ataca com 7000 graças ao Líder. Atacar não custa DON!!: você tira um Personagem do campo e depois ainda joga Chaka ou outro animal, que entram atacando.',
      win: [
        'São dois ataques de 6000 contra um bloqueador e um counter de 1000. O Líder usa 1 DON!!. O Karoo de custo 3 entra com [Rush] e +1000 do seu Líder, e mais 1 DON!! completa os 6000.',
        'São precisos dois acertos em quatro ataques. Cada Estágio na mão do Franky vale 3000 de counter: ele tem um, e a carta da vida é outro. Vivi e Líder com 5000 gastam as defesas, e Karoo e Chopper com 8000 passam mesmo por cima de um Estágio.',
      ],
    },
  },
  'OP17-058': {
    style: 'Controle com DON!!', hard: 2,
    idea: 'Uma vez por turno, no seu ataque ou no do oponente, o Líder devolve 1 DON!! e dá −2000 a um Personagem do oponente. Um atacante de 7000 vira 5000, e um Personagem descansado fica fácil de nocautear. O deck acelera DON!! para pagar isso.',
    plan: [
      'Acelere: Queen de custo 1, Yamato e Basil Hawkins. O objetivo é chegar antes nos Personagens de custo 9 e 10.',
      'King de custo 6 é o motor: 2 DON!! por turno (só um King em campo). Com ele, o efeito do Líder sai de graça.',
      'Desça um grande por turno: Lead Performers dá 1 vida, Queen segura dois atacantes e Kaido bloqueia e recupera DON!!.',
    ],
    keys: [
      ['EB04-031', 'Dá 2 DON!! todo turno e não cai fácil: devolve 1 DON!! no lugar do nocaute.'],
      ['OP17-061', '11000 de poder e 1 vida. Depois pode ir para o lixo e trazer King ou Queen da mão.'],
      ['OP17-062', 'Bloqueador de 12000. No seu turno, o DON!! que você devolve volta ativo, com mais um.'],
      ['OP17-065', '[Banish] com 10000 de poder, e trava dois Personagens de custo até 5.'],
    ],
    care: ['O −2000 na defesa vale mais contra um atacante Personagem. Contra o Líder do oponente ele não faz nada.', 'Os primeiros turnos são lentos: guarde Black Maria e Basil Hawkins como counter se a vida apertar.'],
    why: {
      hand: 'Fique. Yamato bloqueia e adiciona 1 DON!! já no turno de 3, e King adiciona mais 2 no turno de 6. Com esse adiantamento, o Kaido de custo 7 e os Lead Performers entram antes da hora.',
      turn: 'Por 1 DON!!, a Black Maria olha 3 cartas, pega um Animal Kingdom e ainda deixa um corpo em campo. Sobram 3 DON!!, que pagam o Basil Hawkins depois, já sabendo qual carta você pode descartar. O evento olha mais cartas, mas não deixa ninguém em campo.',
      win: [
        'Ele não tem bloqueador nem vida: basta um acerto. Os dois Kobys somam 4000 de counter, então os 4 DON!! vão todos para o Líder: 9000 = 5000 + 4000. Dividir com a Black Maria deixaria os dois ataques fracos.',
        'São precisos dois ataques de 9000, contra um bloqueador e 4000 de counter, e faltaria 1 DON!!. King com 2 DON!! ataca primeiro. Depois o efeito dele adiciona 1 DON!! ativo, e o Líder leva os 4.',
      ],
    },
  },
  'ST30-001': {
    style: 'Ataque com [Rush]', hard: 1,
    idea: 'Seu Líder já ataca com 6000: todo ataque dele pede counter. No turno do oponente, seus Monkey.D.Luffy e Portgas.D.Ace ganham +3000: um Luffy de 6000 defende com 9000 e quase nunca é nocauteado depois de atacar.',
    plan: [
      'Nami, Bonney e Thousand Sunny procuram os Luffys. O Líder ataca desde o primeiro turno permitido.',
      'Com 5 DON!!, o Luffy de custo 4 entra com [Rush] pagando mais 1, ou Sanji compra 1 e põe um Luffy em campo junto.',
      'Ataque com tudo: Luffy de custo 4 descansa um bloqueador ao atacar, e o de custo 5 passa 1 DON!! descansado para outro atacante.',
    ],
    keys: [
      ['ST30-012', '[Rush] por 5 DON!! no total, e tira um bloqueador do caminho.'],
      ['ST21-014', '[Rush] de 6000 que dá 1 DON!! a cada ataque.'],
      ['ST31-001', 'Compra 1 e joga um Chapéu de Palha de custo até 5: dois corpos por 5 DON!!.'],
      ['OP12-037', 'No ataque, descansa dois Personagens. Na defesa, +3000 no Líder.'],
    ],
    care: ['Não ponha no deck Personagens de 7000 de poder base ou mais: com um em campo, o Líder perde 2000.', 'Seus Luffys podem ficar descansados sem medo, mas Sanji e as Namis não: só Luffy e Ace ganham os +3000.'],
    why: {
      hand: 'Troque. Quatro das cinco cartas só servem para apoiar um ataque ou uma defesa, e as duas Bad Manners ainda cobram mais 1 carta cada. O Sanji sozinho, no turno de 5 DON!!, não basta: faltam os Luffys de custo 4.',
      turn: 'O Luffy de 4000 mostra os 2 eventos da mão e joga de graça um Personagem vermelho de até 3000 de poder: o Sanji. O Sanji compra 1 e joga outro Chapéu de Palha de custo até 5, o outro Luffy. Três corpos por 4 DON!!, e sobram 3 DON!!.',
      win: [
        'O Líder ataca com 6000. Ele não tem counter nem vida, então precisa usar o bloqueador. Agora jogue o Luffy de custo 4 e descanse o último DON!! para ele ganhar [Rush]: não há mais quem defenda.',
        'São precisos dois acertos. Demon Aura (1 DON!! e mais 3 descansados) descansa o bloqueador Trafalgar Law. O Luffy ataca com 6000 e, ao atacar, dá 1 DON!! descansado ao Líder: 7000 vence o 1000 da mão e o 1000 da vida.',
      ],
    },
  },
  'OP17-020': {
    style: 'Travar o campo', hard: 2,
    idea: 'Uma vez por turno, descansando 1 DON!! ou descartando 1 carta, o Líder impede um Personagem descansado do oponente de desvirar no próximo turno. Descanse o melhor dele, trave, e ele perde o próximo turno inteiro: não ataca nem bloqueia.',
    plan: [
      'Limejuice e o evento de busca acham as peças. Trave cedo quem atacou você: ele já está descansado.',
      'Yasopp descansa um Personagem de custo até 8 e compra 1; o Líder trava o mesmo alvo. Benn.Beckman descansa dois e ainda ataca Personagens ao entrar.',
      'Shanks de custo 10 ativa 2 DON!!, descansa todos os Personagens do oponente e ataca na hora, sem bloqueador em pé.',
    ],
    keys: [
      ['OP17-031', '6000 de poder, compra 1 e prepara o alvo do Líder.'],
      ['OP17-027', 'Descansa dois e ataca um deles no mesmo turno, com 9000.'],
      ['OP17-022', 'O golpe final do deck.'],
      ['OP17-036', 'Com 7 DON!!, descansa um e nocauteia até dois descansados de custo até 6. Na defesa, +4000 no Líder.'],
    ],
    care: ['O alvo do Líder precisa já estar descansado: primeiro descanse com um Personagem, depois trave.', 'Travar um bloqueador descansado é tão bom quanto travar um atacante.'],
    why: {
      hand: 'Troque. Só o Limejuice entra em campo antes do turno de 9 DON!!. Dois Luffys de custo 9 e um Shanks de custo 10 travam a mão. O deck precisa de Hongo, Lucky.Roux e Yasopp para chegar vivo ao fim.',
      turn: 'O Beckman compra 1, descansa os 2 Personagens do oponente e já ataca um deles no turno em que entra, com 9000 de poder. É só depois disso que o efeito do Líder serve: agora ninguém do outro lado está descansado, e ele não teria alvo.',
      win: [
        'Comece com Hongo a 6000. Se ele bloquear, o Líder com 2 DON!! chega a 7000 e vence os 2000 de counter. Se ele gastar os dois counters, sobram dois ataques de 5000, o Líder e o Limejuice com 3 DON!!, contra um bloqueador.',
        'São precisos dois acertos, e o Líder dele tem 6000. Oden com 2 DON!! chega a 8000 e vence os 2000 de counter da mão. O Líder leva 4 DON!! e chega a 9000, que vence também os 1000 da carta da vida.',
      ],
    },
  },
  'OP09-081': {
    style: 'Negar efeitos', hard: 3,
    idea: 'Seus efeitos [On Play] não funcionam, mas o deck foi feito sem depender deles. Em troca, descartando 1 carta, o Líder desliga os [On Play] do oponente até o fim do próximo turno dele. Use na véspera do turno forte dele.',
    plan: [
      'Laffitte, Fullalead e My Era...Begins!! procuram peças e enchem o lixo.',
      'Catarina Devon de custo 5 escolhe a cada turno: [Double Attack], [Banish] ou [Blocker]. Jesus Burgess cresce com o lixo.',
      'Negue os [On Play] no turno em que o oponente jogaria a carta principal. O Teach de custo 10 fecha: bloqueia e, no turno em que entra, também nega o Líder e um Personagem dele.',
    ],
    keys: [
      ['OP09-093', 'Seu efeito é [Activate: Main], não [On Play]: funciona com este Líder.'],
      ['OP09-084', 'Pressiona ou defende, conforme o turno.'],
      ['OP09-086', '+1000 para cada 4 cartas no lixo, e efeitos não o nocauteiam.'],
      ['ST27-003', 'Bloqueador que, nocauteado, traz outro Blackbeard Pirates do lixo.'],
    ],
    care: ['Antes de pôr uma carta neste deck, veja se o efeito dela é [On Play]: aqui ela entra sem ele.', 'Caribou é o caso bom: o [On Play] dele faria você descartar 2, e aqui não acontece.', 'Não gaste carta negando em turno sem perigo: contra quem não depende de [On Play], ataque.'],
    why: {
      hand: 'Fique. Com este Líder os seus efeitos ao entrar não funcionam, então o Caribou bloqueia sem descartar as 2 cartas. Yamato, Black Hole e Catarina Devon cobrem os turnos de 4 e 5, e o Teach de custo 10 é o final.',
      turn: 'A Catarina Devon tem 6000 de poder e ganha [Double Attack], [Banish] ou [Blocker] até o fim do próximo turno do oponente: ela ataca quando você precisa e defende quando ele vem. O Kuzan é um corpo menor. O efeito do Líder cobra 1 carta e não põe ninguém em campo.',
      win: [
        'O Líder dele tem 6000 e não há bloqueador: são precisos dois acertos. Com 2 DON!! no Kuzan e 3 no seu Líder, os dois atacam com 8000, que vence 6000 + os 2000 de counter da mão. A carta da vida não tem counter.',
        'São precisos dois acertos, e ele tem um counter de 1000. O Stronger não tem poder, então leva 6 DON!! e chega a 6000. O Líder com 1 DON!! também faz 6000. Os dois passam.',
      ],
    },
  },
  'ST38-001': {
    style: 'Nocautear os seus', hard: 2,
    idea: 'O Líder nocauteia um Baroque Works seu de custo base 3 ou mais e compra 1 carta. Os seus Personagens fazem mais quando caem: Mr.2 e Crocodile trazem outro para o campo. Cada nocaute troca um corpo usado por um novo e uma carta.',
    plan: [
      'Miss.Valentine e Disappointed? procuram peças e jogam o resto no lixo, de onde elas voltam.',
      'Ataque com Mr.2 de custo 4, depois nocauteie-o com o Líder: você compra 1 e joga da mão ou do lixo um Baroque Works de custo até 5.',
      'Crocodile de custo 7 traz um corpo do lixo ou nocauteia um de custo até 5, ao entrar e ao cair. O de custo 8 trava um atacante e volta do lixo.',
    ],
    keys: [
      ['OP14-091', 'O alvo preferido do Líder: some, compra 1 e deixa outro no lugar.'],
      ['ST38-008', 'O efeito acontece duas vezes, na entrada e no nocaute.'],
      ['OP14-120', 'Segura um Personagem de custo até 9 e, nocauteado, volta descartando 1.'],
      ['EB01-027', 'Compra 2, descarta 1 e cresce com os eventos no lixo.'],
    ],
    care: ['Ataque primeiro, nocauteie depois: o Personagem descansado já fez o trabalho dele.', 'Zoro de custo 2, Shirahoshi e Miss.Valentine não servem para o Líder nocautear. O Mr.3 de custo 4 serve, e ele mesmo já vira 2 cartas se for para o lixo.'],
    why: {
      hand: 'Fique. Disappointed? procura um Baroque Works no primeiro turno, Zoro entra no segundo e Mr.2, quando é nocauteado, traz outro Personagem. O Crocodile de custo 7 é a peça do fim. É uma mão com jogada em quase todo turno.',
      turn: 'Com 2 vidas, você precisa sobreviver ao próximo turno. A Goldenweek é um bloqueador de 6000 e ainda impede um Personagem de custo 7 ou menos de atacar: escolha o Saint Killingham. Mr.1 compra cartas, mas não para nenhum ataque.',
      win: [
        'São dois ataques contra um bloqueador e um counter de 1000. Zoro com 4 DON!! e o Líder com 1 chegam os dois a 6000: ele para um, e o outro entra.',
        'São precisos dois acertos, e ele não tem counter na mão. Zoro precisa de exatamente 3 DON!! para igualar os 5000 do Líder dele. O último DON!! vai para o seu Líder: 6000 vence o counter de 1000 que ele pega da vida.',
      ],
    },
  },
  'OP14-041': {
    style: 'Personagens da vida', hard: 2,
    idea: 'Quase todo Kuja deste deck tem o [Trigger] "jogue esta carta". No turno do oponente, cada Personagem que você joga compra 1. Com 1 DON!! no Líder, quando um Kuja ou Amazon Lily seu de 5000 de poder base ou mais é nocauteado, o oponente perde 1 vida (uma vez por turno).',
    plan: [
      'Deixe passar os primeiros ataques: a vida vira campo e carta. Charlotte Pudding troca uma carta com [Trigger] por 3.',
      'Ataque com os Kuja de 5000 e deixe 1 DON!! no Líder ao passar o turno: nocauteá-los passa a custar 1 vida ao oponente.',
      'Boa Hancock de custo 9 põe 1 vida para você e tira 1 dele. Perfume Femur impede o bloqueio no ataque final.',
    ],
    keys: [
      ['OP14-112', '10000 de poder e uma diferença de 2 vidas.'],
      ['OP16-113', 'Sai da vida direto para o campo e vira bloqueadora com 2 vidas ou menos.'],
      ['EB04-058', 'Bloqueador de 6000 que devolve 1 vida quando você tem 2 ou menos.'],
      ['OP07-057', '+2000 e o alvo não pode ser bloqueado neste turno.'],
    ],
    care: ['A vida tirada pelo Líder vai para a mão do oponente: ele fica mais perto de perder, mas com mais counter.', 'Não gaste counter para segurar as primeiras vidas: elas são o seu melhor recurso.'],
    why: {
      hand: 'Troque. As duas Gecko Moria custam 8 e ficam paradas na mão até o fim da partida. Sobram a Pudding e a Marigold, pouco para os primeiros turnos. Procure Boa Hancock, Zoro ou Rayleigh.',
      turn: 'A Pudding troca uma carta com [Trigger] por 3 novas e ainda deixa 4 DON!! para jogar o Zoro ou a Hancock depois, já com mais opções. A Hancock agora não faz nada: o efeito dela pede 9 cartas na mão do oponente, e ele tem 7.',
      win: [
        'São três ataques contra um bloqueador, e dois precisam acertar. As duas Gorgon Sisters batem com 5000. A carta da vida é um counter de 2000: guarde 2 DON!! para o Líder atacar por último com 7000.',
        'Basta um acerto, e ele não tem bloqueador. Coloque os 4 DON!! no Zoro: 10000 obriga o oponente a gastar a mão inteira para defender. Aí o Líder ataca com 5000 sem ninguém para parar.',
      ],
    },
  },
} as Record<string, Lesson>
