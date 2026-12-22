-- Segunda parte da mudança do KV: conquistas e missões, coleção, placar entre amigos e correções do reconhecimento.
-- Só acrescenta: o site que está no ar continua funcionando antes, durante e depois desta migração.

-- ---------------------------------------------------------------- tabelas

create table public.goals (
  account text primary key references public.accounts on delete cascade,
  state json not null
);
comment on table public.goals is 'Conquistas e missões da semana. state = GoalState, em shared/goals.ts (json, e não jsonb, para manter a ordem das conquistas).';

create table public.collections (
  account text primary key references public.accounts on delete cascade,
  updated bigint not null,
  cards jsonb not null
);
comment on table public.collections is 'Cartas que o jogador tem: { código: cópias }. updated (ms) identifica a versão, para juntar o que dois aparelhos salvaram.';

create table public.versus (
  loser text not null references public.accounts on delete cascade,
  winner text not null references public.accounts on delete cascade,
  losses int not null,
  last jsonb not null,
  primary key (loser, winner),
  check (loser <> winner)
);
create index on public.versus (winner);
comment on table public.versus is 'Placar entre amigos: derrotas de uma conta para outra (só quem perdeu escreve). last = as 20 mais novas.';

create table public.card_fixes (
  id bigint generated always as identity primary key,
  card text not null,
  feat text not null unique,
  taught_at timestamptz not null
);
create index on public.card_fixes (card, id desc);
comment on table public.card_fixes is 'Correções do reconhecimento por câmera, para todos os jogadores: até 4 por carta e 1000 no total.';

alter table public.goals enable row level security;
alter table public.collections enable row level security;
alter table public.versus enable row level security;
alter table public.card_fixes enable row level security;

-- ---------------------------------------------------------------- funções

create function public.goals_get(p_name text) returns json
language sql stable set search_path = '' as $$ select state from public.goals where account = p_name $$;

create function public.goals_save(p_name text, p_state json) returns void
language sql set search_path = '' as $$
  insert into public.goals (account, state) values (p_name, p_state) on conflict (account) do update set state = excluded.state
$$;

create function public.collection_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('updated', updated, 'cards', cards) from public.collections where account = p_name
$$;

create function public.collection_save(p_name text, p_data jsonb) returns void
language sql set search_path = '' as $$
  insert into public.collections (account, updated, cards) values (p_name, (p_data ->> 'updated')::bigint, p_data -> 'cards')
  on conflict (account) do update set updated = excluded.updated, cards = excluded.cards
$$;

-- Todos os placares em que a conta aparece: [{ loser, winner, n, last }].
create function public.versus_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('loser', loser, 'winner', winner, 'n', losses, 'last', last)), '[]')
  from public.versus where loser = p_name or winner = p_name
$$;

-- Soma uma derrota. A mesma dupla em menos de 30 s é a mesma partida mandada de novo.
create function public.versus_add(p_loser text, p_winner text, p_row jsonb) returns void
language sql set search_path = '' as $$
  insert into public.versus as v (loser, winner, losses, last) values (p_loser, p_winner, 1, jsonb_build_array(p_row))
  on conflict (loser, winner) do update set losses = v.losses + 1,
    last = jsonb_path_query_array(jsonb_build_array(p_row) || v.last, '$[0 to 19]')
  where coalesce((p_row ->> 'at')::bigint - (v.last -> 0 ->> 'at')::bigint >= 30000, true)
$$;

create function public.card_fixes_get() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', card, 'f', feat, 'at', public.to_ms(taught_at)) order by id desc), '[]') from public.card_fixes
$$;

create function public.card_fix_add(p_card text, p_feat text) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.card_fixes where feat = p_feat;
  insert into public.card_fixes (card, feat, taught_at) values (p_card, p_feat, now()) on conflict (feat) do nothing;
  delete from public.card_fixes where card = p_card
    and id not in (select id from public.card_fixes where card = p_card order by id desc limit 4);
  delete from public.card_fixes where id not in (select id from public.card_fixes order by id desc limit 1000);
end $$;

