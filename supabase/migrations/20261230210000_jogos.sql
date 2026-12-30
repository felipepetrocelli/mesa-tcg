-- Vários jogos no app (One Piece, Pokémon, Magic, Yu-Gi-Oh!, Riftbound). Linha ou pedido sem jogo = One Piece.
-- Ranking, temporadas, campeões, ligas, agenda e correções da câmera ficam separados por jogo; meta e histórico por Líder se separam pelo código da carta.
-- O site que está no ar continua funcionando antes e depois desta migração: as funções aceitam as chamadas de antes, e parâmetro novo tem valor padrão.

-- ---------------------------------------------------------------- jogo de uma carta

-- As mesmas regras de shared/games.ts (o teste confere).
create function public.card_game(p_id text) returns text
language sql immutable set search_path = '' as $$
  select case when p_id like 'mtg:%' then 'magic' when p_id like 'ygo:%' then 'yugioh' when p_id like 'rift:%' then 'riftbound'
    when p_id ~ '^[a-z]' then 'pokemon' else 'onepiece' end
$$;

-- Código sem a marca de arte alternativa (só One Piece tem); nulo se não for um código de carta.
create or replace function public.leader_code(p_id text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(substring(p_id from '^[A-Z0-9]{1,6}-\d{3}'),
    substring(p_id from '^(?:[a-z][a-z0-9]{1,11}-[A-Za-z0-9]{1,8}|(?:mtg|ygo|rift):[A-Za-z0-9.-]{1,32})$'))
$$;

-- { game } para juntar numa resposta; vazio no One Piece, para o app antigo receber o mesmo de sempre.
create function public.game_tag(p_game text) returns jsonb
language sql immutable set search_path = '' as $$ select case when p_game = 'onepiece' then '{}' else jsonb_build_object('game', p_game) end $$;

-- ---------------------------------------------------------------- tabelas

alter table public.matches add column game text not null default 'onepiece' check (game ~ '^[a-z]{1,16}$');
alter table public.leagues add column game text not null default 'onepiece' check (game ~ '^[a-z]{1,16}$');
alter table public.meetups add column game text not null default 'onepiece' check (game ~ '^[a-z]{1,16}$');

alter table public.season_stats add column game text not null default 'onepiece' check (game ~ '^[a-z]{1,16}$');
alter table public.season_stats drop constraint season_stats_pkey, add primary key (account, season, game);
drop index public.season_stats_season_points_idx;
create index on public.season_stats (game, season, points desc);

-- profiles: wins e losses contam todos os jogos; os pontos e a partida rápida são só do One Piece. Os dos outros jogos ficam aqui.
create table public.game_stats (
  account text not null references public.accounts on delete cascade,
  game text not null check (game ~ '^[a-z]{1,16}$' and game <> 'onepiece'),
  points int not null default 0 check (points >= 0),
  wins int not null default 0,
  losses int not null default 0,
  ranked_wins int not null default 0,
  ranked_losses int not null default 0,
  primary key (account, game)
);
create index on public.game_stats (game, points desc);
comment on table public.game_stats is 'Totais de cada jogador em cada jogo que não é One Piece (os do One Piece estão em profiles).';
alter table public.game_stats enable row level security;
comment on column public.profiles.points is 'Só One Piece, como ranked_wins e ranked_losses; wins e losses contam todos os jogos. Os outros jogos: game_stats.';

-- O meta só aceitava códigos do One Piece.
alter table public.leader_results drop constraint leader_results_winner_check, drop constraint leader_results_loser_check,
  add constraint leader_results_winner_check check (winner is not distinct from public.leader_code(winner)),
  add constraint leader_results_loser_check check (loser is not distinct from public.leader_code(loser));

-- ---------------------------------------------------------------- perfil, partidas e ranking

-- games = { jogo: pontos e partidas }, só com os jogos que não são One Piece.
create or replace function public.profile_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'user', p.account, 'points', p.points, 'wins', p.wins, 'losses', p.losses,
    'rankedWins', p.ranked_wins, 'rankedLosses', p.ranked_losses,
    'season', s.season, 'sPoints', s.points, 'sWins', s.wins, 'sLosses', s.losses,
    'leaders', (select jsonb_object_agg(l.leader, jsonb_build_object('w', l.wins, 'l', l.losses)) from public.leader_stats l where l.account = p.account),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('at', public.to_ms(m.played_at), 'won', m.won, 'quick', m.quick, 'opp', m.opp,
        'leader', m.leader, 'oppLeader', m.opp_leader, 'deck', m.deck, 'turns', m.turns, 'game', nullif(m.game, 'onepiece')) order by m.played_at desc, m.id desc)
      from (select * from public.matches where account = p.account order by played_at desc, id desc limit 30) m), '[]'),
    'games', (select jsonb_object_agg(g.game, jsonb_build_object('points', g.points, 'wins', g.wins, 'losses', g.losses,
        'rankedWins', g.ranked_wins, 'rankedLosses', g.ranked_losses,
        'season', x.season, 'sPoints', x.points, 'sWins', x.wins, 'sLosses', x.losses))
      from public.game_stats g
      left join lateral (select * from public.season_stats where account = g.account and game = g.game order by season desc limit 1) x on true
      where g.account = p.account)))
  from public.profiles p
  left join lateral (select * from public.season_stats where account = p.account and game = 'onepiece' order by season desc limit 1) s on true
  where p.account = p_name
