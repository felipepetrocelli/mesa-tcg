# Riftbound

Pronto no código e **desligado no site** (`off: true`) até a Riot aprovar o app. Decisão do Felipe em 30/12/2026.

## O que a Riot exige
Fontes: [regra para apps de Riftbound](https://developer.riotgames.com/policies/riftbound) e [Legal Jibber Jabber](https://www.riotgames.com/en/legal), lidas em 30/12/2026.

| Regra | Como o app cumpre |
|---|---|
| App usado por jogadores precisa ser registrado | pedido de registro do Felipe; até lá, `off` |
| Cartas e fotos só da API da Riot | `worker/routes/riftbound.ts`; sem `RIOT_API_KEY` não sai nenhuma carta. Nada de cartas ou fotos no repositório |
| Sem ranking, escada ou pareamento por habilidade | `without: ['ranking']` no site e `NO_RANKING` no servidor (partida rápida, ligas e ranking dos grupos) |
| Não publicar nem guardar taxa de uso ou de vitória | `without: ['meta', 'matchups', 'deckScore']` |
| Não automatizar as regras da partida | mesa por câmera: contadores e marcadores são manuais |
| Texto oficial em inglês | `effect` sai como veio, sem tradução nossa |
| Aviso obrigatório | `legal`, palavra por palavra |
| Sem logotipos da Riot | só o nome do jogo, em texto |

A regra não fala de partida por câmera. O pedido precisa perguntar isso.

## Regras do jogo
Do [Rules Hub](https://playriftbound.com/en-us/rules-hub/): Core Rules e Tournament Rules de 09/10/2026, banidas de 23/11/2026. Saiu lista nova ⇒ `BANNED` em `src/games/riftbound/data.ts`.
O campeão escolhido não tem parte própria: ele conta nas 40 cartas, e `issues` confere se há um que sirva para a lenda.

## Para ligar, depois da aprovação
1. `RIOT_API_KEY` como segredo do Worker (painel da Cloudflare).
2. Abrir `/api/riftbound/cards` e conferir com `readRiot` (`shared/riftbound.ts`): o formato foi escrito pela documentação, sem a chave. Olhar `type`, `faction` e o endereço das fotos.
3. `npx tsx scripts/riftbound-index.ts`, `index: '/riftbound/index'` em `src/games/riftbound/index.ts` e `/riftbound/*` em `public/_headers`.
4. Conferir o texto e as fotos numa partida com `?jogo=riftbound` no endereço.
5. Tirar `off: true` e pôr a entrada em `src/app/news.ts`.
