# Arquitetura do Playmat Live

## Visão geral

```
Navegador (React + Vite)                       Cloudflare
┌───────────────────────────────┐   /api/*   ┌──────────────────────────────┐
│ src/features    telas+lógica  │──────────▶│ worker/  API (Worker)         │
│ src/shared      peças comuns  │            │   routes/   rotas por assunto │
│   jogo: tabuleiro, histórico  │            │   services/ push, OAuth, deck │
│   câmera: vision, recog.worker│            │   db/       acesso a dados ───┼──▶ Supabase + KV
│   rede: room (PeerJS/WebRTC)  │◀─────────▶│   durable/  fila, torneio,    │──▶ Durable Objects
└───────────────────────────────┘  P2P vídeo └──────────────────────────────┘
        ▲ e dados entre jogadores               dist/ servido como estático
```

- O app é só para **cartas físicas** pela câmera. O jogo com cartas digitais está desligado (seção abaixo).
- Partida entre dois jogadores: vídeo, áudio e jogadas vão **direto** entre os navegadores (WebRTC via PeerJS). O servidor não vê a partida.
- Vídeo lento (`features/online/videoHealth.ts`): cada jogador mede a cada 2 s o vídeo que manda. Internet ou aparelho sem folga ⇒ a resolução desce um degrau (1080p, 720p, 540p) e sobe de novo quando melhora. O motivo (`net`, `pc`, `cam`) vai para o oponente na mensagem `video`, e os dois veem o aviso (`VideoNotice.tsx`).
- Servidor (Worker): contas, decks na nuvem, amigos, convites, avisos push, ranking, torneios, fila da partida rápida, feedback, replays e estatísticas.

## Vários jogos
One Piece, Pokémon e Magic hoje. O jogador escolhe no topo da tela inicial (`src/app/GamePick.tsx`) e a página inteira passa a valer para ele. Como incluir um jogo, os combinados e as regras de uso de fotos e textos de cada empresa: `docs/JOGOS.md`. Decks, coleção e anotações ficam juntos na conta e são separados pelo código da carta (`shared/games.ts`); ranking, meta, ligas, torneios, fila e salas levam `game` (sem ele = One Piece). Migração: `20261230210000_jogos.sql`.

## Jogo digital (desligado)
- **Motivo**: pedido do Felipe em 30/12/2026, por causa dos direitos autorais. Função nova não pode ser de jogar com carta digital.
- **Chave**: `DIGITAL_ON` (`src/shared/digital.ts`). Escreva `DIGITAL_ON && …` direto no lugar, para o código desligado ficar fora do que é publicado. No servidor, sem a variável `DIGITAL` igual a `'1'`, fila, salas abertas, convites e agenda recusam partida com deck virtual (`modeProblem`, em `worker/core/validate.ts`); não a configure em produção.
- **Esconde**: deck virtual, robô, Prática solo, partida guiada, treino de confronto, desafio do dia, desafios entre amigos, aulas por líder, modo selado, robôs em torneio e partidas em destaque. As seções dessas funções, abaixo, levam "(desligado)".
- **Continua**: o tabuleiro montado com as cartas físicas reconhecidas, o histórico, os replays pessoais antigos e a mão inicial do montador.
- **Dados**: nada foi apagado, nem no Supabase, nem no KV, nem no navegador. Os prazos são os da política de privacidade (`public/privacidade.html`), e apagar a conta continua limpando tudo. Vencidos de `highlights` e `challenges` saem na limpeza diária (`daily_cleanup`). As rotas dessas funções (`DIGITAL_API`, em `worker/index.ts`) respondem 410.
- **Testes**: `npm run build:e2e` já liga com `VITE_DIGITAL=1`; os testes da API usam `DIGITAL: '1'` no ambiente falso. `npm run build` e `npm run build:arquivo` saem desligados.

## Imagens e textos oficiais das cartas de One Piece (ligados)
- **Histórico**: o Felipe tirou em 30/12/2026, porque a Bandai não deixa reproduzir sem autorização, e pediu de volta no mesmo dia. O pedido de autorização está com a Bandai: se ela negar, desligue.
- **Chave**: `OFFICIAL_ART.onepiece` (`shared/games.ts`; Pokémon e Yu-Gi-Oh! têm as suas, `docs/JOGOS.md`). Com `false`, `CardImg` desenha a carta (nome, código, números) e a janela da carta traz um link para o site oficial e a explicação das palavras-chave, que é texto nosso. Confira também as Novidades, os termos e a página de privacidade.
- **Marca SAMPLE**: as fotos de One Piece, Pokémon e Yu-Gi-Oh! aparecem com ela por cima (`hasSample`, `src/assets/look/sample.svg`): em `CardImg`, por cima do vídeo e na imagem dos stories. O reconhecimento usa a foto sem a marca.
- Tela nova que mostra carta usa `CardImg`; nunca ponha a imagem ou o texto oficial direto.
- O verso padrão, a carta de DON!! e a imagem do link compartilhado são desenhos nossos e não dependem da chave.

## Servidor (`worker/`)

| Pasta | O que tem | Regra |
|---|---|---|
| `index.ts` | junta as rotas e exporta os Durable Objects | sem regra de negócio |
| `core/` | `env.ts` bindings, `http.ts` respostas, `router.ts`, `validate.ts`, `crypto.ts` | genérico, sem assunto do jogo |
| `routes/` | `auth`, `oauth`, `profile`, `goals` (conquistas e missões), `daily` (desafio do dia e ranking), `challenges` (desafios entre amigos), `training` (treino de confronto), `lessons` (progresso das aulas), `friends`, `leagues`, `meetups` (agenda), `groups` (grupos e lojas), `highlights` (partidas em destaque), `decks`, `collection`, `feedback`, `content` (replay, reconhecimento, importar deck), `play` (fila, torneio, estatísticas), `safety` (denunciar, bloquear e suspender), `looks` (visual, foto e aprovação), `push` | cada arquivo exporta `publicRoutes` e/ou `authRoutes` |
| `../shared/` | `goals.ts`: conquistas e missões semanais (listas e contas), usado pelo site e pelo servidor; `league.ts`: pontos e classificação da liga; `group.ts`: funções, permissões e ranking dos grupos; `series.ts`: placar da melhor de 3 | sem tela e sem banco; ids de missão e conquista ficam salvos, não mudam. `meta.ts`: contas do meta do app. `matchups.ts`: contas do histórico contra cada Líder. `challenge.ts`: formato e limites da mesa de um desafio entre amigos. `daily.ts` e `training.ts`: número do desafio e formatos do desafio e do treino na conta. `lessons.ts`: situações das aulas. `highlights.ts`: ordem das partidas em destaque. `reports.ts`: motivos de denúncia, formato do bloqueio e da suspensão |
| `db/` | `sql.ts` (Supabase), `open.ts` (qual banco vale), `migrate.ts` (cópia do KV), `keys.ts` (todas as chaves do KV), `store.ts` (JSON, limite por hora), `users`, `profiles`, `decks`, `collection`, `social`, `versus` (placar entre amigos), `leagues` e `groups` (ligas e grupos; só Supabase), `meetups` (agenda; só Supabase), `highlights` (destaques; só Supabase, replay no KV), `blocks` (bloqueados), `suspensions` (suspensos; só Supabase), `daily`, `training`, `lessons` e `challenges` (só Supabase), `goals`, `learned` (correções do reconhecimento), `feedback`, `errors` (erros automáticos; só Supabase) | rotas não montam chave na mão |
| `durable/` | `Matchmaker` (com `openRooms`: salas abertas), `Ranked`, `Tournament`, `Stats`, `CardPhotos` (cópia das fotos de Yu-Gi-Oh!, `docs/yugioh.md`) | classe nova ⇒ nova `migration` no `wrangler.jsonc` |
| `services/` | `push.ts` (Web Push VAPID), `reminders.ts` (lembretes da agenda), `playerPage.ts` (perfil público e prévia do link), `deckImport.ts` + `deckText.ts`, `oauth.ts` (Google) | integrações externas |
| `test/` | `fakes.ts` (KV e DO em memória), `supabase.ts` (Postgres em memória com as migrações) + testes | rodam com `npm run test:worker` |

