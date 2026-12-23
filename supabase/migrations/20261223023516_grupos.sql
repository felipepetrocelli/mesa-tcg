-- Grupos e lojas: página própria com membros, ranking do mês e torneios.
-- Só acrescenta: o site que está no ar continua funcionando antes, durante e depois desta migração.

-- ---------------------------------------------------------------- tabelas

create table public.groups (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  kind text not null check (kind in ('grupo', 'loja')),
  name text not null check (length(name) between 1 and 40),
  about text not null default '' check (length(about) <= 400),
  place text not null default '' check (length(place) <= 80),
  link text not null default '' check (link = '' or (link like 'https://%' and length(link) <= 200)),
  created_at timestamptz not null default now()
);
comment on table public.groups is 'Grupos de amigos e lojas. Quem tem o código vê o nome, a descrição e o número de membros; o resto é só para membros.';

create table public.group_members (
  grp text not null references public.groups on delete cascade,
  account text not null references public.accounts on delete cascade,
  role text not null default 'membro' check (role in ('ajudante', 'membro', 'fora')),
  joined_at timestamptz not null default clock_timestamp(),
  staff_since timestamptz,
  primary key (grp, account),
  check ((role = 'ajudante') = (staff_since is not null))
);
create index on public.group_members (account);
comment on table public.group_members is 'Membros. Dono = quem é ajudante há mais tempo, por staff_since (sem ajudante, o membro mais antigo). fora = tirado por quem cuida: não volta pelo código.';

create table public.group_games (
  id bigint generated always as identity primary key,
  grp text not null,
  loser text not null,
  winner text not null,
  played_at timestamptz not null,
  season text not null,
  leader text not null default '',
  opp_leader text not null default '',
  turns int not null default 0,
  manual boolean not null,
  check (loser <> winner),
  foreign key (grp, loser) references public.group_members on delete cascade,
  foreign key (grp, winner) references public.group_members on delete cascade
);
create index on public.group_games (grp, season, loser, winner);
create index on public.group_games (grp, loser);
create index on public.group_games (grp, winner);
create index on public.group_games (grp, played_at desc);
create index on public.group_games (played_at);
comment on table public.group_games is 'Partidas que contam no ranking do grupo, por 1 ano. Só quem perdeu registra. season = mês em Brasília (AAAA-MM).';

create table public.group_tourneys (
  code text primary key check (code ~ '^[A-Z0-9]{5}$'),
  grp text not null references public.groups on delete cascade,
  name text not null check (length(name) <= 40),
  by_account text references public.accounts on delete set null,
  created_at timestamptz not null default now(),
  starts_at timestamptz
);
create index on public.group_tourneys (grp, created_at desc);
create index on public.group_tourneys (by_account);
comment on table public.group_tourneys is 'Torneios marcados no grupo. As rodadas e os resultados ficam no Durable Object do torneio.';

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_games enable row level security;
alter table public.group_tourneys enable row level security;

-- Grupo sem ninguém é apagado (o último saiu ou apagou a conta).
create function public.group_drop_empty() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.groups g where g.code = old.grp
    and not exists (select 1 from public.group_members where grp = g.code and role <> 'fora');
  return null;
end $$;
create trigger group_drop_empty after delete on public.group_members
  for each row execute function public.group_drop_empty();

-- ---------------------------------------------------------------- funções

create function public.group_owner(p_code text) returns text
language sql stable set search_path = '' as $$
  select account from public.group_members where grp = p_code and role <> 'fora' order by staff_since nulls last, joined_at, account limit 1
$$;

-- dono, ajudante, membro, fora ou null.
create function public.group_role(p_code text, p_name text) returns text
language sql stable set search_path = '' as $$
  select case when public.group_owner(p_code) = p_name then 'dono' else (select role from public.group_members where grp = p_code and account = p_name) end
$$;

-- Trava a linha do grupo para o limite de membros valer com pedidos ao mesmo tempo.
-- Devolve null se deu certo, ou a mensagem para o jogador.
create function public.group_join(p_code text, p_name text) returns text
language plpgsql set search_path = '' as $$
declare
  cur text;
begin
  perform 1 from public.groups where code = p_code for update;
  if not found then return 'Não achei esse grupo. Confira o código.'; end if;
  select role into cur from public.group_members where grp = p_code and account = p_name;
  if cur = 'fora' then return 'Você foi tirado deste grupo. Só quem cuida dele pode deixar você voltar.'; end if;
  if cur is not null then return null; end if;
  if (select count(*) from public.group_members where grp = p_code and role <> 'fora') >= 200 then return 'Grupo cheio (200 membros).'; end if;
  if (select count(*) from public.group_members where account = p_name and role <> 'fora') >= 10 then
    return 'Você já está em 10 grupos. Saia de um para entrar em outro.';
  end if;
  insert into public.group_members (grp, account) values (p_code, p_name);
  return null;
