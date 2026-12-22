-- Playmat Live: dados permanentes dos jogadores.
--
-- Acesso: só o servidor (Worker da Cloudflare), com a chave secreta, e só pelas funções do fim deste arquivo.
-- As tabelas têm RLS ligado e nenhuma política: com a chave pública ninguém lê nem grava nada.
-- Apagar uma linha de "accounts" apaga tudo o que é da conta (on delete cascade).
-- O que é temporário (sessões, limites por hora, avisos, replays) continua no KV da Cloudflare.

-- ---------------------------------------------------------------- tabelas

create table public.accounts (
  name text primary key check (name ~ '^[a-z0-9._-]{3,24}$'),
  salt text not null,
  hash text not null,
  recovery text,
  created_at timestamptz not null default now(),
  feedback_seen_at timestamptz
);
comment on table public.accounts is 'Contas. hash = senha (PBKDF2); recovery = resumo do código de recuperação.';

create table public.social_identities (
  provider text not null,
  sub text not null,
  account text not null references public.accounts on delete cascade,
  primary key (provider, sub)
);
create index on public.social_identities (account);
comment on table public.social_identities is 'Redes sociais ligadas às contas (ex.: google).';

create table public.profiles (
  account text primary key references public.accounts on delete cascade,
  points int not null default 0 check (points >= 0),
  wins int not null default 0,
  losses int not null default 0,
  ranked_wins int not null default 0,
  ranked_losses int not null default 0
);
comment on table public.profiles is 'Totais de cada jogador. Só existe depois da primeira partida.';

create table public.season_stats (
  account text not null references public.accounts on delete cascade,
  season text not null check (season ~ '^\d{4}-\d{2}$'),
  points int not null default 0 check (points >= 0),
  wins int not null default 0,
  losses int not null default 0,
  primary key (account, season)
);
create index on public.season_stats (season, points desc);
comment on table public.season_stats is 'Partida rápida por mês (temporada). O ranking e os campeões saem daqui.';

create table public.leader_stats (
  account text not null references public.accounts on delete cascade,
  leader text not null,
  wins int not null default 0,
  losses int not null default 0,
  primary key (account, leader)
);
comment on table public.leader_stats is 'Vitórias e derrotas de cada jogador com cada Líder.';

create table public.matches (
  id bigint generated always as identity primary key,
  account text not null references public.accounts on delete cascade,
  played_at timestamptz not null,
  won boolean not null,
  quick boolean not null,
  opp text not null default '',
  leader text not null default '',
  opp_leader text not null default '',
  deck text not null default '',
  turns int not null default 0
);
create index on public.matches (account, played_at desc, id desc);
comment on table public.matches is 'Últimas 30 partidas online de cada jogador (prazo citado na política de privacidade).';

create table public.decks (
  account text not null references public.accounts on delete cascade,
  pos int not null,
  data json not null,
  name text generated always as (data ->> 'name') stored,
  leader text generated always as (data ->> 'leader') stored,
  is_public boolean generated always as (coalesce(data ->> 'public' = 'true', false)) stored,
  primary key (account, pos)
);
comment on table public.decks is 'Decks salvos, na ordem do app. data = deck como o app gravou (json, e não jsonb, para manter a ordem das cartas).';

create table public.deck_inbox (
  id text primary key,
  account text not null references public.accounts on delete cascade,
  sender text not null references public.accounts on delete cascade,
  sent_at timestamptz not null,
  deck json not null
);
create index on public.deck_inbox (account, sent_at desc);
create index on public.deck_inbox (sender);
comment on table public.deck_inbox is 'Decks recebidos de amigos (30 dias, até 30 por conta).';

create table public.friendships (
  account text not null references public.accounts on delete cascade,
  friend text not null references public.accounts on delete cascade,
  created_at timestamptz not null default now(),
  primary key (account, friend),
  check (account <> friend)
);
create index on public.friendships (friend);
comment on table public.friendships is 'Lista de amigos de cada conta.';