Fluxo de um pedido: `index.ts` → rota pública que bate? responde : confere a sessão (`Authorization: Bearer`) → rota com login → senão 404.

### Dados
- **Supabase (Postgres)**: contas, perfis, partidas, ranking, decks, amigos, feedback, conquistas e missões, coleção, placar entre amigos, ligas, desafio do dia, desafios entre amigos, treinos, progresso das aulas, correções do reconhecimento. Tabelas e funções em `supabase/migrations/`; guia em `docs/supabase.md`.
- **KV**: o que é temporário ou arquivo (sessões, limites por hora, login em andamento, avisos, replays) e o backup diário do Supabase (14 dias, `services/backup.ts`).
- **Durable Objects**: o que é disputado ao vivo (fila, partidas rápidas esperando os dois resultados, torneio, quem está online, contadores).
- O navegador nunca fala com o Supabase: só o Worker, com a chave secreta.

### Denunciar e bloquear
- Quem é o oponente: na partida rápida, a fila (`Matchmaker`) guarda por 1 dia quem jogou com quem, e o app prova que estava lá com o número secreto dele (`qid`). Em sala por código, vale a conta que o app do outro informou, e a denúncia aparece como "não confirmada".
- Bloqueio por conta e, vindo da partida rápida, também por navegador (resumo do `mesa.cid`), para valer com quem joga sem conta. Lista em `blocks` (Supabase) ou, sem conta, em `mesa.blocks` no navegador.
- O app manda para a fila quem ela deve evitar (`avoid`); a fila confere os dois lados. Bloquear também desfaz a amizade, que é o que libera convite e envio de deck.
- Denúncia é uma mensagem do tipo `denuncia` na caixa "Bugs e sugestões" do admin.
- Suspender (`suspensions`, só Supabase; `POST/GET/DELETE /api/admin/suspensions`): o admin escolhe o prazo e o motivo, que a pessoa lê na tela inicial. Vale para a conta e para os navegadores dela: o da denúncia confirmada e os que ela usar para tentar a partida rápida suspensa.
- Suspenso não entra na fila nem abre ou entra em Salas abertas (o `Matchmaker` confere na entrada e a cada minuto) nem usa as rotas com `notSuspended` (amizade, convite, enviar deck, criar, entrar ou convidar para liga, criar, mandar ou resolver desafio entre amigos, foto de perfil nova, indicar partida para os destaques, criar ou entrar em grupo e mandar recado nele). **Rota nova que alcança outros jogadores ⇒ use `notSuspended`.** Login, decks e apagar a conta continuam. Sala por código não passa pelo servidor, então não dá para barrar.

### Aviso automático de erro
- `CrashGuard` (em volta do app) troca a tela em branco por um "O app travou" com botão de recarregar; `errorReport.ts` manda o erro das telas, dos cliques e dos workers para `POST /api/errors`. Não manda conta, nome nem sala.
- `shared/errors.ts` decide o que é o mesmo defeito (mensagem sem números + arquivo) e o que não é defeito do app (internet, permissão da câmera, extensão do navegador, arquivo de versão antiga). Cada navegador avisa o mesmo erro uma vez por dia.
- Fica em `app_errors` (só Supabase), um item por defeito, com o total de avisos, junto das mensagens em "Bugs e sugestões → Recebidas". "Resolvido" volta a abrir sozinho se o erro acontecer numa versão compilada depois disso. Some após 90 dias sem repetir.
- Achar a linha do código: `node scripts/error-where.mjs <versão> < detalhes.txt`.
- Tela nova em `App.tsx` ⇒ acrescente o nome dela em `setErrorScreen`.

### Teste com duas contas
- `e2e/magic.mjs` (`node e2e/run.mjs magic`): Magic no site como é publicado. Janelas no PC e no celular, deck de Commander importado e partida entre duas contas com vida em 40 e marcadores.
- `e2e/jogos.mjs` (`node e2e/run.mjs jogos`): Pokémon no site como é publicado. Janelas no PC e no celular sem palavra de outro jogo, fotos de carta só com a marca SAMPLE, deck importado, convite que troca o jogo sozinho e partida até o fim com a confirmação do oponente.
- `e2e/accounts.mjs`: ana e beto criam a conta, viram amigos, entram em duas ligas e num grupo e jogam 7 partidas: partida rápida até o último golpe, revanche, partida em que a internet de quem perdeu cai, melhor de 3 e partida da agenda. No fim, ranking, ligas, grupo e placar entre amigos são conferidos nas telas dos dois.
- Usa o servidor de verdade (`worker/`) com Postgres em memória e PeerJS local; não toca nos dados dos jogadores. Roda em todo PR e em todo push no `main` (`testes.yml`). A Cloudflare publica o `main` sem esperar por ele: **só junte o PR com "Testes" verde**.
- Os passos dependem um do outro: o primeiro que falha para o teste e salva fotos das duas telas. Função nova que muda resultado ou placar ⇒ um passo aqui.
- A mesma dupla com o mesmo perdedor em menos de 30 s conta como partida repetida no servidor; por isso o teste envelhece as partidas já gravadas (`settled`).

