# Playmat Live (repositório mesa-tcg)

App para jogar TCG à distância (começando por One Piece) com cartas físicas pela câmera, contra amigos, em partida rápida ou em torneio. Tem reconhecimento das cartas, decks, coleção, ranking, ligas e grupos.
Site: https://mesa-tcg.favpetrocelli.workers.dev (deploy automático da Cloudflare a cada push no `main`).

## Como trabalhar aqui
- Pedidos grandes: comece pelo agente `tech-lead` (`.claude/agents/`), que divide o trabalho entre os especialistas:
  `frontend`, `backend`, `database`, `game-engine`, `card-effects`, `vision` e `qa`. Se faltar um especialista, crie outro agente lá.
- Efeito de carta (revisar, regra nova, bug "a carta fez/não fez"): agente `card-effects`; auditoria `npx tsx scripts/audit-effects.ts`.
- Mapa do código e decisões: `docs/ARCHITECTURE.md`.
- Skills de apoio (Supabase, Cloudflare, React, visual) em `.claude/skills/`: use a que combina com a tarefa. Se contrariar este arquivo ou `docs/`, vale o projeto; leia `.claude/skills/README.md` antes de seguir uma delas.
- Textos do app em português do Brasil, para jogador (não para programador). O inglês é traduzido na hora de mostrar: texto novo ou mudado ⇒ `npm run i18n` e a tradução em `src/i18n/en/` (regras em `src/i18n/README.md`).
- O dono do projeto não instala Node no PC: entregas para ele testar são o site publicado ou o arquivo único (`npm run build:arquivo`).

## Comandos
- `npm run dev` — site local (a API só existe no deploy ou com `wrangler dev`).
- `npm run check` — tipos do site e do servidor.
- `npm test` — efeitos das cartas (`tests/unit`) e API (`worker/test`, sem Cloudflare).
- `npm run build:e2e && npm run test:e2e` — bugs já reportados, duas contas jogando de verdade e campeonato de robôs no navegador (só as duas contas: `node e2e/run.mjs contas`).
- `npm run i18n` — textos que ainda não têm inglês.
- `npm run lint`, `npm run build`, `npm run build:arquivo`.

## Regras que valem sempre
- Função nova não pode ser de jogar com carta digital (pedido do dono, por direitos autorais). O jogo digital antigo fica no código, desligado por `DIGITAL_ON`: veja "Jogo digital (desligado)" em `docs/ARCHITECTURE.md`.
- Dados permanentes ficam no Supabase: mudança de tabela ou função só com arquivo novo em `supabase/migrations/` (nunca edite um já aplicado). Veja `docs/supabase.md`.
- Não mude o formato de dado salvo em produção (chaves em `worker/db/keys.ts`) sem migração.
- Segredos só em segredos do Worker (painel da Cloudflare ou `wrangler secret put`), nunca no código.
- Função nova que o jogador usa ⇒ uma entrada no começo de `src/app/news.ts` (janela "Novidades").
- Rota nova ou alterada na API ⇒ teste em `worker/test/`.
