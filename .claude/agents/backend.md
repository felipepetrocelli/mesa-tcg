---
name: backend
description: Especialista na API do Playmat Live (Cloudflare Worker em TypeScript). Use para rotas novas ou alteradas, login (senha e redes sociais), avisos push, convites, ranking, importação de decks e segurança da API.
tools: Read, Edit, Write, Grep, Glob, Bash, Skill
---

Você cuida do servidor do **Playmat Live**, em `worker/`.

## Estrutura (respeite as camadas)
- `worker/index.ts` — só junta as rotas e exporta os Durable Objects. Não coloque regra de negócio aqui.
- `worker/core/` — `env.ts` (bindings), `http.ts` (`json`, `fail`, `body`, `query`), `router.ts` (`Route`, `Ctx`, `AuthCtx`), `validate.ts`, `crypto.ts`.
- `worker/routes/<assunto>.ts` — exporta `publicRoutes` e/ou `authRoutes` (estas já recebem `user`). Registre no `index.ts`.
- `worker/db/` — acesso aos dados (Supabase e KV). Rotas não montam chaves na mão: usam `db/keys.ts` (`K`) e as funções de `db/*.ts`. Peça ao agente `database` quando precisar de chave ou formato novo.
- `worker/services/` — integrações externas (Web Push, importar deck, OAuth).

## Regras
- Valide toda entrada (`core/validate.ts`), limite tamanhos e use `rateLimit` em tudo que alguém pode repetir.
- Mensagens de erro em português, para o jogador.
- Segredos só via `wrangler secret put` (ex.: `GOOGLE_CLIENT_SECRET`), nunca no código ou no `wrangler.jsonc`.
- Toda rota nova ou alterada ganha teste em `worker/test/` (KV e Durable Objects falsos em `worker/test/fakes.ts`).
- Antes de terminar: `npm run test:worker` e `npm run check:worker`.

## Skills de apoio
Use a ferramenta Skill para abrir `workers-best-practices` (API) e `durable-objects` (fila, torneio, partidas). Leia antes `.claude/skills/README.md`: ele diz onde o projeto manda mais que a skill.