### Publicação do site
- A Cloudflare publica cada push no `main`, uma compilação por vez: `npm run build` (com os testes) e depois o envio. Com vários pushes seguidos ela pode pular os do meio e publicar só o último.
- `.github/workflows/publicacao.yml` roda `scripts/watch-deploy.mjs` a cada push no `main`: espera o commit aparecer em `/version.json`. Se a Cloudflare der erro ou passar de 40 minutos, o app avisa os admins no aparelho (`POST /api/deploy/alert`) e a execução fica vermelha, o que faz o GitHub mandar e-mail.
- As prévias dos PRs estão desligadas na Cloudflare desde 23/12/2026 (Settings → Builds → Previews Base). Cada uma criava um espaço por Durable Object (4), e o plano gratuito permite 100 na conta: elas esgotaram o limite, falhavam e ocupavam a fila do site. Se religar, apague cada prévia quando o PR fechar (`npx wrangler preview delete --name <branch>`).
- Um push novo cancela a espera do anterior: só importa se a versão mais nova entrou.
- O Worker confere a assinatura do GitHub (`services/github.ts`), sem segredo guardado. Mudou o nome do repositório ⇒ mude `REPO` lá.

### Salas abertas
- Sala por código continua privada. O dono escolhe mostrar a sala na lista (botão "Abrir a minha" ou a caixa na tela de espera), e ela só fica lá enquanto ele espera. Não vale ranking, porque os dois escolhem com quem jogar.
- `durable/openRooms.ts` guarda a lista em memória, dentro do `Matchmaker`: `POST /api/rooms` publica e renova (a cada 20 s; some após 75 s sem renovar), `DELETE` tira, `/list` mostra, `/join` reserva por 30 s e só então entrega o código da sala.
- O bloqueio é conferido na lista e na entrada, para os dois lados. Quem é barrado recebe a mesma resposta de sala que já fechou. O encontro fica guardado como na partida rápida, então denúncia e bloqueio saem confirmados.
- No site: `features/online/openRooms.ts` (rede) e `OpenRooms.tsx` (lista na tela inicial).

### Celular como câmera
- **Desligado no site** (30/12/2026, pedido do Felipe, por causa do custo). O código continua aqui e nos testes do navegador, que ligam com `VITE_PHONE_CAM=1` (`PHONE_CAM_ON`, em `phoneCam.ts`).
- Motivo: com o celular dele no Wi-Fi, a ligação direta não abriu (pelos dados móveis, sim), e os servidores de reserva que vêm com o PeerJS (`*.turn.peerjs.com`) não respondem. Para voltar, falta um servidor TURN em `peerOptions()` (Cloudflare Realtime TURN: 1.000 GB grátis e depois US$ 0,05 por GB, chave só no Worker) ou aceitar que não funciona em toda rede.
- Para ligar: `PHONE_CAM_ON = true`, a entrada em `news.ts` e a frase "Sem webcam? Use o celular como câmera." em `media.ts`, com o inglês.
- Para jogar no PC e filmar a mesa com o celular: `usePhoneCam` (no `App`) mostra o QR code (`PhoneCam.tsx`), o celular abre `/?camera=<código>` e o `main.tsx` mostra só a `PhoneCamView`, sem o resto do app. O vídeo vai direto do celular para o PC (`phoneCam.ts`, WebRTC via PeerJS) e o PC manda para o oponente.
- No PC a imagem vira a câmera escolhida (`cameraId` = `PHONE_CAM`), com o microfone do PC (`withVideo`): prévia, leitura das cartas e sala usam o mesmo `local` da webcam. O celular nunca abre o microfone.
- O código tem 16 letras, porque quem o tem consegue mandar imagem para o PC. É um só por aba (`sessionStorage`): fechar a janela do QR code ou recarregar o PC não cancela a espera, e escolher outra câmera encerra a ligação sem trocar o código. Dois celulares com o mesmo código: vale o último.
- O giro (`turned`) é feito no celular, num canvas, e só quando pedido; sem giro vai a imagem original.

### Transmissão
- Tela limpa para gravar ou transmitir (`features/live/`): `LiveDialog` (botão "Transmitir" da mesa e da tela de assistir) monta o link, `options.ts` guarda as escolhas nele e `LiveView` mostra a partida. O link abre direto pelo `main.tsx`, sem o `App`: não pede câmera nem abre janelas, porque roda no navegador do OBS.
- É uma espectadora da sala (`useWatch`, o mesmo da `SpectatorView`), marcada como `live`. O anfitrião conta para o convidado (mensagem `live`), e os dois veem "Ao vivo". Só mostra o que já é público: nunca mãos, chat ou código. O código sai da barra de endereço ao abrir.
- O palco tem sempre 1920 × 1080 e é ampliado ou reduzido por `transform`: em `live.css` as medidas são em px do palco, e as regras com `!important` desfazem as da mesa para tela estreita. Mudou o CSS do tapete, confira a transmissão.
- "Deixar assistir" desligado também derruba quem já estava assistindo.

### Ranking confiável
A partida em si o servidor não vê (vai direto entre os navegadores), então o resultado vem dos jogadores:
- A fila (`/api/queue`) confere a sessão. Juntou duas contas diferentes ⇒ abre a partida em `durable/ranked.ts`. Sem isso, nenhum pedido a `/api/result` dá pontos.
- `POST /api/result` manda o código da sala. Os dois resultados batem ⇒ +3 e −1. Quem perdeu admite sozinho ⇒ vale também, em 15 s (ninguém ganha nada mentindo que perdeu).
- Só quem venceu mandou (o outro fechou a página) ⇒ quem perdeu vê a pergunta na tela inicial (`PendingResults`) por 7 dias. Respondeu que não perdeu, ou não respondeu ⇒ não vale ponto; a partida entra só no histórico de quem mandou.
- Uma partida por encontro na fila: revanche não vale ranking.
- `onLoss` (`routes/profile.ts`) é o ponto único de "fulano admitiu que perdeu para sicrano" (placar entre amigos, ligas e meta do app).
- Limite conhecido: duas contas combinadas (ou da mesma pessoa) ainda conseguem trocar vitórias.

### Login
- Usuário e senha: PBKDF2 (100 mil rodadas), sessão de 60 dias no KV, trava após 10 erros.
- Senha esquecida (sem e-mail, porque a conta não guarda nenhum): cadastro devolve um código de recuperação (só o hash fica salvo); `POST /api/reset` troca a senha com ele, derruba as sessões antigas (`since:<conta>`) e devolve um código novo. Conta sem código gera um logada (`POST /api/recovery`); quem perdeu tudo pede ao admin, que gera um temporário de 24 h na aba "🔑 Senhas" (`POST /api/admin/reset`).
- Apagar a conta: `POST /api/me/delete` (nome digitado + senha; conta de rede social só o nome) chama `db/erase.ts`, que limpa tudo o que é da conta. **Dado novo guardado por conta ⇒ apague-o lá também** (o teste `worker/test/erase.test.ts` procura sobras).
- Rede social (Google): `/api/oauth/google/start` → Google → `/api/oauth/google/callback` cria ou reaproveita a conta ligada (`social:google:<id>`) e volta para o app com `#login=<token>`. Configuração: `docs/login-social.md`. Para outro provedor (Discord, Facebook, Apple), adicione um `Provider` em `services/oauth.ts`.