create table public.feedback (
  id text primary key,
  sent_at timestamptz not null,
  kind text not null check (kind in ('bug', 'ideia')),
  text text not null,
  contact text not null default '',
  info text not null default '',
  account text references public.accounts on delete set null,
  done boolean not null default false
);
create index on public.feedback (sent_at desc);
create index on public.feedback (account);
comment on table public.feedback is 'Bugs e sugestões dos jogadores.';

create table public.app_state (
  key text primary key,
  value text not null
);
comment on table public.app_state is 'Estado interno. live = o site já usa este banco (a cópia do KV fica proibida).';

alter table public.accounts enable row level security;
alter table public.social_identities enable row level security;
alter table public.profiles enable row level security;
alter table public.season_stats enable row level security;
alter table public.leader_stats enable row level security;
alter table public.matches enable row level security;
alter table public.decks enable row level security;
alter table public.deck_inbox enable row level security;
alter table public.friendships enable row level security;
alter table public.feedback enable row level security;
alter table public.app_state enable row level security;

-- ---------------------------------------------------------------- funções (a API do banco)
-- Horas entram e saem em milissegundos, como no resto do app.

create function public.to_ms(t timestamptz) returns bigint
language sql immutable set search_path = '' as $$ select round(extract(epoch from t) * 1000)::bigint $$;

create function public.from_ms(ms bigint) returns timestamptz
language sql immutable set search_path = '' as $$ select 'epoch'::timestamptz + ms * interval '1 millisecond' $$;

-- Contas

create function public.account_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'name', a.name, 'salt', a.salt, 'hash', a.hash, 'recovery', a.recovery, 'created', public.to_ms(a.created_at),
    'social', (select jsonb_object_agg(s.provider, s.sub) from public.social_identities s where s.account = a.name)))
  from public.accounts a where a.name = p_name
$$;

create function public.account_exists(p_name text) returns boolean
language sql stable set search_path = '' as $$ select exists (select 1 from public.accounts where name = p_name) $$;

-- Cria a conta e liga as redes sociais dela. Devolve false se o nome já existe.
create function public.account_create(p_user jsonb) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.accounts (name, salt, hash, recovery, created_at)
  values (p_user ->> 'name', p_user ->> 'salt', p_user ->> 'hash', p_user ->> 'recovery', public.from_ms((p_user ->> 'created')::bigint))
  on conflict (name) do nothing;
  if not found then return false; end if;
  insert into public.social_identities (provider, sub, account)
  select key, value, p_user ->> 'name' from jsonb_each_text(coalesce(p_user -> 'social', '{}'));
  return true;
end $$;

-- Troca senha e código de recuperação de uma conta que já existe.
create function public.account_update(p_user jsonb) returns void
language sql set search_path = '' as $$
  update public.accounts set salt = p_user ->> 'salt', hash = p_user ->> 'hash', recovery = p_user ->> 'recovery'
  where name = p_user ->> 'name'
$$;

-- Apaga a conta e tudo o que é dela. As mensagens de feedback ficam, sem dizer de quem são.
create function public.account_delete(p_name text) returns void
language plpgsql set search_path = '' as $$
begin
  update public.feedback set account = null, contact = '' where account = p_name;
  delete from public.accounts where name = p_name;
end $$;

create function public.social_account(p_provider text, p_sub text) returns text
language sql stable set search_path = '' as $$
  select account from public.social_identities where provider = p_provider and sub = p_sub
$$;

-- Perfil, partidas e ranking

create function public.profile_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'user', p.account, 'points', p.points, 'wins', p.wins, 'losses', p.losses,
    'rankedWins', p.ranked_wins, 'rankedLosses', p.ranked_losses,
    'season', s.season, 'sPoints', s.points, 'sWins', s.wins, 'sLosses', s.losses,
    'leaders', (select jsonb_object_agg(l.leader, jsonb_build_object('w', l.wins, 'l', l.losses)) from public.leader_stats l where l.account = p.account),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('at', public.to_ms(m.played_at), 'won', m.won, 'quick', m.quick, 'opp', m.opp,
        'leader', m.leader, 'oppLeader', m.opp_leader, 'deck', m.deck, 'turns', m.turns) order by m.played_at desc, m.id desc)
      from (select * from public.matches where account = p.account order by played_at desc, id desc limit 30) m), '[]')))
  from public.profiles p
  left join lateral (select * from public.season_stats where account = p.account order by season desc limit 1) s on true
  where p.account = p_name
