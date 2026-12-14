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

3. Tabuleiro virtual sincronizado
4. Reconhecimento automático da carta no clique
5. Reconhecimento contínuo
6. Outros TCGs