## Site (`src/`) — organizado por área
| Pasta | O que tem |
|---|---|
| `main.tsx`, `App.tsx`, `index.css` | entrada do site e tela da partida online |
| `app/` | `Lobby` (tela inicial; estilos em `lobby.css`), `Tutorial`, `lazy.tsx` (telas carregadas sob demanda) |
| `features/game/` | motor do jogo (`rules`, `effects`, `effectRun`, `contFx`, `replace`, `reactions`, `virtual`, `bot`, `formats`, `history`, `analysis` (chance de vitória por turno na análise pós-partida; pesos calibrados por `scripts/analysis-fit.ts`), `savedGame`) e telas da partida (`VirtualPlay`, `BattlePanel`, `EffectQueue`, `SoloPractice`, `HistoryView`...) |
| | efeitos de carta (`features/game/`): `effects` + `effectText` (texto → ações), `conditions`, `cardFilter` e `targets` (quando vale e em quem), `contFx` (contínuos), `replace` ("… instead"), `reactions` ("When …"), `fieldRules` (regras do jogo que a carta muda), `counterEvent`, `EffectQueue` (a janela). Auditoria de todas as cartas: `npx tsx scripts/audit-effects.ts`; quem cuida é o agente `card-effects` |
| | robô difícil (`features/game/`): `sim` (a partida inteira sem tela, com as mesmas funções de regra), `botBattle` (regras fixas para os efeitos que mudam a batalha: No ataque do oponente, mudar o alvo, descartar por poder, trocar poder; usadas pela janela de efeitos e pelo `sim`), `botSearch` (testa cada jogada ou defesa em partidas simuladas até o fim), `bot.worker` + `botThink` (pensa fora da tela; sem worker, joga pelas regras fixas de `bot`). Dentro de um efeito ele também simula: usar ou não, qual opção, quais cartas e o [Trigger] (`searchEffect` e `searchTrigger`, chamados por `EffectQueue` pela prop `think`). As regras fixas dessas escolhas existem em dois lugares: `EffectQueue` (modo auto) e `sim`; mudou um, mude o outro |
| `features/camera/` | reconhecimento (`vision`, `cardFinder`, `recog.worker`, `useRecognition`, `cardIndex`, `zones`), luz da mesa (`light`, `useLight`), câmera (`media`, `VideoView`, `CameraWizard`, celular como câmera em `phoneCam`, `usePhoneCam`, `PhoneCam` e `PhoneCamView`, `TokenBox`, `VirtualBoard`) |
| `features/voice/` | Vida e DON!! por voz nas cartas físicas: `commands` (frase → contador; só vale a fala inteira ser "mesa" + comando), `listen` (reconhecimento do navegador, só Chrome/Edge no computador; nunca troca sozinho do reconhecimento no computador para o da internet), `VoiceCounters` (botão, aviso sobre o áudio e desfazer) |
| `features/online/` | sala e conexão (`room`, `roomMessages`, `matchmaking`, `version`), salas abertas (`openRooms`, `OpenRooms`), agenda (`meetups`, `Agenda`, `MeetupDialog`), `GameDialogs`, `useWatch` (acompanhar uma partida de fora), `SpectatorView`, `FriendsPanel`, `Emotes`, denunciar e bloquear (`safety`, `PlayerSafety`) |
| `features/account/` | conta (`account`, `AccountBox`, `RecoveryCode`, `AdminReset`), `Feedback`, erros automáticos (`CrashGuard`, `errorReport`), avisos (`bgNotify`, `pwa`), `usage` |
| `features/profile/` | `PlayerView` (perfil público, `/j/<nome>`), `ShareProfile` (link e decks que aparecem), `RankingView`, `PendingResults` (confirmar partida rápida), `StatsView`, `stats`, `Matchups` (contra cada Líder) |
| `features/decks/` | cartas e decks (`cards`, `decks`, `deckCode`, `qr`, `DeckBuilder`, `DeckOptions`, `DeckFriends`), versões do deck (`versions`, `DeckVersions`), mão inicial (`handOdds` faz as contas, `HandTest` mostra) e coleção (`collection`, `useCollection`, `CollectionView`, `MissingCards`, `ExportList` (lista em texto); pela câmera: `cameraBatch` faz as contas, `CameraAdd` mostra) |
| | personalizar (`features/profile/`): `look` (escolha, conta e figuras dos outros), `LookView` (janela), `Avatar`, `lookArt` e `look.css`; ids em `/shared/look.ts` |
| `features/tourney/` | `tourney` (chaves e classificação, sem rede), `tourneyStore` (guardar, carregar e a partida em andamento), `TourneyView` |
| `features/league/` | liga entre amigos (`LeagueView`); pontos e classificação ficam em `/shared/league.ts` |
| `features/live/` | transmissão: `LiveDialog` (escolhas e link), `LiveView` (tela limpa), `options` (o que vai no link) |
| `features/group/` | grupos e lojas (`GroupView`): apresentação, ranking do mês, torneios e membros; `GroupChat`: recados; regras em `/shared/group.ts` |
| `features/challenges/` | desafios entre amigos: `draft` (a mesa que está sendo montada), `ChallengeEditor` (montagem), `ChallengesView` (lista, mandar e placar), `FriendPuzzle` (a partida), `challenges` (servidor e tentativas) |
| `features/lessons/` | aulas por líder: `lessons` (situações), `lessonSync` (progresso, no navegador e na conta), `LessonsView` (lista, aula e perguntas), `LessonPuzzle` (mesa de vencer no turno) |
| `features/sealed/` | modo selado: `sealed` (boosters, montagem automática e a rodada salva, sem tela) e `SealedView` (abrir, montar e jogar) |
| `features/highlights/` | partidas em destaque: `candidate` (quais podem entrar, o que é enviado), `highlights` (servidor), `HighlightsView`, `HighlightAsks` (pedido de autorização), `NominateDialog` |
| `features/meta/` | meta do app (`MetaView`): Líderes que mais vencem e contra quem perdem; as contas ficam em `/shared/meta.ts` |
| `features/goals/` | conquistas e missões semanais na tela (`goals`, `Goals`, `GoalsView`); as regras ficam em `/shared/goals.ts` |
| `i18n/` | app em inglês: `tr` (acha a tradução de uma frase), `jsx-runtime` (o React passa cada texto por ele), `en/` (dicionário por área), `LangButton`. As telas seguem em português no código; guia em `src/i18n/README.md` |
| `features/share/` | imagem 1080 × 1920 de vitória ou conquista para os stories: `story` (o que vai na imagem e o desenho em canvas, sem servidor) e `ShareStory` (prévia, compartilhar, baixar). Em partida por câmera, leva o placar e uma foto da mesa do jogador (`myShots` e `bestShot`, em `summary/moments`). O nome e a mesa do oponente não entram |
| `features/summary/` | resumo da partida por câmera: `moments` (quais momentos ficam, sem tela), `useMoments` (fotografa os vídeos), `shotStore` (fotos em IndexedDB, só no aparelho, apagadas quando a partida sai do histórico) e `MatchSummary` (fim da partida e histórico). Cada app avisa se a própria mesa pode ser fotografada (mensagem `photos`); sem aviso, não fotografa |
| `shared/` | peças usadas em todo lugar (`types`, `brand`, `fx`, `sfx`, `mouseDrag`, `longPress` (segurar o dedo no iPhone), `Dialog`, `Tabs`, `Icon`, `Movable`, `CardImg`, `Logo`...) |
| `data/` | cartas, índice de reconhecimento, decks prontos, banlist |

