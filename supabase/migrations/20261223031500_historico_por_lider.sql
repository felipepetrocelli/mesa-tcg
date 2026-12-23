-- Histórico contra cada Líder: vitórias e derrotas de cada conta por par de Líderes (o meu e o do oponente).
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

create table public.leader_matchups (
  account text not null references public.accounts on delete cascade,
  leader text not null,
  opp_leader text not null,
  wins int not null default 0,
  losses int not null default 0,
  primary key (account, leader, opp_leader)
);
comment on table public.leader_matchups is 'Vitórias e derrotas de cada jogador com cada Líder contra cada Líder, nas partidas online. Só a própria conta vê.';
alter table public.leader_matchups enable row level security;
revoke all on public.leader_matchups from public, anon, authenticated;
grant select, insert, update, delete on public.leader_matchups to service_role;

-- Código do Líder sem a marca de arte alternativa (OP01-001_p1 é o mesmo Líder que OP01-001); nulo se não for um código.
create function public.leader_code(p_id text) returns text
language sql immutable set search_path = '' as $$ select substring(p_id from '^[A-Z0-9]{1,6}-\d{3}') $$;

-- Começa com o que ainda está guardado: as últimas 30 partidas de cada conta.
insert into public.leader_matchups (account, leader, opp_leader, wins, losses)
select account, public.leader_code(leader), public.leader_code(opp_leader), count(*) filter (where won), count(*) filter (where not won)
from public.matches
where public.leader_code(leader) is not null and public.leader_code(opp_leader) is not null
group by 1, 2, 3;

-- Igual à função de antes, mais a soma por par de Líderes.
create or replace function public.match_record(p_name text, p_season text, p_match jsonb, p_track_leader boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  w int := case when (p_match ->> 'won')::boolean then 1 else 0 end;
  l int := 1 - w;
  quick boolean := (p_match ->> 'quick')::boolean;
  rw int := case when quick then w else 0 end;
  rl int := case when quick then l else 0 end;
  delta int := rw * 3 - rl;
  mine text := public.leader_code(p_match ->> 'leader');
  foe text := public.leader_code(p_match ->> 'oppLeader');
begin
  insert into public.profiles as p (account, points, wins, losses, ranked_wins, ranked_losses)
  values (p_name, greatest(0, delta), w, l, rw, rl)
  on conflict (account) do update set
    points = greatest(0, p.points + delta), wins = p.wins + w, losses = p.losses + l,
    ranked_wins = p.ranked_wins + rw, ranked_losses = p.ranked_losses + rl;
  insert into public.season_stats as s (account, season, points, wins, losses)
  values (p_name, p_season, greatest(0, delta), rw, rl)
  on conflict (account, season) do update set
    points = greatest(0, s.points + delta), wins = s.wins + rw, losses = s.losses + rl;
  if p_track_leader then
    insert into public.leader_stats as x (account, leader, wins, losses) values (p_name, p_match ->> 'leader', w, l)
    on conflict (account, leader) do update set wins = x.wins + w, losses = x.losses + l;
  end if;
  if mine is not null and foe is not null then
    insert into public.leader_matchups as x (account, leader, opp_leader, wins, losses) values (p_name, mine, foe, w, l)
    on conflict (account, leader, opp_leader) do update set wins = x.wins + w, losses = x.losses + l;
  end if;
  insert into public.matches (account, played_at, won, quick, opp, leader, opp_leader, deck, turns)
  values (p_name, public.from_ms((p_match ->> 'at')::bigint), w = 1, quick, p_match ->> 'opp', p_match ->> 'leader',
    p_match ->> 'oppLeader', p_match ->> 'deck', round((p_match ->> 'turns')::numeric)::int);
  delete from public.matches where account = p_name
    and id not in (select id from public.matches where account = p_name order by played_at desc, id desc limit 30);
  return public.profile_get(p_name);
end $$;

-- Devolve [meu Líder, Líder do oponente, vitórias, derrotas].
create function public.matchups_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_array(leader, opp_leader, wins, losses) order by wins + losses desc, leader, opp_leader), '[]')
  from public.leader_matchups where account = p_name
$$;

revoke execute on function public.leader_code(text), public.matchups_get(text) from public, anon, authenticated;
grant execute on function public.leader_code(text), public.matchups_get(text) to service_role;
