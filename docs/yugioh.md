# Yu-Gi-Oh! no app

Só com cartas físicas. Segue a base de `docs/JOGOS.md`.

## Fonte das cartas
- Nomes, números, códigos das coleções e textos: [YAML Yugi](https://github.com/DawnbrandBots/yaml-yugi), banco aberto atualizado todo dia. Traz os nomes oficiais em português; os textos não são usados.
- `npx tsx scripts/yugioh-catalog.ts <pasta data/cards> [artes.json] [colecoes.json]` gera `public/yugioh/cards.json` e `limits.json`. `artes.json` e `colecoes.json` (dia de cada lançamento) são o `cardinfo.php` e o `cardsets.php` do YGOPRODeck. Rode quando sair coleção.
- Lista de proibidas e pontos do Genesys: o app confere sozinho se saiu uma mais nova ([yaml-yugi-limit-regulation](https://github.com/DawnbrandBots/yaml-yugi-limit-regulation)); sem internet, usa a que veio com ele.

## Regras seguidas
| Regra | Fonte |
|---|---|
| Principal 40 a 60, Adicional até 15, Auxiliar até 15, 3 cópias somando as três partes, 8000 PV, 5 cartas na mão | [livro de regras](https://img.yugioh-card.com/en/downloads/rulebook/SD_RuleBook_EN_10.pdf) |
| Proibidas, limitadas (1) e semilimitadas (2) | [lista do TCG](https://www.yugioh-card.com/en/limited/list_2026-10-19/) |
| Genesys: 100 pontos no deck todo, 3 cópias, sem Link e Pêndulo, sem lista de proibidas | [Genesys](https://www.yugioh-card.com/eu/event/yu-gi-oh-genesys/) |
| 13 cartas proibidas só no duelo por câmera: aparecem como aviso nos números do deck, não bloqueiam | [Remote Duel](https://img.yugioh-card.com/en/downloads/penalty_guide/Remote_Duel_Addendum_KDE-US_V-1.pdf) |

Os termos em português (PV, Fase de Apoio, Deck Adicional, Marcador de Magia, Ficha, TREVAS) são os impressos nas cartas brasileiras.

## Konami: imagens, textos e marca
Conferido em 30/12/2026. Não achamos uma regra da Konami para apps de fãs. Os termos dos sites dela dizem que ilustrações, textos e marcas só podem ser usados com autorização por escrito ([EUA](https://legal.konami.com/kdeus/yugioh/terms/tou/en/), [Europa](https://www.yugioh-card.com/eu/website-terms/)). Em 2016, a empresa que licencia o anime mandou o Dueling Network [tirar todas as imagens](https://ygorganization.com/cd-order-filed-against-dueling-network). Jogar por câmera é aceito: a própria Konami faz isso no Remote Duel.

**Decisão do Felipe (31/12/2026): com imagens, com a marca SAMPLE por cima, em todos os jogos.** Troca a de 30/12, que era sem imagens. Ele soube que a Konami não autoriza e que a marca não muda isso. Os textos continuam fora: o app mostra nome, números e um link para o banco oficial (`officialUrl`). Para tirar as fotos: `OFFICIAL_ART.yugioh = false` em `shared/games.ts` (o servidor também para de entregar).

### De onde vêm as fotos
- Do [YGOPRODeck](https://ygoprodeck.com/api-guide/), que proíbe usar o link dele no site e pede para baixar cada foto uma vez só e guardar. Quem passa disso é bloqueado.
- Por isso o site pede `/api/yugioh/img/<código>`, e o servidor guarda a cópia num Durable Object (`worker/durable/cardPhotos.ts`): baixa na primeira vez que alguém vê a carta, umas 8 por segundo (`PACE`), porque a fonte bloqueia quem pede rápido demais. Quem baixa é o Worker (`routes/yugioh.ts`), não o objeto: o plano gratuito só deixa 50 pedidos para fora por execução, e no objeto uma tela cheia de cartas passava disso. Se a fonte falhar, o servidor espera alguns segundos e tenta de novo; se continuar, a carta aparece desenhada em texto.
- Tamanho: umas 150 KB por foto; todas juntas, uns 2,2 GB (o plano gratuito tem 5 GB). Cada foto que o navegador ainda não guardou gasta 1 pedido do Worker e 1 do Durable Object, dos 100 mil por dia de cada. O navegador guarda por 30 dias.
- Carta sem foto na fonte (ela manda o verso, sempre com 328.690 bytes) aparece desenhada em texto, e o servidor pergunta de novo no dia seguinte.

## Reconhecimento pela câmera
- `scripts/yugioh-index.ts` calcula o índice só com a janela da ilustração (`art.ts`, `artFeature` em `vision.ts`), porque as cartas dividem quase a mesma moldura.
- Medido em 30/12/2026 com 14.936 fotos no índice e 900 consultas simuladas (luz, reflexo, desfoque, cantos tortos; carta com 100, 140 e 190 px). Certas com nota 0,8 e folga 0,1: 93% a 95% só com a arte, contra 64% a 68% com a carta inteira. Nenhuma errada nesse critério. Ainda falta testar com câmera e cartas de verdade.
- A carta é mais estreita que as dos outros jogos (59 × 86 mm): `cardRatio` do jogo ajusta a busca no playmat desenhado.
- O verso entra no índice como "não é carta" (`-`): monstro baixado e armadilha virada não viram outra carta. Cinco cartas novas ainda não têm foto no banco (vem o verso no lugar) e ficam fora até o índice ser refeito.
- Mesas montadas com fotos de cartas (em pé, deitadas, de cabeça para baixo e viradas) sobre as duas fotos dos playmats desenhados do Felipe: 156 de 156 certas e nada lido onde não havia carta. No liso, 78 de 78.
- `tests/unit/yugiohVision.test.ts` usa desenhos feitos na hora, porque foto de carta não entra no repositório.
- Fotos para o índice: YGOPRODeck, baixadas uma vez, fora do repositório.
