-- Ligas entre amigos: um grupo com tabela própria, que dura semanas.
-- Só acrescenta: o site que está no ar continua funcionando antes, durante e depois desta migração.

-- ---------------------------------------------------------------- tabelas

create table public.leagues (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  name text not null check (length(name) between 1 and 40),
  created_at timestamptz not null default now(),
  ends_at timestamptz not null,
  per_pair int not null check (per_pair between 1 and 10)
);
create index on public.leagues (ends_at);
comment on table public.leagues is 'Ligas entre amigos. per_pair = quantas partidas de cada dupla contam. Somem 1 ano depois do fim.';

create table public.league_members (
  league text not null references public.leagues on delete cascade,
  account text not null references public.accounts on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  primary key (league, account)
);
create index on public.league_members (account);
comment on table public.league_members is 'Quem está em cada liga. O participante mais antigo é quem cuida dela: se ele sai, passa para o próximo.';

create table public.league_games (
  id bigint generated always as identity primary key,
  league text not null,
  loser text not null,
  winner text not null,
  played_at timestamptz not null,
  leader text not null default '',
  opp_leader text not null default '',
  turns int not null default 0,
  manual boolean not null,
  check (loser <> winner),
  foreign key (league, loser) references public.league_members on delete cascade,
  foreign key (league, winner) references public.league_members on delete cascade
);
create index on public.league_games (league, loser, winner, played_at desc);
create index on public.league_games (league, winner);
comment on table public.league_games is 'Partidas que contam na liga. Só quem perdeu registra. leader = Líder de quem perdeu; manual = marcada na tela da liga, sem partida no app.';

alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.league_games enable row level security;

-- Liga sem ninguém é apagada (o último saiu ou apagou a conta).
create function public.league_drop_empty() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.leagues l where l.code = old.league
    and not exists (select 1 from public.league_members where league = l.code);
  return null;
end $$;
create trigger league_drop_empty after delete on public.league_members
  for each row execute function public.league_drop_empty();

-- ---------------------------------------------------------------- funções

create function public.league_owner(p_code text) returns text
language sql stable set search_path = '' as $$
  select account from public.league_members where league = p_code order by joined_at, account limit 1
$$;

-- Entra na liga. Trava a linha da liga para o limite de participantes valer com pedidos ao mesmo tempo.
-- Devolve null se deu certo, ou a mensagem para o jogador.
create function public.league_join(p_code text, p_name text) returns text
language plpgsql set search_path = '' as $$
declare
  ends timestamptz;
begin
  select ends_at into ends from public.leagues where code = p_code for update;
  if ends is null then return 'Não achei essa liga. Confira o código.'; end if;
  if exists (select 1 from public.league_members where league = p_code and account = p_name) then return null; end if;
  if ends <= now() then return 'Essa liga já terminou.'; end if;
  if (select count(*) from public.league_members where league = p_code) >= 20 then return 'Liga cheia (20 participantes).'; end if;
  if (select count(*) from public.league_members m join public.leagues l on l.code = m.league where m.account = p_name and l.ends_at > now()) >= 10 then
    return 'Você já está em 10 ligas. Saia de uma para entrar em outra.';
  end if;
  insert into public.league_members (league, account) values (p_code, p_name);
  return null;
end $$;

-- Cria a liga com quem criou já dentro. Devolve null se deu certo, '' se o código já existe, ou a mensagem para o jogador.
create function public.league_create(p_code text, p_owner text, p_name text, p_weeks int, p_per_pair int) returns text
language plpgsql set search_path = '' as $$
declare
  problem text;
begin
  delete from public.leagues where ends_at < now() - interval '1 year';
  insert into public.leagues (code, name, ends_at, per_pair) values (p_code, p_name, now() + p_weeks * interval '7 days', p_per_pair)
  on conflict (code) do nothing;
  if not found then return ''; end if;
  problem := public.league_join(p_code, p_owner);
  if problem is not null then delete from public.leagues where code = p_code; end if;
  return problem;
end $$;