$$;

-- Fim de partida: vitória na partida rápida +3, derrota -1, nunca abaixo de 0. Devolve o perfil atualizado.
create function public.match_record(p_name text, p_season text, p_match jsonb, p_track_leader boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  w int := case when (p_match ->> 'won')::boolean then 1 else 0 end;
  l int := 1 - w;
  quick boolean := (p_match ->> 'quick')::boolean;
  rw int := case when quick then w else 0 end;
  rl int := case when quick then l else 0 end;
  delta int := rw * 3 - rl;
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
  insert into public.matches (account, played_at, won, quick, opp, leader, opp_leader, deck, turns)
  values (p_name, public.from_ms((p_match ->> 'at')::bigint), w = 1, quick, p_match ->> 'opp', p_match ->> 'leader',
    p_match ->> 'oppLeader', p_match ->> 'deck', round((p_match ->> 'turns')::numeric)::int);
  delete from public.matches where account = p_name
    and id not in (select id from public.matches where account = p_name order by played_at desc, id desc limit 30);
  return public.profile_get(p_name);
end $$;

-- Top 100 de uma temporada, ou geral quando p_season é nulo. Só entra quem jogou partida rápida.
create function public.ranking_get(p_season text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user', account, 'points', points, 'wins', wins, 'losses', losses)
    order by points desc, wins desc, losses, account), '[]')
  from (
    select * from (
      select account, points, wins, losses from public.season_stats where season = p_season
      union all
      select account, points, ranked_wins, ranked_losses from public.profiles where p_season is null) q
    where wins + losses > 0
    order by points desc, wins desc, losses, account limit 100) t
$$;

-- Top 3 de cada temporada que já acabou (as 36 mais novas).
create function public.champions_get(p_current text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('season', season, 'top', top) order by season desc), '[]')
  from (
    select season, jsonb_agg(jsonb_build_object('user', account, 'points', points, 'wins', wins, 'losses', losses) order by n) as top
    from (
      select *, row_number() over (partition by season order by points desc, wins desc, losses, account) as n
      from public.season_stats where season < p_current and wins + losses > 0) r
    where n <= 3 group by season order by season desc limit 36) t
$$;

-- Decks

create function public.decks_get(p_name text) returns json
language sql stable set search_path = '' as $$
  select coalesce(json_agg(data order by pos), '[]') from public.decks where account = p_name
$$;

create function public.decks_save(p_name text, p_decks json) returns void
language plpgsql set search_path = '' as $$
begin
  -- Trava a conta: dois aparelhos salvando juntos entram um de cada vez.
  perform 1 from public.accounts where name = p_name for update;
  delete from public.decks where account = p_name;
  insert into public.decks (account, pos, data)
  select p_name, ord - 1, value from json_array_elements(p_decks) with ordinality as t (value, ord);
end $$;

create function public.inbox_get(p_name text) returns json
language sql stable set search_path = '' as $$
  select coalesce(json_agg(json_build_object('id', id, 'from', sender, 'at', public.to_ms(sent_at), 'deck', deck) order by sent_at desc), '[]')
  from (select * from public.deck_inbox where account = p_name and sent_at > now() - interval '30 days' order by sent_at desc limit 30) t
$$;

create function public.inbox_add(p_name text, p_item json) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.deck_inbox (id, account, sender, sent_at, deck)
  values (p_item ->> 'id', p_name, p_item ->> 'from', public.from_ms((p_item ->> 'at')::bigint), p_item -> 'deck');
  delete from public.deck_inbox where account = p_name
    and id not in (select id from public.deck_inbox where account = p_name order by sent_at desc limit 30);
end $$;

create function public.inbox_remove(p_name text, p_id text) returns void
language sql set search_path = '' as $$ delete from public.deck_inbox where account = p_name and id = p_id $$;