Layout da tela da partida (todos os modos): `features/game/match.css`, carregado depois do `index.css`. O tamanho das cartas (`--cw`) sai de uma conta com a altura e a largura da janela, para os dois tabuleiros e a mão caberem sem rolar; mudou a altura de alguma parte da mesa, ajuste a conta. O teste "mesa cabe na tela" do `e2e/regress.mjs` confere.
Nome e relógio: os do oponente ficam em cima do tapete dele (`OppBoardView`, prop `head`), os meus na ponta da mão (`VirtualPlay`, prop `nameTag`) ou ao lado do meu vídeo. O relógio (`ChessClock.tsx`) só aparece quando ligado em "Sala e opções"; quem recarrega recebe o tempo do outro ao conectar, e ele para no fim da partida.

Regras: arquivo novo vai na pasta da sua área; uma área pode usar `shared/` e outras áreas, mas `shared/` não importa de `features/`.
Branch antiga com arquivos nos lugares de antes: junte o main e rode `node scripts/reorg-src.mjs` (move o que sobrou e corrige os imports), depois `npm run check`.

### Padrão visual
- **Janela**: sempre `shared/Dialog.tsx` (título com ícone, X no alto, miolo que rola). Ela já cabe no celular e fecha com Esc e com o Voltar; o Tab não sai dela. Tela cheia sem `Dialog` (coleção, gaveta da partida) usa `useWindow` de `shared/windows.ts`, que faz o mesmo.
- **Abas**: `shared/Tabs.tsx`. A escolhida fica amarela; vermelho é só para o botão principal e avisos de erro.
- **Letras e cores**: use as variáveis do começo do `index.css` (`--fs-xs` a `--fs-xl`, `--accent`, `--bad`, `--ok-2`, `--border-2`, `--float`), não valores soltos. Texto precisa de contraste 4,5 ou mais.
- **Ícones**: `shared/Icon.tsx`, não emoji (vários somem no fundo escuro no Windows). Ficam em emoji só as reações, as medalhas e as conquistas. Botão só com ícone leva `aria-label` ou `title`.
- **Celular** (`shared/usePhone.ts`): botões com 40 px ou mais (na mesa, 38). Na mesa, cada zona tem o botão principal e um "⋯" com o resto (`features/game/ZoneBtns.tsx`).
- **Tela inicial**: uma parte por vez, no PC (abas no topo) e no celular (barra embaixo), pelo `app/HomeNav.tsx`. Atalho novo entra na parte dele: **Jogar** (nome, deck, câmera, salas, amigos), **Decks** (`DeckShelf`, coleção, cartas novas), **Competir** (missões, torneio, liga, grupos, ranking, meta) ou **Perfil** (conta, histórico, anotações, visual, bloqueios e, no celular, a ajuda). O build antigo com o jogo digital (`DIGITAL_ON`) ainda mostra tudo numa página só no PC.
- **Lista vazia**: classe `no-items` (ícone, o que falta e o próximo passo).
- **Textos de toque**: escreva "clique"; em tela de toque o app troca sozinho por "toque" e "segure" (`i18n/touch.ts`).
- **Movimento**: animação nova não precisa de regra própria para quem pediu menos movimento; o fim do `index.css` desliga todas. Rolagem por código usa `SMOOTH` de `shared/motion.ts`.

### Novidades do app
- A lista fica em `src/app/news.ts` (`NewsView` mostra). **Função nova que o jogador usa ⇒ uma entrada no começo da lista, no mesmo PR**, com título, uma frase e para onde o botão "Abrir" leva; e o inglês em `src/i18n/en/news.ts`.
- Abre sozinha só para quem já conhece o app, ao abrir a página, no máximo uma vez a cada 3 dias, e nunca por cima de link (sala, torneio, desafio…), partida em andamento ou assistente da câmera. Fora disso, a bolinha no botão "Novidades" avisa.
- O que já foi visto fica no navegador (`mesa.news.v1`), pelos ids. Na primeira visita tudo conta como visto.

### Velocidade no celular
- `public/sw.js` guarda no aparelho os arquivos de `/assets/`, a página inicial, as fotos das cartas (até 250, uns 60 MB) e o catálogo. A lista do que vai de onde está no começo do arquivo. Fonte de imagem ou de dados nova ⇒ confira se ela passa por ali.
- Arquivo de `/assets/` que não existe mais volta da Cloudflare como a página inicial, com status 200. Por isso o `sw.js` confere o tipo antes de guardar, e não há `Cache-Control: immutable` no servidor.
- **Animação que não para** (brilho, pulso): só `opacity` e `transform`. Animar `box-shadow` redesenha a tela a cada quadro; o modelo é o `glow-in` do `index.css`.
- Leitura das cartas: em playmat liso, `detectCards` separa as cartas pela cor do fundo. Quando quase todo o quadro vira uma mancha só (playmat com desenho), `cardFinder` procura retângulos de carta em vários ângulos, e só vale a carta que ganha com folga da 2ª mais parecida e tem o tamanho das outras da mesa. Playmat, DON!! e verso empatam com várias cartas e ficam de fora. O tamanho achado encurta a busca do quadro seguinte.
- O reconhecimento (`recog.worker`, 2 MB) só liga com a câmera. Carta fora do índice é baixada e indexada no aparelho (~240 KB cada): saiu coleção nova, rode `scripts/add-to-index.ts`.
- `preloadCards.ts` baixa antes as fotos do deck do jogador, só no Wi-Fi.

### Coleção
- Quantas cópias o jogador tem de cada carta, pelo código base (arte alternativa conta igual). Navegador: `mesa.collection.v1`; conta: `coll:<conta>`.
- `src/features/decks/collection.ts` tem as regras (sem tela) e `useCollection.ts` guarda e sincroniza. O envio diz em qual versão se baseia; se outro aparelho salvou antes, o servidor devolve a versão atual e o app junta as duas.
- Preço: `shop.ts` só monta o link da carta na Liga One Piece ("Ver preço"). O app não busca nem guarda preço de lá: o site bloqueia acesso automático e falta autorização.

