-- Desafios criados pelos jogadores: uma mesa pronta, mandada para os amigos ou aberta por link.
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

-- ---------------------------------------------------------------- tabelas

create table public.challenges (
  code text primary key check (code ~ '^[A-Z0-9]{6}$'),
  author text not null references public.accounts on delete cascade,
  title text not null check (length(title) between 1 and 50),
  board jsonb not null,
  created_at timestamptz not null default clock_timestamp()
);
create index on public.challenges (author);
create index on public.challenges (created_at);
comment on table public.challenges is 'Desafios criados pelos jogadores. board = a mesa pronta (shared/challenge.ts). Somem 1 ano depois de criados.';
alter table public.challenges enable row level security;

create table public.challenge_plays (
  challenge text not null references public.challenges on delete cascade,
  account text not null references public.accounts on delete cascade,
  tries int not null default 0,
  hint boolean not null default false,
  seen boolean not null default false,
  solved_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  primary key (challenge, account)
);
create index on public.challenge_plays (account);
comment on table public.challenge_plays is 'Quem recebeu ou jogou cada desafio. tries 0 = recebeu e ainda não jogou; seen = viu a solução antes de resolver.';
alter table public.challenge_plays enable row level security;

-- ---------------------------------------------------------------- funções

create function public.challenge_blocked(p_a text, p_b text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.blocks where (account = p_a and blocked = p_b) or (account = p_b and blocked = p_a))
$$;

create function public.challenge_play(p public.challenge_plays) returns jsonb
language sql immutable set search_path = '' as $$
  select case when p.account is not null then jsonb_build_object('tries', p.tries, 'hint', p.hint, 'seen', p.seen, 'solved', p.solved_at is not null) end
$$;

-- Devolve null se deu certo, '' se o código já existe, ou a mensagem para o jogador.
create function public.challenge_create(p_code text, p_author text, p_title text, p_board jsonb) returns text
language plpgsql set search_path = '' as $$
begin
  delete from public.challenges where created_at < now() - interval '1 year';
  if (select count(*) from public.challenges where author = p_author) >= 50 then
    return 'Você já tem 50 desafios. Apague um para criar outro.';
  end if;
  insert into public.challenges (code, author, title, board) values (p_code, p_author, p_title, p_board) on conflict (code) do nothing;
  return case when found then null else '' end;
end $$;

-- Só quem criou manda, e só para amigos. Devolve quem recebeu agora (quem já tinha não entra).
create function public.challenge_send(p_code text, p_by text, p_to jsonb) returns jsonb
language sql set search_path = '' as $$
  with added as (
    insert into public.challenge_plays (challenge, account)
    select c.code, a.name from public.challenges c join public.accounts a on p_to ? a.name
    where c.code = p_code and c.author = p_by and a.name <> p_by
      and public.are_friends(p_by, a.name) and not public.challenge_blocked(p_by, a.name)
    on conflict do nothing
    returning account
  )
  select coalesce(jsonb_agg(account order by account), '[]') from added
$$;

-- null: não existe, ou um dos dois bloqueou o outro. p_name nulo: visitante com o link.
-- O placar aparece para quem criou e para quem recebeu ou jogou.
create function public.challenge_get(p_code text, p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('code', c.code, 'title', c.title, 'author', c.author, 'at', public.to_ms(c.created_at), 'board', c.board,
    'me', public.challenge_play(m),
    'results', case when c.author = p_name or m.account is not null then
      (select coalesce(jsonb_agg(public.challenge_play(p) || jsonb_build_object('user', p.account) order by p.solved_at is null, p.hint, p.tries = 0, p.tries, p.account), '[]')
        from public.challenge_plays p where p.challenge = c.code) end)
  from public.challenges c left join public.challenge_plays m on m.challenge = c.code and m.account = p_name
  where c.code = p_code and (p_name is null or not public.challenge_blocked(p_name, c.author))
$$;

-- Os que criei e os que recebi, os mais novos primeiro.
create function public.challenge_list(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(line order by created_at desc), '[]') from (
    select c.created_at, jsonb_build_object('code', c.code, 'title', c.title, 'author', c.author, 'at', public.to_ms(c.created_at),
      'level', c.board -> 'level', 'leaders', jsonb_build_array(c.board #> '{me,leader}', c.board #> '{opp,leader}'),
      'me', public.challenge_play(m),
      'solved', (select count(*) from public.challenge_plays where challenge = c.code and solved_at is not null),
      'total', (select count(*) from public.challenge_plays where challenge = c.code)) as line
    from public.challenges c left join public.challenge_plays m on m.challenge = c.code and m.account = p_name
    where (c.author = p_name or m.account is not null) and not public.challenge_blocked(p_name, c.author)
    order by c.created_at desc limit 100
  ) t
$$;

-- O que aconteceu na mesa. Resolvido não muda mais; ver a solução antes de resolver não conta como resolvido.
-- first = acabou de resolver (para avisar quem criou). null: o desafio não existe ou é da própria pessoa.
create function public.challenge_event(p_code text, p_name text, p_kind text, p_tries int) returns jsonb
language plpgsql set search_path = '' as $$
declare
  c public.challenges;
  p public.challenge_plays;
  first_ boolean := false;
begin
  select * into c from public.challenges where code = p_code and author <> p_name and not public.challenge_blocked(p_name, author);
  if not found then return null; end if;
  insert into public.challenge_plays (challenge, account) values (p_code, p_name) on conflict do nothing;
  update public.challenge_plays set
    tries = greatest(tries + (p_kind = 'start')::int, p_tries, (p_kind = 'solved')::int),
    hint = hint or p_kind = 'hint',
    seen = seen or p_kind = 'seen',
    solved_at = case when p_kind = 'solved' and not seen then now() end
  where challenge = p_code and account = p_name and solved_at is null returning * into p;
  if found then
    first_ := p.solved_at is not null;
  else
    select * into p from public.challenge_plays where challenge = p_code and account = p_name;
  end if;
  return jsonb_build_object('play', public.challenge_play(p), 'first', first_, 'author', c.author, 'title', c.title);
end $$;

-- Quem criou apaga para todos; quem recebeu só tira da própria lista.
create function public.challenge_remove(p_code text, p_name text) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.challenges where code = p_code and author = p_name;
  if found then return true; end if;
  delete from public.challenge_plays where challenge = p_code and account = p_name;
  return found;
end $$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.challenges, public.challenge_plays from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.challenges, public.challenge_plays to service_role;
grant execute on all functions in schema public to service_role;