$$;

-- p_match.game diz o jogo. Jogo sem ranking (NO_RANKING, em shared/games.ts) chega com quick e p_track_leader falsos: só conta no total e no histórico.
create or replace function public.match_record(p_name text, p_season text, p_match jsonb, p_track_leader boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  g text := coalesce(p_match ->> 'game', 'onepiece');
  op boolean := g = 'onepiece';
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
  values (p_name, case when op then greatest(0, delta) else 0 end, w, l, case when op then rw else 0 end, case when op then rl else 0 end)
  on conflict (account) do update set
    points = case when op then greatest(0, p.points + delta) else p.points end, wins = p.wins + w, losses = p.losses + l,
    ranked_wins = p.ranked_wins + excluded.ranked_wins, ranked_losses = p.ranked_losses + excluded.ranked_losses;
  if not op then
    insert into public.game_stats as t (account, game, points, wins, losses, ranked_wins, ranked_losses)
    values (p_name, g, greatest(0, delta), w, l, rw, rl)
    on conflict (account, game) do update set
      points = greatest(0, t.points + delta), wins = t.wins + w, losses = t.losses + l,
      ranked_wins = t.ranked_wins + rw, ranked_losses = t.ranked_losses + rl;
  end if;
  if op or quick then
    insert into public.season_stats as s (account, season, game, points, wins, losses)
    values (p_name, p_season, g, greatest(0, delta), rw, rl)
    on conflict (account, season, game) do update set
      points = greatest(0, s.points + delta), wins = s.wins + rw, losses = s.losses + rl;
  end if;
  if p_track_leader then
    insert into public.leader_stats as x (account, leader, wins, losses) values (p_name, p_match ->> 'leader', w, l)
    on conflict (account, leader) do update set wins = x.wins + w, losses = x.losses + l;
  end if;
  if p_track_leader and mine is not null and foe is not null then
    insert into public.leader_matchups as x (account, leader, opp_leader, wins, losses) values (p_name, mine, foe, w, l)
    on conflict (account, leader, opp_leader) do update set wins = x.wins + w, losses = x.losses + l;
  end if;
  insert into public.matches (account, played_at, won, quick, opp, leader, opp_leader, deck, turns, game)
  values (p_name, public.from_ms((p_match ->> 'at')::bigint), w = 1, quick, p_match ->> 'opp', p_match ->> 'leader',
    p_match ->> 'oppLeader', p_match ->> 'deck', round((p_match ->> 'turns')::numeric)::int, g);
  delete from public.matches where account = p_name
    and id not in (select id from public.matches where account = p_name order by played_at desc, id desc limit 30);
  return public.profile_get(p_name);
end $$;

-- Um parâmetro a mais cria outra função: tira a antiga para o banco não ficar em dúvida entre as duas.
drop function public.ranking_get(text);
-- Top 100 de uma temporada, ou geral quando p_season é nulo. Só entra quem jogou partida rápida.
create function public.ranking_get(p_season text, p_game text default 'onepiece') returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user', account, 'points', points, 'wins', wins, 'losses', losses)
    order by points desc, wins desc, losses, account), '[]')
  from (
    select * from (
      select account, points, wins, losses from public.season_stats where season = p_season and game = p_game
      union all
      select account, points, ranked_wins, ranked_losses from public.profiles where p_season is null and p_game = 'onepiece'
      union all
      select account, points, ranked_wins, ranked_losses from public.game_stats where p_season is null and game = p_game) q
    where wins + losses > 0
    order by points desc, wins desc, losses, account limit 100) t
