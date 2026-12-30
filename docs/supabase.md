# Banco de dados (Supabase)

Contas, perfis, ranking, decks, amigos, feedback, conquistas e missões, coleção, placar entre amigos, ligas, partidas marcadas, grupos e lojas (com os recados), partidas em destaque (o replay fica no KV), desafio do dia, desafios entre amigos, treinos, anotações por confronto, progresso das aulas, erros automáticos e correções do reconhecimento ficam no Supabase. O que é temporário fica na Cloudflare (veja "Dados" em `ARCHITECTURE.md`). Destaques, desafios, treinos e aulas são do jogo digital, que está desligado: as tabelas e os dados continuam lá.

## Ligar (uma vez)
1. Aplicar `supabase/migrations/` no projeto do Supabase, em ordem.
2. Endereço do projeto em `vars.SUPABASE_URL`, no `wrangler.jsonc`.
3. Chave secreta: Supabase → **Project Settings → API Keys → Secret keys** → copiar. Cloudflare → **Workers e Pages → mesa-tcg → Configurações → Variáveis e segredos** → adicionar `SUPABASE_SECRET_KEY`, tipo **Segredo**. Nunca no código, nem na conversa.
4. No site, com a conta de admin: **Bugs e sugestões → Banco de dados → Copiar para o Supabase**.

Até o passo 4 o site segue no KV. A cópia espera 65 s (o tempo de as últimas gravações do KV valerem em todo lugar), bloqueia gravações, copia em passos, confere o total de contas e só então liga. Se parar no meio, dá para repetir ou cancelar: o KV não é alterado. Depois de ligar, a cópia não roda mais.

A cópia tem duas partes, com o mesmo botão: a primeira leva contas, perfis, ranking, decks, amigos e feedback (feita em 22/12/2026); a segunda, **Copiar o que falta**, leva conquistas, coleção, placar entre amigos e correções. O valor de `db:mode` diz em que ponto o site está (`worker/db/open.ts`).

Partidas compartilhadas (replays) ficam no KV de propósito: chegam a 900 KB cada e vencem em 180 dias, e o plano gratuito do Supabase tem 500 MB no total. Banco cheio para de gravar tudo.

## Mudar uma tabela ou função
- Arquivo novo em `supabase/migrations/<data e hora>_<assunto>.sql`. Nunca edite um já aplicado.
- Aplique no Supabase **antes** de publicar o código que depende dele, sem quebrar o código que está no ar.
- Dado de uma conta: `references public.accounts on delete cascade` (é o que faz o "Apagar minha conta" funcionar).
- Tabela: `enable row level security`, sem política. Função: `revoke execute ... from public, anon, authenticated` e `grant execute ... to service_role`.
- `npm run test:worker` roda as migrações num Postgres de verdade em memória e confere as permissões.

## Vários jogos
- Coluna `game` em `matches`, `season_stats`, `leagues` e `meetups`; sem ela na chamada, é `onepiece`. A resposta só traz `game` quando não é One Piece (`game_tag`).
- `profiles`: vitórias e derrotas de todos os jogos; pontos e partida rápida só do One Piece. Os outros jogos: `game_stats`.
- Meta, histórico e estatística por Líder e correções da câmera não têm a coluna: o jogo sai do código da carta (`leader_code` e `card_game`, iguais a `shared/games.ts`).
- Placar entre amigos e grupos contam todos os jogos juntos.

## Backup
O plano gratuito do Supabase não faz backup. Todo dia (06:17 em Brasília) o Worker pede `backup_dump()` e guarda o JSON no KV por 14 dias (`worker/services/backup.ts`): privado e fora do Supabase. Nunca no repositório, nem por uma rota: tem resumos de senha.
- Ver, fazer na hora e voltar uma cópia: **Bugs e sugestões → Banco de dados**. Voltar troca o banco inteiro; antes, o estado atual vira uma cópia, para desfazer. Conta apagada depois da cópia não volta.
- Se falhar, os admins recebem um aviso no aparelho e o motivo aparece nessa tela.
- Tabela nova entra sozinha (o teste confere). Limite: 24 MB por cópia; perto disso, divida em partes.

## Bom saber
- Plano gratuito: o projeto pausa depois de 7 dias com pouco uso. O Worker acessa uma vez por dia (`crons`), mas quem garante mesmo é ter jogadores ou o plano pago. Se pausar: painel do Supabase → **Resume project**.
- A cópia antiga continua no KV até ser apagada. "Apagar minha conta" limpa os dois lugares.
