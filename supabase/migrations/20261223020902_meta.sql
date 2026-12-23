-- Meta do app: quantas vezes cada Líder venceu cada outro, por dia. Sem conta e sem nome: só a soma.
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

create table public.leader_results (
  day date not null,
  winner text not null check (winner ~ '^[A-Z0-9]{1,6}-\d{3}$'),
  loser text not null check (loser ~ '^[A-Z0-9]{1,6}-\d{3}$'),
  games int not null default 1 check (games > 0),
  primary key (day, winner, loser)
);
comment on table public.leader_results is 'Meta do app: partidas online entre duas contas, somadas por dia (em Brasília) e par de Líderes. Quem registra é quem perdeu; não guarda quem jogou.';
alter table public.leader_results enable row level security;

-- p_rival: conta de quem venceu, só para conferir que ela existe. Não fica guardada.
create function public.meta_add(p_rival text, p_day date, p_winner text, p_loser text) returns void
language sql set search_path = '' as $$
  insert into public.leader_results as r (day, winner, loser)
  select p_day, p_winner, p_loser where exists (select 1 from public.accounts where name = p_rival)
  on conflict (day, winner, loser) do update set games = r.games + 1
$$;

-- p_since nulo: desde o começo. Devolve [Líder que venceu, Líder que perdeu, partidas].
create function public.meta_get(p_since date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(winner, loser, n) order by n desc, winner, loser), '[]')
  from (select winner, loser, sum(games)::int as n from public.leader_results where p_since is null or day >= p_since group by winner, loser) t
$$;

revoke all on public.leader_results from public, anon, authenticated;
revoke execute on function public.meta_add(text, date, text, text), public.meta_get(date) from public, anon, authenticated;
grant select, insert, update, delete on public.leader_results to service_role;
grant execute on function public.meta_add(text, date, text, text), public.meta_get(date) to service_role;
