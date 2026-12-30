# Mesa TCG

Mesa online para jogar TCG com **cartas físicas** pela câmera. Cada jogador aponta a câmera para o próprio playmat e vê a mesa do oponente em tela grande. Começando por One Piece Card Game.

Plano completo: veja o doc "Plano: mesa de TCG por câmera (One Piece)" no projeto.

## O que a Fase 1 faz

- Criar sala e mandar o link (ou o código de 6 letras) para o oponente
- Vídeo e áudio direto entre os dois jogadores (WebRTC peer-to-peer, via PeerJS)
- Vídeo do oponente com zoom (1x a 3x, clique para aproximar num ponto) e botão para girar 180°
- Vida, DON!! e DON!! ativos sincronizados
- Moeda para decidir quem começa, controle de turno e chat com log da partida
- Trocar de câmera e mutar o microfone sem cair da sala

## O que a Fase 2 faz

- Clicar numa carta no vídeo do oponente abre um recorte ampliado e uma busca
- Busca por nome ou código (ex.: `Chopper`, `OP01-016`, `op1 16`), com artes alternativas
- A carta oficial aparece ao lado do vídeo, com custo, poder, counter e texto
- O oponente vê no log qual carta foi identificada
- Dados das cartas: [punk-records](https://github.com/buhbbl/punk-records) (gerado do site oficial pelo vegapull)

## O que a Fase 3 faz (reconhecimento automático)

- A cada ~1 segundo, o app procura cartas no vídeo do oponente e reconhece cada uma (em pé, descansada ou de cabeça para baixo)
- As cartas reconhecidas ganham um contorno; passar o mouse mostra a carta oficial, clicar fixa ao lado
- Contorno tracejado = reconhecimento "provável"; o botão "Não é essa carta?" abre a busca manual
- Tudo roda no navegador de quem assiste, num Web Worker, sem servidor
- Índice de reconhecimento: `scripts/build-index.ts` gera `src/data/` a partir das imagens do espelho [OharaTCG](https://github.com/CharmCompanion/OharaTCG) (cobre ~94% das cartas; faltam OP18, EB05, ST37 e ST38)
- `scripts/test-recog.ts` testa detecção e reconhecimento numa foto da mesa

## Jogo digital (desligado)

O site é só para cartas físicas. Jogar com deck virtual, contra o robô, os treinos, as aulas, os desafios, o modo selado e as partidas em destaque saíram em 30/12/2026, por causa dos direitos autorais. O código continua aqui, desligado por `DIGITAL_ON` (`src/shared/digital.ts`), e só os testes ligam. Os dados já guardados dos jogadores não foram apagados. Detalhes em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Jogar sem instalar nada

Rode `npm run build:arquivo` (ou peça o arquivo pronto) e use `dist-arquivo/index.html`: é um único arquivo que abre com dois cliques no Chrome ou no Edge. Os dois jogadores precisam do arquivo. Um cria a sala e manda o **código** de 6 letras; o outro digita o código e entra.

## Rodar no seu computador (para desenvolver)

Precisa do [Node.js](https://nodejs.org) 20 ou mais novo.

```bash
npm install
npm run dev
```

Abra o endereço que aparecer (normalmente http://localhost:5173). Para testar sozinho, abra em duas janelas: crie a sala numa e cole o link na outra.

## Jogar com outra pessoa

O navegador só libera a câmera em **HTTPS** (ou em localhost). Para jogar com um amigo em outra casa, publique a pasta `dist` num hospedeiro estático com HTTPS:

```bash
npm run build   # gera a pasta dist/
```

Opções gratuitas: Cloudflare Pages, Netlify ou Vercel (arraste a pasta `dist` ou conecte o repositório).

No Cloudflare Pages conectado ao GitHub: build command `npm run build`, output directory `dist`.

## Servidor de salas

Por padrão o app usa o servidor público gratuito do PeerJS só para apresentar os dois jogadores; o vídeo não passa por ele. Para usar um servidor próprio, crie um `.env`:

```
VITE_PEER_HOST=seu-servidor.exemplo.com
VITE_PEER_PORT=443
VITE_PEER_PATH=/
VITE_PEER_SECURE=true
```

Algumas redes (empresas, alguns 4G) bloqueiam conexão direta. Nesses casos vai ser preciso um servidor TURN, previsto para uma próxima fase.

## Próximas fases

4. Tabuleiro virtual sincronizado com as cartas reconhecidas
5. Índice próprio de imagens (cobrir OP18, EB05 e novas coleções)
6. Outros TCGs