$$;

drop function public.champions_get(text);
-- Top 3 de cada temporada que já acabou (as 36 mais novas).
create function public.champions_get(p_current text, p_game text default 'onepiece') returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('season', season, 'top', top) order by season desc), '[]')
  from (
    select season, jsonb_agg(jsonb_build_object('user', account, 'points', points, 'wins', wins, 'losses', losses) order by n) as top
    from (
      select *, row_number() over (partition by season order by points desc, wins desc, losses, account) as n
      from public.season_stats where game = p_game and season < p_current and wins + losses > 0) r
    where n <= 3 group by season order by season desc limit 36) t
$$;

-- Cópia antiga do KV (já feita): só acompanha a chave nova da tabela.
create or replace function public.import_season(p_season text, p_rows jsonb) returns int
language plpgsql set search_path = '' as $$
begin
  perform public.import_guard();
  insert into public.season_stats (account, season, points, wins, losses)
  select a.name, p_season, (r ->> 'points')::int, (r ->> 'wins')::int, (r ->> 'losses')::int
  from jsonb_array_elements(p_rows) r join public.accounts a on a.name = r ->> 'user'
  on conflict (account, season, game) do nothing;
  return jsonb_array_length(p_rows);
end $$;

-- ---------------------------------------------------------------- ligas: cada uma é de um jogo

drop function public.league_create(text, text, text, int, int, int);
create function public.league_create(p_code text, p_owner text, p_name text, p_weeks int, p_per_pair int, p_best_of int default 1, p_game text default 'onepiece') returns text
language plpgsql set search_path = '' as $$
declare
  problem text;
begin
  delete from public.leagues where ends_at < now() - interval '1 year';
  insert into public.leagues (code, name, ends_at, per_pair, best_of, game) values (p_code, p_name, now() + p_weeks * interval '7 days', p_per_pair, p_best_of, p_game)
  on conflict (code) do nothing;
  if not found then return ''; end if;
  problem := public.league_join(p_code, p_owner);
  if problem is not null then delete from public.leagues where code = p_code; end if;
  return problem;
end $$;

create or replace function public.league_get(p_code text, p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', l.code, 'name', l.name, 'owner', public.league_owner(l.code), 'created', public.to_ms(l.created_at),
    'ends', public.to_ms(l.ends_at), 'perPair', l.per_pair, 'bestOf', l.best_of,
    'members', (select jsonb_agg(account order by joined_at, account) from public.league_members where league = l.code),
    'pairs', (select coalesce(jsonb_agg(jsonb_build_array(loser, winner, n)), '[]')
      from (select loser, winner, count(*) as n from public.league_games where league = l.code group by loser, winner) p),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', public.to_ms(played_at), 'loser', loser, 'winner', winner,
        'leader', leader, 'oppLeader', opp_leader, 'turns', turns, 'manual', manual, 'loserWins', loser_wins) order by played_at desc, id desc), '[]')
      from (select * from public.league_games where league = l.code order by played_at desc, id desc limit 30) g)) || public.game_tag(l.game)
  from public.leagues l
  where l.code = p_code and exists (select 1 from public.league_members where league = l.code and account = p_name)
$$;

create or replace function public.league_list(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'name', l.name, 'ends', public.to_ms(l.ends_at),
    'members', (select count(*) from public.league_members where league = l.code)) || public.game_tag(l.game) order by l.ends_at > now() desc, l.ends_at desc), '[]')
  from public.leagues l join public.league_members m on m.league = l.code where m.account = p_name
$$;

