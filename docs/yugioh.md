# Yu-Gi-Oh! no app

Só com cartas físicas. Segue a base de `docs/JOGOS.md`.

## Fonte das cartas
- Nomes, números, códigos das coleções e textos: [YAML Yugi](https://github.com/DawnbrandBots/yaml-yugi), banco aberto atualizado todo dia. Traz os nomes oficiais em português; os textos não são usados.
- `npx tsx scripts/yugioh-catalog.ts <pasta data/cards> [artes.json]` gera `public/yugioh/cards.json` e `limits.json`. Rode quando sair coleção.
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

**Decisão do Felipe (30/12/2026): sem imagens nem textos oficiais.** O app mostra nome, números e um link para a carta no banco oficial (`officialUrl`). As fotos são baixadas uma única vez, só para calcular o índice da câmera, e não vão para o repositório nem para o site.
