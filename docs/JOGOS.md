# Vários jogos no app

One Piece é o jogo original e continua nos arquivos de sempre. Os outros entram por um **registro**: as telas genéricas (montar deck, coleção, mesa por câmera, marcadores) leem tudo de lá, então jogo novo não mexe em tela.

## O que um jogo novo cria
1. `shared/games.ts`: o id já está em `GAME_IDS`, com o formato do código das cartas (`mtg:`, `ygo:`, `rift:`). O código não pode ter `_` (reservado para arte alternativa).
2. `src/games/<jogo>/index.ts`: um `GameDef` (`src/games/types.ts`), pequeno, que vai no pacote de todo mundo: nome, partes do deck, contadores, marcadores, zonas, fotos.
3. `src/games/<jogo>/data.ts`: um `GameData`, baixado só quando o jogo é escolhido: catálogo, busca, filtros, regras, importar e exportar.
4. Uma linha em `src/games/index.ts` (`GAMES`) **e o id em `REGISTERED`** (`src/games/current.ts`, que não pode importar o registro). Com `off: true`, só abre com `?jogo=<id>` no endereço e não aparece na escolha da tela inicial.
5. Arquivos de dados em `public/<jogo>/` (até 25 MB cada; peça por `assetUrl`). `public/sw.js` guarda no aparelho o que está nessas pastas.
6. Índice de reconhecimento: um script que chama `buildIndex` (`scripts/lib/cardIndex.ts`) e grava `public/<jogo>/index.json` e `index.bin`. Carta com duas faces ou duas artes: repita o id com outra foto. O recog.worker já testa a carta deitada. Jogo em que as cartas dividem a mesma moldura: índice só da ilustração (`artWindow`, veja `docs/yugioh.md`). Carta que não é de 63 × 88 mm: `cardRatio`.
7. `public/_headers`: libera a pasta para o app aberto como arquivo.

Modelo pronto: `src/games/pokemon/`.

## Fotos e textos das cartas: leia as regras da empresa antes
Muitas empresas não deixam usar as artes e os textos. O app funciona sem os dois:
- `images: () => []` (ou a chave do jogo em `OFFICIAL_ART` desligada): a carta é desenhada em texto (nome, números, código e a cor do tipo). A opção de ver as cartas por cima do vídeo some.
- Sem `GameData.text`: nenhuma tela mostra texto de carta.
- `GameData.official`: a janela da carta ganha um link "Ler a carta em …" para o site do dono.
- O índice de reconhecimento é criado uma vez, fora do app: o script baixa as fotos para uma pasta temporária, tira só os números de cada desenho e nada da foto entra no repositório nem no site.
- `GameDef.owner` vai no rodapé ("projeto de fãs…"); quem exige uma frase exata põe em `legal`.

**Pokémon** (lido em 30/12/2026): os termos do pokemon.com (Terms of Use, itens 3 e 5, e Legal Information) recusam uso de marcas e artes, só aceitam uso pessoal em casa e não têm exceção para app de fã. Ficou sem fotos até 31/12/2026, quando o Felipe pediu as imagens em todos os jogos, com a marca SAMPLE. A marca não é uma autorização: a empresa pode pedir para tirar. O texto da carta continua só no site oficial.

**Fotos com SAMPLE** (One Piece, Pokémon e Yu-Gi-Oh!): o app desenha a marca por cima da foto em toda tela (`hasSample`, em `src/shared/officialArt.ts`), e a câmera compara com a foto sem a marca. Para tirar as fotos de um jogo, troque a chave dele em `OFFICIAL_ART` (`shared/games.ts`) por `false`. O One Piece também mostra o texto, por escolha do Felipe, sem autorização da Bandai até agora. O Magic fica sem a marca, com o ok do Felipe: a Scryfall não aceita mudança na foto.