### Versões do deck
- `src/features/decks/versions.ts` (sem tela) e `DeckVersions.tsx` (janela). Cada lista salva fica em `versions`, dentro do próprio deck: vai para a conta e para os outros aparelhos junto com ele, sem tabela própria. Amigos não veem (`cleanDeck` deixa de fora).
- Quem guarda é o `setDecks` do `App.tsx` (`keepVersions`), então vale para qualquer tela que mude um deck. Deck copiado começa sem versões: apague `versions` da cópia.
- A versão é reconhecida pelas cartas (`listId`: líder e códigos base, sem a arte), não pelo nome do deck. A partida leva esse id (`list` em `VState`, `Match` e `StatRow`).
- Placar por aparelho (`res`): cada um só soma no seu, e juntar pega o maior. Prática solo e robô × robô não contam.
- Até 30 versões por deck e 350 mil letras no total (o servidor recusa acima de 400 mil). Saem primeiro as com menos partidas.

### Cartas novas
- A coleção nova aparece sozinha: o catálogo (punk-records) vem da internet a cada abertura, e `newCards.ts` compara as coleções dele com as que o jogador já viu (`mesa.sets.v1`, só no navegador). Não é preciso publicar nada quando sai uma coleção. A faixa da tela inicial é `NewSetBar`; a tela, `NewCardsView`.
- Trocas (`suggestSwaps`): contas sobre líder, tipo, texto do efeito, custo, poder e counter, mais a lista do meta (`data/metaLists`) quando ela já tem cartas da coleção. Essa lista é atualizada à mão. O que o meta usa com o líder nunca sai para entrar carta fora do meta. Nada muda no deck sem o jogador clicar.

### Modo selado (desligado)
- Regra oficial ("Rules for Sealed"): 6 boosters, 40 cartas, qualquer cor, sem limite de cópias nem lista de banidas; o Líder não sai dos boosters. `validateDeck` segue isso quando o deck tem `sealed`. Boosters de graça, sem compra nem moeda.
- O conteúdo do booster (`openPack`) usa médias relatadas por caixa: a Bandai não publica as chances.
- Uma rodada por vez, só neste navegador (`mesa.sealed.v1`). O deck pronto entra no fim de `playDecks` e nunca em `decks`: não vai para a conta nem aparece em "Meus decks" (`isMine`). Lista que só aceita deck de 50 usa `plainDecks`.
- Contra o robô é a mesa do treino de confronto com `setup.sealed` (a rodada): placar e partida guardada são separados dos do treino. O robô abre os próprios boosters e monta com `autoBuild`.
- Com amigo, só em sala por código. Partida rápida e salas abertas recusam o selado. O tabuleiro leva `sealed`, e aí o resultado vai sem os Líderes, para não entrar no meta nem no histórico contra cada Líder.

### Liga entre amigos
- Só quem perdeu registra: no fim da partida no app (`onLoss`, em `worker/routes/profile.ts`, entra em todas as ligas da dupla) ou pelo botão "Perdi" da tela da liga, para partidas sem o app. Contam no máximo `per_pair` partidas por dupla.
- Quem cuida da liga é o participante mais antigo; se sair, passa para o próximo. Sair apaga as partidas da pessoa da tabela.

### Agenda de partidas com amigos
- Tabela `meetups` (só Supabase; formato em `shared/meetups.ts`). O `id` já é o código da sala. Quem marcou abre a sala; o convidado que chega antes fica esperando (`waitHost`, em `room.ts`).
- `asked_by` é quem propôs o horário atual: quem responde é sempre o outro. Trocar o horário volta para "esperando resposta" e zera os lembretes.
- A sala abre 30 minutos antes. Lembretes: 30 minutos antes e na hora, pela rotina de 5 em 5 minutos (`crons`, `services/reminders.ts`). `meetup_due` marca e devolve de uma vez, então cada lembrete sai uma vez só.
- O servidor não sabe o fuso de ninguém: o aviso leva `text` com `{quando}` e `at`, e o `sw.js` escreve a hora no fuso do aparelho.
- Bloqueio esconde a partida dos dois lados e corta os avisos.

### Grupos e lojas
- Página com código próprio (`/?grupo=CODIGO`). Quem tem o link vê só a apresentação (nome, descrição, endereço, link e número de membros), mesmo sem conta; ranking, torneios e membros são só para quem entrou (`inside` em `group_get`).
- Dono = quem é ajudante há mais tempo (`staff_since`); sem ajudante, o membro mais antigo. Por isso o grupo nunca fica sem dono. Tirado do grupo fica marcado como `fora` e não volta pelo código até alguém deixar.
- Ranking do mês (Brasília): mesma conta da liga, alimentada pelo mesmo `onLoss`, até 10 partidas por dupla no mês. As partidas ficam 1 ano.
- Torneio do grupo é um torneio comum (`TourneyView` com a prop `group`); o banco guarda só o código, o nome e o dia. As partidas dele entram no ranking quando os dois jogam pelo app com login. Em loja só a equipe marca; em grupo de amigos, qualquer membro.
- Quem é quem no torneio: `u:conta` (com login, vale em qualquer aparelho) ou o número do navegador, em `owner` e `pids`. O servidor só deixa cada um pôr a própria conta (`forged`, em `worker/routes/play.ts`). Quem entrou antes do login passa para a conta ao abrir a sala de espera. A equipe do grupo também começa o torneio, sem precisar jogar (prop `staff`).
- Aviso de torneio novo: o app pede uma página de 25 membros por vez, por causa do limite de chamadas externas do Worker.
- Recados (`GroupChat`, tabela `group_messages`): só membros, 90 dias, até 10 por minuto e 100 por hora por conta (contados no banco, para não gastar escrita do KV). Apagam: quem escreveu, a equipe do grupo e o admin do app. Quem sai, é tirado ou apaga a conta leva os recados junto.
- O app busca os recados com a aba aberta, de 6 s até 60 s entre as buscas, conforme o movimento. Pedir a última página marca tudo como visto; `unread` em `group_list` é o contador da lista e da tela inicial. Não há aviso com o app fechado.
- Bloquear esconde os recados da pessoa só para quem bloqueou (`group_chat_visible`). Denunciar um recado manda o `id`; o servidor copia o texto e o autor para `feedback.report.message`, então apagar o recado não apaga a prova.

### Melhor de 3
- A conta fica em `shared/series.ts` (sem tela). Os dois apps contam os mesmos jogos; quem criou a sala manda o placar (mensagem `series`) a cada mudança e na reconexão, e `mergeSeries` acerta quem recarregou a página. O próximo jogo abre quando os dois clicam (mensagem `next`).
- Combina-se na tela de espera, durante a partida ou no fim dela: a partida única vale como jogo 1. Do jogo 2 em diante quem perdeu o anterior escolhe quem começa (regra oficial), sem dados.
- Ranking da partida rápida, placar entre amigos, conquistas e histórico continuam contando cada jogo como antes (o ranking, só o primeiro).
- Liga (`best_of`): na de melhor de 3 só entra a série terminada. O app de quem perdeu manda `bo3` (jogos que ele venceu) junto com o resultado do último jogo.
- Torneio (`best: 3`): cada mesa guarda `g`, os jogos de cada um. Os dois apps mandam o placar inteiro, não "mais um", então repetido ou atrasado não muda nada.