-- Amigos

create function public.friends_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(friend order by created_at, friend), '[]') from public.friendships where account = p_name
$$;

create function public.friend_add(p_name text, p_friend text) returns void
language sql set search_path = '' as $$
  insert into public.friendships (account, friend) values (p_name, p_friend) on conflict do nothing
$$;

create function public.friend_remove(p_name text, p_friend text) returns void
language sql set search_path = '' as $$ delete from public.friendships where account = p_name and friend = p_friend $$;

-- Amizade vale nos dois sentidos: basta um ter adicionado o outro.
create function public.are_friends(p_a text, p_b text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.friendships where (account = p_a and friend = p_b) or (account = p_b and friend = p_a))
$$;

-- Bugs e sugestões

create function public.feedback_list() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', public.to_ms(sent_at), 'kind', kind, 'text', text, 'contact', contact,
    'info', info, 'user', account, 'done', done) order by sent_at desc), '[]')
  from (select * from public.feedback order by sent_at desc limit 300) t
$$;

create function public.feedback_add(p_row jsonb) returns void
language sql set search_path = '' as $$
  insert into public.feedback (id, sent_at, kind, text, contact, info, account, done)
  values (p_row ->> 'id', public.from_ms((p_row ->> 'at')::bigint), p_row ->> 'kind', p_row ->> 'text', p_row ->> 'contact', p_row ->> 'info',
    (select name from public.accounts where name = p_row ->> 'user'), coalesce((p_row ->> 'done')::boolean, false))
  on conflict (id) do nothing
$$;

create function public.feedback_set_done(p_id text, p_done boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.feedback set done = p_done where id = p_id;
  return found;
end $$;

create function public.feedback_remove(p_id text) returns void
language sql set search_path = '' as $$ delete from public.feedback where id = p_id $$;

create function public.feedback_unread(p_name text) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.feedback
  where sent_at > coalesce((select feedback_seen_at from public.accounts where name = p_name), 'epoch')
$$;

create function public.feedback_mark_seen(p_name text) returns void
language sql set search_path = '' as $$ update public.accounts set feedback_seen_at = now() where name = p_name $$;

-- Rotina diária do servidor: apaga o que venceu. O acesso diário também conta como uso do projeto no plano gratuito.
create function public.daily_cleanup() returns void
language sql set search_path = '' as $$ delete from public.deck_inbox where sent_at < now() - interval '30 days' $$;

-- ---------------------------------------------------------------- cópia do KV (uma vez só)
-- Pode repetir quantas vezes for preciso ANTES de ligar. Depois de ligar, recusa: apagaria dados novos.

create function public.import_guard() returns void
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.app_state where key = 'live') then raise exception 'O site já usa este banco. A cópia não pode rodar de novo.'; end if;
end $$;

create function public.import_reset() returns void
language plpgsql set search_path = '' as $$
begin
  perform public.import_guard();
  delete from public.feedback where true;
  delete from public.accounts where true;
end $$;

-- p_rows: [{ user, profile, decks, feedbackSeen }]
create function public.import_accounts(p_rows json) returns int
language plpgsql set search_path = '' as $$
declare
  r json;
  p jsonb;
  who text;
  n int := 0;
