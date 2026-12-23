-- Liga em que cada confronto é uma melhor de 3: conta a série, não cada jogo.
-- Só acrescenta: o site que está no ar chama league_create sem p_best_of e continua criando ligas de partida única.

alter table public.leagues add column best_of int not null default 1 check (best_of in (1, 3));
alter table public.league_games add column loser_wins int check (loser_wins in (0, 1));
comment on column public.leagues.best_of is '1 = cada partida conta; 3 = só conta melhor de 3 terminada.';
comment on column public.league_games.loser_wins is 'Melhor de 3: jogos que o perdedor da série venceu. Vazio na partida única.';

-- Um parâmetro a mais cria outra função: tira a antiga para o banco não ficar em dúvida entre as duas.
drop function public.league_create(text, text, text, int, int);
create function public.league_create(p_code text, p_owner text, p_name text, p_weeks int, p_per_pair int, p_best_of int default 1) returns text
language plpgsql set search_path = '' as $$
declare
  problem text;
begin
  delete from public.leagues where ends_at < now() - interval '1 year';
  insert into public.leagues (code, name, ends_at, per_pair, best_of) values (p_code, p_name, now() + p_weeks * interval '7 days', p_per_pair, p_best_of)
  on conflict (code) do nothing;
  if not found then return ''; end if;
  problem := public.league_join(p_code, p_owner);
  if problem is not null then delete from public.leagues where code = p_code; end if;
  return problem;
end $$;
revoke execute on function public.league_create(text, text, text, int, int, int) from public, anon, authenticated;
grant execute on function public.league_create(text, text, text, int, int, int) to service_role;

create or replace function public.league_get(p_code text, p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', l.code, 'name', l.name, 'owner', public.league_owner(l.code), 'created', public.to_ms(l.created_at),
    'ends', public.to_ms(l.ends_at), 'perPair', l.per_pair, 'bestOf', l.best_of,
    'members', (select jsonb_agg(account order by joined_at, account) from public.league_members where league = l.code),
    'pairs', (select coalesce(jsonb_agg(jsonb_build_array(loser, winner, n)), '[]')
      from (select loser, winner, count(*) as n from public.league_games where league = l.code group by loser, winner) p),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', public.to_ms(played_at), 'loser', loser, 'winner', winner,
        'leader', leader, 'oppLeader', opp_leader, 'turns', turns, 'manual', manual, 'loserWins', loser_wins) order by played_at desc, id desc), '[]')
      from (select * from public.league_games where league = l.code order by played_at desc, id desc limit 30) g))
  from public.leagues l
  where l.code = p_code and exists (select 1 from public.league_members where league = l.code and account = p_name)
$$;

-- p_row.bo3 = jogos que o perdedor venceu; só vem no fim de uma melhor de 3.
-- Liga de partida única conta todo jogo, inclusive os de uma série; liga melhor de 3 conta só a série terminada.
create or replace function public.league_loss(p_loser text, p_winner text, p_row jsonb, p_code text default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  l record;
  at_ timestamptz := public.from_ms((p_row ->> 'at')::bigint);
  bo3 int := (p_row ->> 'bo3')::int;
  out_ jsonb := '[]';
begin
  for l in
    select code, name, per_pair, best_of from public.leagues
    where (p_code is null or code = p_code) and ends_at > now()
      and exists (select 1 from public.league_members where league = code and account = p_loser)
      and exists (select 1 from public.league_members where league = code and account = p_winner)
    order by code for update
  loop
    continue when l.best_of = 3 and bo3 is null;
    continue when (select count(*) from public.league_games where league = l.code
      and ((loser = p_loser and winner = p_winner) or (loser = p_winner and winner = p_loser))) >= l.per_pair;
    -- Marcada à mão logo depois da partida no app (ou o contrário): é a mesma.
    continue when exists (select 1 from public.league_games g where g.league = l.code and g.loser = p_loser and g.winner = p_winner
      and abs(extract(epoch from g.played_at - at_)) < case when g.manual or p_code is not null then 600 else 30 end);
    insert into public.league_games (league, loser, winner, played_at, leader, opp_leader, turns, manual, loser_wins)
    values (l.code, p_loser, p_winner, at_, coalesce(p_row ->> 'leader', ''), coalesce(p_row ->> 'oppLeader', ''),
      coalesce((p_row ->> 'turns')::int, 0), p_code is not null, case when l.best_of = 3 then bo3 end);
    out_ := out_ || to_jsonb(l.name);
  end loop;
  return out_;
end $$;