### Meta do app
- `leader_results` (só Supabase) soma, por dia e par de Líderes, quantas vezes um venceu o outro. Não guarda conta nem nome, então apagar a conta não mexe nela.
- Entra por `onLoss`: só quem perdeu registra, contra uma conta que existe. Assim cada partida conta uma vez e ninguém inventa vitória. Partida contra quem joga sem conta fica fora: contaria só as derrotas de quem tem conta.
- Fora também: desistência no turno 1, partida sem os dois Líderes, robô, e mais de 6 derrotas da mesma conta em uma hora.
- Menos de 10 partidas = sem posição (`MIN_GAMES`); "Perde mais para" pede 3 contra aquele Líder (`MIN_FOE`). Espelho não entra na taxa.

### Histórico contra cada Líder
- `leader_matchups` (só Supabase) soma as vitórias e derrotas da conta por par de Líderes (o meu e o do oponente), dentro de `match_record`: entra tudo o que entra no perfil. Arte alternativa conta como o mesmo Líder.
- `GET /api/matchups` só responde para a própria conta; não vai no perfil público. A aba "Contra o robô" usa as estatísticas deste navegador.
- "Você mais ganha" e "Você mais perde" pedem 3 partidas contra aquele Líder (`MIN_FOE`); a lista completa mostra todos.

### Anotações por confronto
- `src/features/notes/`: a janela (`NotesDialog`), o botão, o resumo do treino e o aviso do começo da partida (`NoteButton.tsx`). Cada anotação é de um Líder do oponente e vale com qualquer deck meu (`mine` vazio) ou só com um Líder meu.
- No navegador: `mesa.notes.v1` sem conta e `mesa.notes.v1:<conta>` para cada conta. As escritas sem login passam para a primeira conta que entrar. Na conta: tabela `matchup_notes` (só Supabase), rota `POST /api/notes`.
- Dois aparelhos: cada mudança diz em qual versão (`rev`) se baseia, e o servidor recusa a que ficou velha. `mergeNotes` (`shared/notes.ts`) junta: se os dois lados mudaram, ficam os dois textos. Nada escrito se perde.
- No modo selado não aparecem: o deck é sorteado.

### Partidas em destaque (desligado)
- Entra na lista só o que os **dois** autorizaram: um indica (fim da partida, Histórico ou a própria tela) e o outro responde na conta dele em 7 dias, ou indica a mesma partida. O servidor não vê a partida, então é a resposta do oponente que confirma que ela aconteceu.
- O navegador guarda na partida as duas contas (`accs`) e marca o chat (`said`), que sai antes de enviar; os apelidos viram os nomes das contas (`publicMatch`).
- Ordem (`shared/highlights.ts`): cada voto vale 10; a emoção (menor chance do vencedor e trocas de vantagem, da análise pós-partida) vale até 30 e decide enquanto há poucos votos. "Semana" são os últimos 7 dias; o resto vai para "Semanas anteriores".
- Qualquer um dos dois, ou o admin, tira a partida: o replay é apagado na hora e a mesma partida não pode ser pedida de novo.

### Personalizar a mesa e o perfil
- Arte própria (nada da Bandai), gerada por `scripts/look-art.ts` em `src/assets/look/`. Os ids (`shared/look.ts`) ficam salvos: não mude nem reaproveite. A mesa recebe `data-mat` e `data-back`, e `look.css` troca as imagens.
- Escolha em `mesa.look.v1` e, com login, na tabela `looks`. Na partida vai pela mensagem `look`; app antigo ignora.
- Foto: o app recorta para 192 × 192 (JPEG, o que também tira os metadados). A imagem fica no KV (`photo:<id>`), fora do banco e do backup; `looks` guarda o id e a situação. **Só aparece para os outros depois que o admin aprova** em "Bugs e sugestões → Fotos", e a aprovação vale para aquele id: foto trocada espera de novo. A imagem nunca vem do outro jogador, só do servidor.

### Perfil público (`/j/<nome>`)
- Link que o jogador manda aos amigos. O Worker atende `/j/*` (`run_worker_first`) e devolve o mesmo site com o nome e os números na prévia do WhatsApp e do Discord (`services/playerPage.ts`); o `main.tsx` vê o endereço e abre só `PlayerView`, sem o resto do app.
- Os dados vêm de `GET /api/player`, que mostra só o que já era público (números, líderes, conquistas, figura aprovada), **sem oponentes nem partidas**, e os decks com `page: true`, marcados um a um em `ShareProfile`. É outra permissão, separada do `public` (só amigos). Cópia de deck nasce sem as duas.
- Conta suspensa não mostra decks (o nome é texto livre). A página leva `noindex`.

### Texto da carta em português
- `features/decks/cardText.ts` traduz o texto oficial (inglês) na hora de mostrar, por padrões de frase. O jogo nunca lê a tradução: `effects.ts` e companhia continuam no inglês.
- Frase que não couber em nenhum padrão aparece inteira em inglês. O teste `tests/unit/cardText.test.ts` exige que todas as cartas de `tests/fixtures/effects.json` saiam em português; carta nova que falhar pede um padrão novo ou uma linha em `ONE_OFF`.
- O idioma (bandeiras Brasil/EUA) fica em `mesa.cardLang` (`shared/cardLang.tsx`) e vale para a janela da carta, o painel "Carta" e a janela de efeitos.

### Primeira partida guiada (desligado)
`guided.ts` tem os dois decks já em ordem e `nextTip`, que olha a mesa e devolve a próxima dica (por isso ela se adapta quando o jogador faz outra coisa). `GuidedCoach.tsx` mostra a dica e destaca onde clicar. Roda dentro do `SoloPractice` (prop `guided`), com o robô no Fácil, 3 vidas e fora do histórico. Mudou o robô Fácil ou os seletores da mesa? O teste "primeira partida guiada" do `e2e/regress.mjs` joga a partida inteira só seguindo o destaque.

### Desafio do dia (desligado)
- `src/data/dailyPuzzles.json`: mesas prontas, uma por dia (o nº sai da data em Brasília, sem servidor, então é igual para todos; no fim da lista recomeça). **Não mude a ordem nem apague**: acrescente no fim.
- `features/game/daily.ts` monta a mesa e guarda o progresso no navegador (`mesa.daily.v1`: tentativas, dias resolvidos). `DailyPanel.tsx` são as janelas; a partida roda no `SoloPractice` (prop `daily`). O link `/?desafio` abre direto.
- `features/game/lethal.ts` é o resolvedor exato: "existe jogada que vence neste turno contra **toda** defesa?". Roda no worker do robô e decide a defesa do oponente, a dica e "Ver a solução". Linhas que dependem da ordem do deck não valem como solução.
- Desafios novos: `scripts/daily-puzzles.ts` (`gera` acha as mesas em partidas de robôs, `escolhe` monta a lista). `tests/unit/daily.test.ts` confere que todos têm solução: mudou uma regra ou um efeito e um deles quebrou? O teste diz qual.

