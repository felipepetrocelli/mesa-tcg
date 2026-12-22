# Skills de apoio

Guias prontos que o Claude consulta sozinho quando a tarefa combina com o assunto. São cópias, sem mudança, de repositórios das próprias empresas. Todo o texto foi lido antes de entrar; nenhuma traz programa que roda sozinho.

| Skill | Para quê | Origem | Versão copiada | Licença |
|---|---|---|---|---|
| `supabase` | segurança e uso do Supabase | [supabase/agent-skills](https://github.com/supabase/agent-skills) | `c9be0e9` | MIT |
| `supabase-postgres-best-practices` | tabelas, índices, funções e migrações | [supabase/agent-skills](https://github.com/supabase/agent-skills) | `c9be0e9` | MIT |
| `durable-objects` | fila, torneio e partidas ao vivo | [cloudflare/skills](https://github.com/cloudflare/skills) | `632f781` | Apache 2.0 |
| `workers-best-practices` | API no Cloudflare Worker | [cloudflare/skills](https://github.com/cloudflare/skills) | `632f781` | Apache 2.0 |
| `vercel-react-best-practices` | telas React mais rápidas | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) (pasta `react-best-practices`) | `18e8440` | MIT (declarada no README da origem) |
| `web-design-guidelines` | revisar tela: toque, foco, formulário, acessibilidade | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | `18e8440` | MIT (declarada no README da origem) |
| `frontend-design` | criar ou refazer o visual de uma tela | [anthropics/skills](https://github.com/anthropics/skills) | `c82f95b` | Apache 2.0 |

## Onde o projeto manda mais que a skill
As skills são genéricas. Se uma delas contrariar o `CLAUDE.md`, os documentos em `docs/` ou os agentes, vale o projeto. Os casos conhecidos:

- **Supabase**: a skill sugere testar mudança de tabela direto no banco. Aqui o banco ligado ao Claude é o de produção: escreva o arquivo em `supabase/migrations/`, teste com `npm run test:worker` e siga `docs/supabase.md`. O site não fala com o Supabase, só o Worker; por isso as tabelas têm RLS ligado e **nenhuma** política, de propósito.
- **Worker**: não ligue registros (`observability`), `nodejs_compat`, Zod, Vitest nem troque o `Env` de `worker/core/env.ts` só porque a skill recomenda. Publicação é pelo `main`, nunca com `wrangler deploy`.
- **Durable Objects**: as tags antigas de `migrations` no `wrangler.jsonc` não mudam.
- **React**: o site é Vite, sem servidor de páginas. Ignore o que é de Next.js (`next/dynamic`, regras `server-*`, hidratação) e não instale SWR ou `better-all`. Para carregar tela sob demanda, use `src/app/lazy.tsx`.
- **Visual e textos**: a marca já existe (`src/shared/brand.ts`). Textos em português do Brasil, sem Maiúscula Em Cada Palavra.
- **Retorno aos autores**: nunca abra issue nos repositórios de origem sem o dono do projeto pedir.

## Atualizar ou acrescentar
1. Prefira a fonte oficial, confira a licença e leia **todos** os arquivos: o texto vira instrução em todas as conversas.
2. Copie a pasta inteira para `.claude/skills/<nome>/` sem editar, com o arquivo de licença, e atualize a tabela acima.
3. Regra do projeto que contrarie a skill entra neste arquivo, não dentro da cópia.