end $$;

-- Cria o grupo com quem criou já dentro. Devolve null se deu certo, '' se o código já existe, ou a mensagem para o jogador.
create function public.group_create(p_code text, p_owner text, p_info jsonb) returns text
language plpgsql set search_path = '' as $$
declare
  problem text;
begin
  insert into public.groups (code, kind, name, about, place, link)
  values (p_code, p_info ->> 'kind', p_info ->> 'name', p_info ->> 'about', p_info ->> 'place', p_info ->> 'link')
  on conflict (code) do nothing;
  if not found then return ''; end if;
  problem := public.group_join(p_code, p_owner);
  if problem is not null then
    delete from public.groups where code = p_code;
  else
    update public.group_members set role = 'ajudante', staff_since = clock_timestamp() where grp = p_code and account = p_owner;
  end if;
  return problem;
end $$;

create function public.group_save(p_code text, p_by text, p_info jsonb) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.groups set kind = p_info ->> 'kind', name = p_info ->> 'name', about = p_info ->> 'about', place = p_info ->> 'place', link = p_info ->> 'link'
  where code = p_code and public.group_role(p_code, p_by) in ('dono', 'ajudante');
  return found;
end $$;

-- A página do grupo; null se não existe. Quem não é membro (ou não tem conta) recebe só a apresentação, com inside = null.
create function public.group_get(p_code text, p_name text, p_season text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  g public.groups;
  me text := public.group_role(p_code, p_name);
  card jsonb;
begin
  select * into g from public.groups where code = p_code;
  if g.code is null then return null; end if;
  card := jsonb_build_object('code', g.code, 'kind', g.kind, 'name', g.name, 'about', g.about, 'place', g.place, 'link', g.link, 'me', me,
    'members', (select count(*) from public.group_members where grp = p_code and role <> 'fora'), 'inside', null);
  if me is null or me = 'fora' then return card; end if;
  return card || jsonb_build_object('inside', jsonb_build_object(
    'people', (select jsonb_agg(jsonb_build_object('user', account, 'role', case when account = o.owner then 'dono' else role end)
        order by account = o.owner desc, role, joined_at, account)
      from public.group_members, (select public.group_owner(p_code) as owner) o where grp = p_code and role <> 'fora'),
    'out', case when me in ('dono', 'ajudante') then
      (select coalesce(jsonb_agg(account order by account), '[]') from public.group_members where grp = p_code and role = 'fora') else '[]' end,
    'season', p_season,
    'seasons', (select coalesce(jsonb_agg(season order by season desc), '[]') from (select distinct season from public.group_games where grp = p_code) s),
    'pairs', (select coalesce(jsonb_agg(jsonb_build_array(loser, winner, n)), '[]')
      from (select loser, winner, count(*) as n from public.group_games where grp = p_code and (p_season = 'all' or season = p_season) group by loser, winner) p),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', public.to_ms(played_at), 'loser', loser, 'winner', winner,
        'leader', leader, 'oppLeader', opp_leader, 'turns', turns, 'manual', manual) order by played_at desc, id desc), '[]')
      from (select * from public.group_games where grp = p_code and (p_season = 'all' or season = p_season) order by played_at desc, id desc limit 20) x),
    'tourneys', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'by', by_account, 'created', public.to_ms(created_at),
        'starts', public.to_ms(starts_at)) order by created_at desc), '[]')
      from (select * from public.group_tourneys where grp = p_code order by created_at desc limit 10) t)));
end $$;

create function public.group_list(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'kind', g.kind, 'name', g.name,
    'members', (select count(*) from public.group_members where grp = g.code and role <> 'fora')) order by m.joined_at desc), '[]')
  from public.groups g join public.group_members m on m.grp = g.code where m.account = p_name and m.role <> 'fora'
$$;