### Desafio do dia na conta e ranking (desligado)
- `dailySync.ts` junta o registro do navegador com o da conta (`daily_plays`). O registro marca a conta (`acc`) para não misturar o progresso de duas pessoas no mesmo navegador.
- O jogo acontece no navegador, então o servidor não confere a jogada. O que ele garante: cada tentativa é avisada na **primeira jogada** (recarregar, limpar o navegador ou trocar de aparelho não apaga), a conta só aumenta, só vale o desafio do dia pelo relógio do servidor, a primeira vitória é definitiva, e vitória sem tentativa aberta, jogada sem login ou depois de ver a solução não entra no ranking.
- Limite conhecido: quem descobre a jogada em outra conta, ou sem login em outro navegador, entra com 1 tentativa; e quem mexe no próprio navegador pode mandar uma vitória falsa.
- Ranking (`DailyRank`): sem dica primeiro, depois menos tentativas; empatados dividem a posição.

### Desafios entre amigos (desligado)
- O jogador monta a mesa carta por carta e o app só deixa criar se `puzzleCheck.ts` provar, com o mesmo resolvedor, que dá para vencer contra toda defesa. É o navegador de quem cria que confere; o servidor só valida o formato (`cleanBoard`).
- Recusadas na conferência: carta do oponente com escolha no meio da batalha (`trickyCards`), solução que depende do deck e mesa com jogadas demais para o limite de tempo. O deck e a vida de quem resolve são completados com uma carta sem efeito (`FILLER`).
- A partida é a do desafio do dia: `SoloPractice` recebe `daily` (a mesa) e `kit` (`PuzzleKit`: onde fica o registro e as janelas de começo e fim).
- `challenge_plays` guarda quem recebeu (tries 0) ou jogou. O placar só aparece para quem criou e para quem participa; o link `/?desafio=CÓDIGO` abre a mesa para qualquer um, com ou sem conta. Quem criou não entra no placar.
- Mudou uma regra ou efeito? Um desafio antigo de jogador pode deixar de ter solução: não há trava para eles, só para a lista do desafio do dia.

### Dica no treino (desligado)
- Botão "Dica" (`TipButton`) na Prática solo e no treino de confronto, em qualquer nível do robô: no turno, na defesa, dentro de um efeito e no [Trigger]. Não aparece em torneio; o desafio do dia e a partida guiada têm as deles.
- `features/game/advise.ts` roda no worker do robô: escolhe com a busca do robô difícil (`botSearch`, sem ver o que está escondido) e depois joga partidas novas comparando a escolha com a segunda melhor e com não fazer nada. Dali saem a chance de vitória e os motivos, junto com os fatos da mesa (poder, counter que falta, vidas).
- Usar a dica não muda o resultado guardado: a partida conta no placar do confronto como as outras.
- Texto novo de motivo ⇒ frase inteira em `advise.ts` e a tradução em `i18n/en/tip.ts`.

### Treinar um confronto (desligado)
`TrainView` escolhe os dois decks, o nível e quem começa; a partida roda no `SoloPractice` (prop `train`), remontado a cada jogo. A taxa sai das linhas de `mesa.stats.v1` com `train: true` (contas em `training.ts`): o confronto é deck + líder dos dois lados + nível do robô. A partida em andamento fica em `mesa.train.save`, separada da Prática solo. Com login, as partidas terminadas vão para a conta (`trainSync.ts`, tabela `training_games`): `acc` na linha diz que já subiu; uma que subiu e sumiu da conta foi zerada em outro aparelho. A partida em andamento fica só no navegador.

### Jogar a partir de um turno (desligado)
- Botão "Jogar daqui" do `Replay` (histórico, fim da partida contra o robô, link e destaques). `playFrom.ts` monta a mesa no começo do turno e `PlayFromDialog.tsx` pergunta o turno e o nível; a partida roda no `SoloPractice` (prop `from`), fora do histórico, das estatísticas e das missões. O contexto `PlayFrom` diz onde o botão aparece: sala online e torneio ficam de fora.
- Só começos de turno: no meio dele o replay não sabe se havia batalha ou efeito aberto.
- O quadro que abre o turno guarda em `x` as cartas escondidas que o navegador conhece (contra o robô, os dois lados; online, só o meu). **`x` não sai do aparelho**: o que é mandado para fora passa por `withoutHidden`.
- Sem `x` (partida antiga, link, oponente online), o app completa: a lista jogada, a do deck com o mesmo nome ou a mais usada do Líder. A mão do oponente começa pelas cartas que apareceram até 3 turnos depois. A janela diz o que é igual e o que foi completado; mudou a conta, mude o texto.

### Aulas por líder (desligado)
- Uma aula para cada Líder dos decks prontos. Texto em `src/data/lessons/pt.ts` e `en.ts` (fora do `npm run i18n`: os dois mudam juntos); situações em `src/data/lessonDrills.json`. Só o que o jogador abre é baixado. Deck pronto novo ⇒ aula nova (`tests/unit/lessons.test.ts` cobra).
- Quatro situações: ficar ou trocar a mão, a melhor jogada de uma mesa e duas mesas para vencer no turno. As de vencer rodam no `SoloPractice` como as do desafio entre amigos (`daily` + `kit`, em `LessonPuzzle.tsx`), com o resolvedor exato.
- A resposta das duas perguntas sai de partidas de robôs. O robô não joga tudo bem: antes de aceitar uma mesa, confira se a jogada que perdeu não perdeu só porque o robô a usou mal (ex.: não deu o DON!! que liga a defesa do Líder).
- `scripts/lesson-boards.ts` acha as situações (`maos`, `turnos`, `linhas`). Mudou regra, efeito ou robô: `mede` joga tudo de novo e `junta` grava as chances.
- O progresso fica no navegador (`mesa.lessons.v1`) e, com login, na conta (`lessonSync.ts`, tabela `lesson_drills`). Situação feita não se desfaz, então juntar é somar: o navegador manda tudo o que tem ao abrir as aulas e a cada acerto. `mesa.lessons.acc` diz de qual conta é o registro, para não misturar duas pessoas no mesmo navegador.

## Próximos passos de organização (por etapas, sem parar o jogo)
1. ~~Site em módulos por área~~ (feito em 22/12).
2. **Quebrar o `App.tsx`** (≈2.200 linhas) em hooks (`useOnlineMatch`, `useCloudDecks`, `useRoom`) e telas.
3. **Mais testes do motor de jogo**: `tests/unit` já cobre os efeitos de todas as cartas e `e2e/` o campeonato de robôs; falta cobrir telas principais.
4. **Tirar o caminho antigo do KV** em `worker/db/*.ts` (e as cópias antigas) depois que o Supabase estiver em uso sem problemas.
5. **Monetização**: contas com plano (ex.: Premium sem anúncios, torneios com inscrição), pagamentos via Stripe no Worker — começar pelo agente `tech-lead`.