begin
  perform public.import_guard();
  for r in select value from json_array_elements(p_rows) loop
    who := r -> 'user' ->> 'name';
    p := (r -> 'profile')::jsonb;
    if not public.account_create((r -> 'user')::jsonb) then raise exception 'Conta repetida na cópia: %', who; end if;
    if r ->> 'feedbackSeen' is not null then
      update public.accounts set feedback_seen_at = public.from_ms((r ->> 'feedbackSeen')::bigint) where name = who;
    end if;
    perform public.decks_save(who, coalesce(r -> 'decks', '[]'));
    if jsonb_typeof(p) = 'object' then
      insert into public.profiles values (who, (p ->> 'points')::int, (p ->> 'wins')::int, (p ->> 'losses')::int,
        coalesce((p ->> 'rankedWins')::int, 0), coalesce((p ->> 'rankedLosses')::int, 0));
      if p ->> 'season' is not null then
        insert into public.season_stats values (who, p ->> 'season', coalesce((p ->> 'sPoints')::int, 0),
          coalesce((p ->> 'sWins')::int, 0), coalesce((p ->> 'sLosses')::int, 0));
      end if;
      insert into public.leader_stats
      select who, key, coalesce((value ->> 'w')::int, 0), coalesce((value ->> 'l')::int, 0) from jsonb_each(coalesce(p -> 'leaders', '{}'));
      insert into public.matches (account, played_at, won, quick, opp, leader, opp_leader, deck, turns)
      select who, public.from_ms((value ->> 'at')::bigint), (value ->> 'won')::boolean, coalesce((value ->> 'quick')::boolean, false),
        coalesce(value ->> 'opp', ''), coalesce(value ->> 'leader', ''), coalesce(value ->> 'oppLeader', ''), coalesce(value ->> 'deck', ''),
        coalesce(round((value ->> 'turns')::numeric)::int, 0)
      from jsonb_array_elements(coalesce(p -> 'recent', '[]')) with ordinality as t (value, ord) order by ord desc;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- p_rows: [{ user, friends: [nome], inbox: [SharedDeck] }]. Roda depois de todas as contas; ignora quem não existe mais.
create function public.import_social(p_rows json) returns int
language plpgsql set search_path = '' as $$
begin
  perform public.import_guard();
  insert into public.friendships (account, friend, created_at)
  select a.name, b.name, now() + f.ord * interval '1 millisecond'
  from json_array_elements(p_rows) r
  cross join lateral json_array_elements_text(coalesce(r -> 'friends', '[]')) with ordinality as f (friend, ord)
  join public.accounts a on a.name = r ->> 'user'
  join public.accounts b on b.name = f.friend
  where a.name <> b.name
  on conflict do nothing;
  insert into public.deck_inbox (id, account, sender, sent_at, deck)
  select d ->> 'id', a.name, b.name, public.from_ms((d ->> 'at')::bigint), d -> 'deck'
  from json_array_elements(p_rows) r
  cross join lateral json_array_elements(coalesce(r -> 'inbox', '[]')) d
  join public.accounts a on a.name = r ->> 'user'
  join public.accounts b on b.name = d ->> 'from'
  on conflict do nothing;
  return json_array_length(p_rows);
end $$;

-- Ranking de uma temporada passada (o perfil só guarda a atual, que já entrou em import_accounts).
create function public.import_season(p_season text, p_rows jsonb) returns int
language plpgsql set search_path = '' as $$
begin
  perform public.import_guard();
  insert into public.season_stats (account, season, points, wins, losses)
  select a.name, p_season, (r ->> 'points')::int, (r ->> 'wins')::int, (r ->> 'losses')::int
  from jsonb_array_elements(p_rows) r join public.accounts a on a.name = r ->> 'user'
  on conflict (account, season) do nothing;
  return jsonb_array_length(p_rows);
end $$;

create function public.import_feedback(p_rows jsonb) returns int
language plpgsql set search_path = '' as $$
begin
  perform public.import_guard();
  perform public.feedback_add(value) from jsonb_array_elements(p_rows);
  return jsonb_array_length(p_rows);
end $$;

-- Confere o total de contas e liga este banco. Se faltar alguém, recusa.
create function public.import_finish(p_accounts int) returns void
language plpgsql set search_path = '' as $$
declare
  have int;
begin
  perform public.import_guard();
  select count(*) into have from public.accounts;
  if have <> p_accounts then raise exception 'A cópia ficou incompleta: % de % contas.', have, p_accounts; end if;
  insert into public.app_state values ('live', now()::text);
end $$;

create function public.db_summary() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('live', exists (select 1 from public.app_state where key = 'live'),
    'accounts', (select count(*) from public.accounts), 'decks', (select count(*) from public.decks),
    'friendships', (select count(*) from public.friendships), 'feedback', (select count(*) from public.feedback))
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
-- Tabelas e funções futuras também nascem fechadas para a chave pública.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;