-- Registra uma derrota. Sem p_code: em todos os grupos da dupla (fim de partida no app). Com p_code: só naquele, marcada à mão.
-- Passou de 10 partidas da dupla no mês ou é a mesma partida de novo: não conta. Devolve os nomes dos grupos em que contou.
create function public.group_loss(p_loser text, p_winner text, p_row jsonb, p_code text default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  g record;
  at_ timestamptz := public.from_ms((p_row ->> 'at')::bigint);
  season_ text := to_char(at_ at time zone 'UTC' - interval '3 hours', 'YYYY-MM');
  out_ jsonb := '[]';
begin
  delete from public.group_games where played_at < now() - interval '1 year';
  for g in
    select code, name from public.groups
    where (p_code is null or code = p_code)
      and exists (select 1 from public.group_members where grp = code and account = p_loser and role <> 'fora')
      and exists (select 1 from public.group_members where grp = code and account = p_winner and role <> 'fora')
    order by code for update
  loop
    continue when (select count(*) from public.group_games where grp = g.code and season = season_
      and ((loser = p_loser and winner = p_winner) or (loser = p_winner and winner = p_loser))) >= 10;
    -- Marcada à mão logo depois da partida no app (ou o contrário): é a mesma.
    continue when exists (select 1 from public.group_games x where x.grp = g.code and x.loser = p_loser and x.winner = p_winner
      and abs(extract(epoch from x.played_at - at_)) < case when x.manual or p_code is not null then 600 else 30 end);
    insert into public.group_games (grp, loser, winner, played_at, season, leader, opp_leader, turns, manual)
    values (g.code, p_loser, p_winner, at_, season_, coalesce(p_row ->> 'leader', ''), coalesce(p_row ->> 'oppLeader', ''),
      coalesce((p_row ->> 'turns')::int, 0), p_code is not null);
    out_ := out_ || to_jsonb(g.name);
  end loop;
  return out_;
end $$;

-- Tira uma partida registrada por engano: a equipe ou quem venceu (só perde a própria vitória).
create function public.group_game_remove(p_code text, p_by text, p_id bigint) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.group_games where id = p_id and grp = p_code
    and (winner = p_by or public.group_role(p_code, p_by) in ('dono', 'ajudante'));
  return found;
end $$;

-- Sai do grupo. As partidas da pessoa saem do ranking junto. Quem foi tirado continua marcado como fora.
create function public.group_leave(p_code text, p_name text) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.group_members where grp = p_code and account = p_name and role <> 'fora';
  return found;
end $$;

-- Muda alguém para ajudante, membro ou fora; null = deixa voltar (quem estava fora pode entrar de novo pelo código).
-- O dono pode tudo com os outros; o ajudante só tira membros e deixa voltar.
create function public.group_set_role(p_code text, p_by text, p_name text, p_role text) returns boolean
language plpgsql set search_path = '' as $$
declare
  mine text;
  cur text;
begin
  perform 1 from public.groups where code = p_code for update;
  mine := public.group_role(p_code, p_by);
  cur := public.group_role(p_code, p_name);
  if cur is null or cur = 'dono' or mine is null or mine not in ('dono', 'ajudante') then return false; end if;
  if (cur = 'fora') <> (p_role is null) then return false; end if;
  if mine = 'ajudante' and (cur = 'ajudante' or p_role in ('ajudante', 'membro')) then return false; end if;
  if p_role is null then
    delete from public.group_members where grp = p_code and account = p_name;
    return true;
  end if;
  if p_role = 'fora' then delete from public.group_games where grp = p_code and (loser = p_name or winner = p_name); end if;
  -- O dono que herdou o grupo pode ainda não ser ajudante: vira antes, para não perder o lugar para quem ele promove.
  if p_role = 'ajudante' then
    update public.group_members set role = 'ajudante', staff_since = clock_timestamp() where grp = p_code and account = p_by and staff_since is null;
  end if;
  update public.group_members set role = p_role, staff_since = case when p_role = 'ajudante' then clock_timestamp() end where grp = p_code and account = p_name;
  return true;
end $$;

-- p_by null: quem cuida do app (denúncia).
create function public.group_delete(p_code text, p_by text) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.groups where code = p_code and (p_by is null or public.group_owner(p_code) = p_by);
  return found;
end $$;

-- Quem pode marcar torneio (loja: só a equipe) é conferido no servidor. false: o torneio já está em um grupo.
create function public.group_tourney_add(p_code text, p_by text, p_tourney text, p_name text, p_starts bigint) returns boolean
language plpgsql set search_path = '' as $$
begin
  insert into public.group_tourneys (code, grp, name, by_account, starts_at) values (p_tourney, p_code, p_name, p_by, public.from_ms(p_starts))
  on conflict (code) do nothing;
  return found;
end $$;

create function public.group_tourney_remove(p_code text, p_by text, p_tourney text) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.group_tourneys where code = p_tourney and grp = p_code
    and (by_account = p_by or public.group_role(p_code, p_by) in ('dono', 'ajudante'));
  return found;
end $$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.groups, public.group_members, public.group_games, public.group_tourneys from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.groups, public.group_members, public.group_games, public.group_tourneys to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
