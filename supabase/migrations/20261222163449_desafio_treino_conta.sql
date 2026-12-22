-- Desafio do dia (progresso e ranking) e treino de confronto na conta.
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

-- ---------------------------------------------------------------- tabelas

create table public.daily_plays (
  account text not null references public.accounts on delete cascade,
  puzzle int not null check (puzzle > 0),
  tries int not null default 0,
  hint boolean not null default false,
  seen boolean not null default false,
  live boolean not null default false,
  ranked boolean not null default false,
  solved_at timestamptz,
  primary key (account, puzzle)
);
create index on public.daily_plays (puzzle) where ranked;
comment on table public.daily_plays is 'Desafio do dia, uma linha por conta e desafio. live = há uma tentativa começada no servidor; ranked = resolvido com ela, sem ver a solução.';
alter table public.daily_plays enable row level security;

create table public.training_games (
  account text not null references public.accounts on delete cascade,
  id text not null,
  played_at bigint not null,
  game jsonb not null,
  primary key (account, id)
);
comment on table public.training_games is 'Partidas do "Treinar um confronto": as 2000 mais novas por conta. game = decks, líderes, nível, resultado.';
alter table public.training_games enable row level security;

-- ---------------------------------------------------------------- desafio do dia

create function public.daily_get(p_name text, p_n int) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('n', p_n,
    'play', (select jsonb_build_object('tries', tries, 'hint', hint, 'seen', seen, 'solved', solved_at is not null, 'ranked', ranked)
      from public.daily_plays where account = p_name and puzzle = p_n),
    'days', (select coalesce(jsonb_agg(puzzle order by puzzle), '[]') from public.daily_plays where account = p_name and solved_at is not null))
$$;

-- Junta o que o navegador tem (jogado sem conta ou sem internet). Nada que entra por aqui vale ranking.
create function public.daily_sync(p_name text, p_n int, p_play jsonb, p_days jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if p_play is not null and p_play <> 'null' then
    insert into public.daily_plays as d (account, puzzle, tries, hint, seen)
    values (p_name, p_n, (p_play ->> 'tries')::int, (p_play ->> 'hint')::boolean, (p_play ->> 'seen')::boolean)
    on conflict (account, puzzle) do update set tries = greatest(d.tries, excluded.tries), hint = d.hint or excluded.hint, seen = d.seen or excluded.seen
    where d.solved_at is null;
  end if;
  insert into public.daily_plays as d (account, puzzle, tries, solved_at)
  select p_name, n::int, 1, now() from jsonb_array_elements_text(p_days) n
  on conflict (account, puzzle) do update set solved_at = now(), live = false where d.solved_at is null;
  return public.daily_get(p_name, p_n);
end $$;

-- p_tries: tentativas que o navegador já contou. O servidor nunca diminui a conta dele.
create function public.daily_event(p_name text, p_n int, p_kind text, p_tries int) returns jsonb
language plpgsql set search_path = '' as $$
begin
  insert into public.daily_plays (account, puzzle) values (p_name, p_n) on conflict do nothing;
  update public.daily_plays set
    tries = greatest(tries + (p_kind = 'start')::int, p_tries),
    hint = hint or p_kind = 'hint',
    seen = seen or p_kind = 'seen',
    live = p_kind = 'start' or (live and p_kind = 'hint'),
    ranked = p_kind = 'solved' and live and not seen,
    solved_at = case when p_kind = 'solved' and not seen then now() end
  where account = p_name and puzzle = p_n and solved_at is null;
  return public.daily_get(p_name, p_n);
end $$;

-- Sem dica vem antes; depois, menos tentativas. Empatados dividem a posição. p_name nulo: visitante.
create function public.daily_rank(p_n int, p_name text, p_friends boolean) returns jsonb
language sql stable set search_path = '' as $$
  with r as (
    select account, tries, hint, solved_at, rank() over (order by hint, tries) as pos
    from public.daily_plays d
    where puzzle = p_n and ranked and (not p_friends or account = p_name or exists (
      select 1 from public.friendships f where (f.account = p_name and f.friend = d.account) or (f.friend = p_name and f.account = d.account)))
  ), j as (
    select account, pos, solved_at, jsonb_build_object('user', account, 'pos', pos, 'tries', tries, 'hint', hint) as line from r
  )
  select jsonb_build_object('n', p_n, 'total', (select count(*) from r),
    'list', (select coalesce(jsonb_agg(line order by pos, solved_at), '[]') from (select * from j order by pos, solved_at limit 50) t),
    'me', (select line from j where account = p_name))
$$;

-- ---------------------------------------------------------------- treino de confronto

create function public.training_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(game || jsonb_build_object('id', id, 'at', played_at) order by played_at desc), '[]') from public.training_games where account = p_name
$$;

create function public.training_add(p_name text, p_rows jsonb) returns void
language sql set search_path = '' as $$
  insert into public.training_games (account, id, played_at, game)
  select p_name, r ->> 'id', (r ->> 'at')::bigint, r - 'id' - 'at' from jsonb_array_elements(p_rows) r
  on conflict do nothing;
  delete from public.training_games where account = p_name
    and id in (select id from public.training_games where account = p_name order by played_at desc offset 2000);
$$;

-- p_ids nulo: todas.
create function public.training_remove(p_name text, p_ids jsonb) returns void
language sql set search_path = '' as $$
  delete from public.training_games where account = p_name and (p_ids is null or p_ids = 'null' or p_ids ? id)
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.daily_plays, public.training_games from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.daily_plays, public.training_games to service_role;
grant execute on all functions in schema public to service_role;