-- Tudo o que a tela mostra; null se a liga não existe ou se a conta não participa.
-- pairs = [perdedor, vencedor, partidas]; games = as 30 mais novas.
create function public.league_get(p_code text, p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', l.code, 'name', l.name, 'owner', public.league_owner(l.code), 'created', public.to_ms(l.created_at),
    'ends', public.to_ms(l.ends_at), 'perPair', l.per_pair,
    'members', (select jsonb_agg(account order by joined_at, account) from public.league_members where league = l.code),
    'pairs', (select coalesce(jsonb_agg(jsonb_build_array(loser, winner, n)), '[]')
      from (select loser, winner, count(*) as n from public.league_games where league = l.code group by loser, winner) p),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', public.to_ms(played_at), 'loser', loser, 'winner', winner,
        'leader', leader, 'oppLeader', opp_leader, 'turns', turns, 'manual', manual) order by played_at desc, id desc), '[]')
      from (select * from public.league_games where league = l.code order by played_at desc, id desc limit 30) g))
  from public.leagues l
  where l.code = p_code and exists (select 1 from public.league_members where league = l.code and account = p_name)
$$;

-- Ligas da conta: as em andamento primeiro.
create function public.league_list(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', l.code, 'name', l.name, 'ends', public.to_ms(l.ends_at),
    'members', (select count(*) from public.league_members where league = l.code)) order by l.ends_at > now() desc, l.ends_at desc), '[]')
  from public.leagues l join public.league_members m on m.league = l.code where m.account = p_name
$$;

-- Registra uma derrota. Sem p_code: em todas as ligas em andamento da dupla (fim de partida no app).
-- Com p_code: só naquela, marcada à mão. Passou do limite da dupla ou é a mesma partida de novo: não conta.
-- Devolve os nomes das ligas em que contou.
create function public.league_loss(p_loser text, p_winner text, p_row jsonb, p_code text default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  l record;
  at_ timestamptz := public.from_ms((p_row ->> 'at')::bigint);
  out_ jsonb := '[]';
begin
  for l in
    select code, name, per_pair from public.leagues
    where (p_code is null or code = p_code) and ends_at > now()
      and exists (select 1 from public.league_members where league = code and account = p_loser)
      and exists (select 1 from public.league_members where league = code and account = p_winner)
    order by code for update
  loop
    continue when (select count(*) from public.league_games where league = l.code
      and ((loser = p_loser and winner = p_winner) or (loser = p_winner and winner = p_loser))) >= l.per_pair;
    -- Marcada à mão logo depois da partida no app (ou o contrário): é a mesma.
    continue when exists (select 1 from public.league_games g where g.league = l.code and g.loser = p_loser and g.winner = p_winner
      and g.played_at > at_ - case when g.manual or p_code is not null then interval '10 minutes' else interval '30 seconds' end);
    insert into public.league_games (league, loser, winner, played_at, leader, opp_leader, turns, manual)
    values (l.code, p_loser, p_winner, at_, coalesce(p_row ->> 'leader', ''), coalesce(p_row ->> 'oppLeader', ''),
      coalesce((p_row ->> 'turns')::int, 0), p_code is not null);
    out_ := out_ || to_jsonb(l.name);
  end loop;
  return out_;
end $$;

-- Sai da liga (ou quem cuida tira alguém). As partidas da pessoa saem da tabela junto.
create function public.league_leave(p_code text, p_by text, p_name text) returns boolean
language plpgsql set search_path = '' as $$
begin
  if p_by <> p_name and public.league_owner(p_code) is distinct from p_by then return false; end if;
  delete from public.league_members where league = p_code and account = p_name;
  return found;
end $$;

-- Tira uma partida registrada por engano: quem cuida da liga ou quem venceu (só perde a própria vitória).
create function public.league_game_remove(p_code text, p_by text, p_id bigint) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.league_games where id = p_id and league = p_code and (winner = p_by or public.league_owner(p_code) = p_by);
  return found;
end $$;

create function public.league_delete(p_code text, p_by text) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.leagues where code = p_code and public.league_owner(p_code) = p_by;
  return found;
end $$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.leagues, public.league_members, public.league_games from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.leagues, public.league_members, public.league_games to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