-- Fim de partida (sem p_code): só nas ligas do jogo dela, em p_row.game. Marcada à mão na tela da liga (com p_code): o jogo é o da liga.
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
    where (code = p_code or (p_code is null and game = coalesce(p_row ->> 'game', 'onepiece'))) and ends_at > now()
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

-- ---------------------------------------------------------------- agenda

create or replace function public.meetup_json(m public.meetups, p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'with', case when m.host = p_name then m.guest else m.host end, 'mode', m.mode,
    'at', public.to_ms(m.starts_at), 'status', m.status, 'mine', m.asked_by = p_name) || public.game_tag(m.game)
$$;

drop function public.meetup_add(text, text, text, text, bigint);
create function public.meetup_add(p_id text, p_host text, p_guest text, p_mode text, p_at bigint, p_game text default 'onepiece') returns jsonb
language plpgsql set search_path = '' as $$
declare
  m public.meetups;
begin
  -- Pedidos ao mesmo tempo, da mesma pessoa ou da mesma dupla: um de cada vez.
  perform pg_advisory_xact_lock(hashtext('meetup:' || x)) from (select x from unnest(array[p_host, p_guest]) x order by x) s;
  if public.meetup_clash('', p_host, p_guest, public.from_ms(p_at)) then
    return jsonb_build_object('error', 'Vocês já têm uma partida marcada perto desse horário.');
  end if;
  if (select count(*) from public.meetups where host = p_host and starts_at > now()) >= 20 then
    return jsonb_build_object('error', 'Você já marcou 20 partidas. Desmarque alguma antes.');
  end if;
  insert into public.meetups (id, host, guest, mode, starts_at, asked_by, game) values (p_id, p_host, p_guest, p_mode, public.from_ms(p_at), p_host, p_game)
  on conflict (id) do nothing returning * into m;
  if m.id is null then return jsonb_build_object('error', ''); end if;
  return jsonb_build_object('meetup', public.meetup_json(m, p_host));
end $$;

create or replace function public.meetup_due() returns jsonb
language plpgsql set search_path = '' as $$
declare
  out jsonb;
begin
  delete from public.meetups where starts_at < now() - interval '1 day';
  with due as (
    select id, starts_at <= now() as start from public.meetups
    where status = 'accepted' and starts_at > now() - interval '30 minutes'
      and ((starts_at <= now() and not reminded_start) or (starts_at > now() and starts_at <= now() + interval '30 minutes' and not reminded_early))
    for update
  ), done as (
    update public.meetups m set reminded_early = true, reminded_start = due.start from due where m.id = due.id returning m as m, due.start as start
  )
  select jsonb_agg(jsonb_build_object('to', p.who, 'with', p.other, 'at', public.to_ms((m).starts_at), 'id', (m).id, 'start', start) || public.game_tag((m).game)) into out
  from done, lateral (values ((m).host, (m).guest, (m).host_in), ((m).guest, (m).host, (m).guest_in)) p (who, other, inside)
  -- Quem já abriu a sala não precisa de lembrete.
  where p.inside is null and not public.meetup_blocked(m);
  return coalesce(out, '[]');
end $$;

-- ---------------------------------------------------------------- correções da câmera: um teto por jogo

drop function public.card_fixes_get();
create function public.card_fixes_get(p_game text default 'onepiece') returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', card, 'f', feat, 'at', public.to_ms(taught_at)) order by id desc), '[]') from public.card_fixes where public.card_game(card) = p_game
$$;

create or replace function public.card_fix_add(p_card text, p_feat text) returns void
language plpgsql set search_path = '' as $$
begin
  delete from public.card_fixes where feat = p_feat;
  insert into public.card_fixes (card, feat, taught_at) values (p_card, p_feat, now()) on conflict (feat) do nothing;
  delete from public.card_fixes where card = p_card
    and id not in (select id from public.card_fixes where card = p_card order by id desc limit 4);
  delete from public.card_fixes where public.card_game(card) = public.card_game(p_card)
    and id not in (select id from public.card_fixes where public.card_game(card) = public.card_game(p_card) order by id desc limit 1000);
end $$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.game_stats from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.game_stats to service_role;
grant execute on all functions in schema public to service_role;