-- ---------------------------------------------------------------- cópia do KV (uma vez só, depois da primeira)

create function public.import2_guard() returns void
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.app_state where key = 'live') then raise exception 'Falta a primeira parte da cópia.'; end if;
  if exists (select 1 from public.app_state where key = 'live2') then raise exception 'O site já usa este banco. A cópia não pode rodar de novo.'; end if;
end $$;

create function public.import2_reset() returns void
language plpgsql set search_path = '' as $$
begin
  perform public.import2_guard();
  delete from public.goals where true;
  delete from public.collections where true;
  delete from public.versus where true;
  delete from public.card_fixes where true;
end $$;

-- p_rows: [{ user, data }]. Aqui e nas próximas, ignora contas que não existem mais.
create function public.import_goals(p_rows json) returns void
language plpgsql set search_path = '' as $$
begin
  perform public.import2_guard();
  perform public.goals_save(a.name, r -> 'data') from json_array_elements(p_rows) r join public.accounts a on a.name = r ->> 'user';
end $$;

create function public.import_collections(p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  perform public.import2_guard();
  perform public.collection_save(a.name, r -> 'data') from jsonb_array_elements(p_rows) r join public.accounts a on a.name = r ->> 'user';
end $$;

-- p_rows: [{ loser, winner, n, last }]
create function public.import_versus(p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  perform public.import2_guard();
  insert into public.versus (loser, winner, losses, last)
  select a.name, b.name, (r ->> 'n')::int, r -> 'last'
  from jsonb_array_elements(p_rows) r
  join public.accounts a on a.name = r ->> 'loser' join public.accounts b on b.name = r ->> 'winner'
  where a.name <> b.name
  on conflict (loser, winner) do update set losses = excluded.losses, last = excluded.last;
end $$;

-- p_rows: [{ id, f, at }], da mais nova para a mais velha.
create function public.import_card_fixes(p_rows jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  perform public.import2_guard();
  delete from public.card_fixes where true;
  insert into public.card_fixes (card, feat, taught_at)
  select value ->> 'id', value ->> 'f', public.from_ms((value ->> 'at')::bigint)
  from jsonb_array_elements(p_rows) with ordinality as t (value, ord) order by ord desc
  on conflict (feat) do nothing;
end $$;

-- Confere que nada ficou para trás e liga. Recebe o que existe no KV: contas com conquistas, contas com coleção,
-- placares ([perdedor, vencedor]) e o total de correções.
create function public.import2_finish(p_goals jsonb, p_collections jsonb, p_versus jsonb, p_fixes int) returns void
language plpgsql set search_path = '' as $$
declare
  missing int;
begin
  perform public.import2_guard();
  select (select count(*) from public.accounts a where p_goals ? a.name and not exists (select 1 from public.goals where account = a.name))
    + (select count(*) from public.accounts a where p_collections ? a.name and not exists (select 1 from public.collections where account = a.name))
    + (select count(*) from jsonb_array_elements(p_versus) p
        join public.accounts a on a.name = p ->> 0 join public.accounts b on b.name = p ->> 1
        where a.name <> b.name and not exists (select 1 from public.versus v where v.loser = a.name and v.winner = b.name))
    + greatest(0, p_fixes - (select count(*) from public.card_fixes))
  into missing;
  if missing > 0 then raise exception 'A cópia ficou incompleta: faltam % itens.', missing; end if;
  insert into public.app_state values ('live2', now()::text);
end $$;

create or replace function public.db_summary() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('live', exists (select 1 from public.app_state where key = 'live'),
    'live2', exists (select 1 from public.app_state where key = 'live2'),
    'accounts', (select count(*) from public.accounts), 'decks', (select count(*) from public.decks),
    'friendships', (select count(*) from public.friendships), 'feedback', (select count(*) from public.feedback),
    'goals', (select count(*) from public.goals), 'collections', (select count(*) from public.collections),
    'versus', (select count(*) from public.versus), 'fixes', (select count(*) from public.card_fixes))
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.goals, public.collections, public.versus, public.card_fixes from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.goals, public.collections, public.versus, public.card_fixes to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