**Magic** (lido em 30/12/2026): a Fan Content Policy da Wizards aceita conteúdo de fã de graça, com a frase dela no rodapé (`legal`), sem logotipo nem símbolo (nem os de mana ou de coleção), sem cobrar nada e sem fazer carta para imprimir. Ela não fala de apps e a Wizards pode pedir para tirar quando quiser; o Felipe soube disso e escolheu publicar assim. As fotos e os textos vêm da Scryfall, que pede: foto da carta inteira, sem cortar, cobrir o nome do artista ou o ©, nem mudar as cores (por isso o CSS com `[data-game='magic']`), nada atrás de pagamento, até 10 pedidos por segundo na API e `User-Agent` próprio.

## Saiu coleção nova de Magic
1. Apague `.cache/magic/*.gz` e rode `npx tsx scripts/magic-cards.ts` (baixa uns 500 MB da Scryfall). Refaz cartas, textos, coleções e o que vale em cada formato, com as proibidas.
2. `npx tsx scripts/magic-index.ts <pasta temporária>`: baixa uma foto por ilustração (51 mil, uns 10 minutos; o que está na pasta é reaproveitado). No container do Claude, com `NODE_USE_ENV_PROXY=1`.
3. `npm test`.

O índice de Magic é diferente dos outros: olha só a ilustração (`win` no json) e fica compacto (`big`, `src/features/camera/bigIndex.ts`), porque a moldura é quase igual em milhares de cartas. Por isso `recog.ts` tem um ajuste fino a mais quando há `win`.

## Saiu coleção nova de Pokémon
1. Baixe de novo `PokemonTCG/pokemon-tcg-data` e `tcgdex/cards-database` e rode `npx tsx scripts/pokemon-cards.ts <pasta 1> <pasta 2>`.
2. `npx tsx scripts/pokemon-index.ts <pasta temporária>` (uns 4 minutos; o que já baixou é reaproveitado).
3. Confira a lista de proibidas (`BANNED`) e a rotação do formato Padrão em pokemon.com. `npm test` compara as proibidas com a lista de 30/12/2026.

## Combinados
- `GAME` e `G` (`src/games`) valem para a página inteira: trocar de jogo recarrega.
- `Card.id` é a impressão; `Card.same` junta as impressões da mesma carta. Limite de cópias e nomes são do `GameData` (`room`, `issues`).
- `Deck.cards` é a parte principal; reserva, deck extra, runas… ficam em `Deck.parts[id]`. `Deck.leader` é a carta que representa o deck (comandante, lenda, Pokémon principal): `lead.inside` diz se ela já está nas 60 cartas.
- `PlayerState.life` é o primeiro contador de `GameDef.counters`; os outros vão em `PlayerState.extra`.
- Contador que vence ao chegar a um valor (prêmios em 0, 8 pontos) leva `win`; sem ele, o mínimo é derrota. `voice` liga os comandos de voz, `act` cria o botão grande.
- Quem marca vitória pelo contador pede a confirmação do oponente (`win` em `GameDialogs`); nenhum contador encerra a partida sozinho fora do One Piece.
- Trocar de jogo é `setGame(id, { sala, torneio, liga }, aviso)`. O link da sala leva `&jogo=`, e quem entra com outro jogo troca sozinho.
- `Card.category` precisa ser um dos valores de `categories`. Arte alternativa: `more.alt`.
- Ranking, meta e anotações usam `Card.same` da carta que representa o deck.
- Marcador `count` com `step` é uma quantidade (dano): soma, junta e some em 0. Linha de marcadores com `more` fica dentro de "Mais marcadores".
- Guia de regras do jogo: `src/games/<jogo>/rules.ts` (`GameRules`), ligado em `GameDef.rules`.
- `Card.name` já vem no idioma do app; `Card.enName` guarda o inglês (importar, exportar, regra).
- Dado antigo ou mensagem sem `game` = One Piece. No servidor, o jogo de uma carta sai do código (`gameOfCard`).
- `without` desliga ranking, meta, histórico por confronto, placar por versão do deck ou preço em um jogo.
