-- Partidas em destaque: replays públicos, autorizados pelos dois jogadores, com votos.
-- Só acrescenta: o site que está no ar continua funcionando antes, durante e depois desta migração.
-- O replay em si (até 900 KB) fica no KV; aqui só o resumo.

-- ---------------------------------------------------------------- tabelas

create table public.highlights (
  id text primary key,
  player text not null references public.accounts on delete cascade,
  opponent text not null references public.accounts on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'shown', 'removed')),
  room text not null,
  won boolean not null,
  played_at timestamptz not null,
  created_at timestamptz not null default now(),
  shown_at timestamptz,
  leader text not null default '',
  opp_leader text not null default '',
  turns int not null,
  low int not null check (low between 0 and 100),
  swings int not null check (swings between 0 and 99),
  check (player <> opponent),
  check ((status = 'shown') <= (shown_at is not null))
);
create index on public.highlights (player);
create index on public.highlights (opponent);
create index on public.highlights (status, shown_at desc);
comment on table public.highlights is 'Partidas em destaque. player indicou; opponent precisa autorizar (pending → shown). removed = recusada ou retirada: fica para a mesma partida não ser pedida de novo. Somem em 180 dias.';

create table public.highlight_likes (
  highlight text not null references public.highlights on delete cascade,
  account text not null references public.accounts on delete cascade,
  primary key (highlight, account)
);
create index on public.highlight_likes (account);
comment on table public.highlight_likes is 'Votos nas partidas em destaque: um por conta.';

alter table public.highlights enable row level security;
alter table public.highlight_likes enable row level security;

-- ---------------------------------------------------------------- funções

create function public.highlight_json(h public.highlights, p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', h.id, 'player', h.player, 'opponent', h.opponent, 'leader', h.leader, 'oppLeader', h.opp_leader,
    'at', public.to_ms(h.played_at), 'turns', h.turns, 'low', h.low, 'swings', h.swings, 'shown', public.to_ms(h.shown_at),
    'likes', (select count(*) from public.highlight_likes where highlight = h.id),
    'liked', exists (select 1 from public.highlight_likes where highlight = h.id and account = p_name))
$$;

-- Indica uma partida. Se o oponente já tinha indicado a mesma, os dois autorizaram e ela aparece na hora.
-- Devolve { id, state } ou { error } com a mensagem para o jogador.
create function public.highlight_add(p_row jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me text := p_row ->> 'player';
  foe text := p_row ->> 'opponent';
  at_ timestamptz := public.from_ms((p_row ->> 'at')::bigint);
  h public.highlights;
begin
  -- Os dois indicando ao mesmo tempo: um de cada vez.
  perform pg_advisory_xact_lock(hashtext('highlight:' || (p_row ->> 'room')));
  delete from public.highlights where created_at < now() - interval '180 days'
    or (status = 'pending' and created_at < now() - interval '7 days');
  -- A mesma partida, vista por qualquer um dos lados (cada aparelho tem o seu relógio).
  select * into h from public.highlights
  where room = p_row ->> 'room' and turns = (p_row ->> 'turns')::int and played_at between at_ - interval '10 minutes' and at_ + interval '10 minutes'
    and ((player = me and opponent = foe and won = (p_row ->> 'won')::boolean) or (player = foe and opponent = me and won <> (p_row ->> 'won')::boolean))
  order by created_at limit 1;
  if h.id is not null then
    if h.status = 'removed' then return jsonb_build_object('error', 'Essa partida já foi recusada ou tirada dos destaques.'); end if;
    if h.status = 'pending' and h.opponent = me then
      update public.highlights set status = 'shown', shown_at = now() where id = h.id;
      return jsonb_build_object('id', h.id, 'state', 'shown');
    end if;
    return jsonb_build_object('id', h.id, 'state', h.status);
  end if;
  if (select count(*) from public.highlights where player = me and status = 'pending') >= 5 then
    return jsonb_build_object('error', 'Você já tem 5 partidas esperando a resposta dos oponentes.');
  end if;
  insert into public.highlights (id, player, opponent, room, won, played_at, leader, opp_leader, turns, low, swings)
  values (p_row ->> 'id', me, foe, p_row ->> 'room', (p_row ->> 'won')::boolean, at_, p_row ->> 'leader', p_row ->> 'oppLeader',
    (p_row ->> 'turns')::int, (p_row ->> 'low')::int, (p_row ->> 'swings')::int);
  return jsonb_build_object('id', p_row ->> 'id', 'state', 'pending');
end $$;

-- Resposta do oponente. false: não há pedido esperando essa conta.
create function public.highlight_answer(p_id text, p_name text, p_ok boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.highlights set status = case when p_ok then 'shown' else 'removed' end, shown_at = case when p_ok then now() end
  where id = p_id and opponent = p_name and status = 'pending' and created_at > now() - interval '7 days';
  return found;
end $$;

-- As mais novas da lista pública (o servidor ordena pelas melhores).
create function public.highlight_list(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.highlight_json(h, p_name)), '[]')
  from (select * from public.highlights where status = 'shown' and created_at > now() - interval '180 days' order by shown_at desc limit 300) h
$$;

-- Pedidos em aberto da conta. Pedido de quem ela bloqueou não aparece.
create function public.highlight_pending(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  with p as (
    select h, h.player, h.created_at from public.highlights h
    where h.status = 'pending' and h.created_at > now() - interval '7 days' and p_name in (h.player, h.opponent)
      and not exists (select 1 from public.blocks b where b.account = p_name and b.blocked = h.player)
  )
  select jsonb_build_object(
    'ask', coalesce(jsonb_agg(public.highlight_json(h, p_name) order by created_at desc) filter (where player <> p_name), '[]'),
    'sent', coalesce(jsonb_agg(public.highlight_json(h, p_name) order by created_at desc) filter (where player = p_name), '[]'))
  from p
$$;

-- Quem pode assistir: todos, se está na lista; senão, só os dois jogadores enquanto falta a resposta.
create function public.highlight_can_watch(p_id text, p_name text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.highlights where id = p_id and (status = 'shown' or (status = 'pending' and p_name in (player, opponent))))
$$;

-- Tira dos destaques: qualquer um dos dois jogadores, quando quiser, ou o admin. Pedido ainda sem resposta é só cancelado.
create function public.highlight_remove(p_id text, p_name text, p_admin boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.highlights where id = p_id and status = 'pending' and player = p_name;
  if found then return true; end if;
  update public.highlights set status = 'removed' where id = p_id and status <> 'removed' and (p_admin or p_name in (player, opponent));
  if not found then return false; end if;
  delete from public.highlight_likes where highlight = p_id;
  return true;
end $$;

-- Voto. Devolve o total, ou null se a partida não está na lista ou é da própria pessoa.
create function public.highlight_like(p_id text, p_name text, p_on boolean) returns int
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.highlights where id = p_id and status = 'shown' and p_name not in (player, opponent)) then return null; end if;
  if p_on then insert into public.highlight_likes (highlight, account) values (p_id, p_name) on conflict do nothing;
  else delete from public.highlight_likes where highlight = p_id and account = p_name; end if;
  return (select count(*) from public.highlight_likes where highlight = p_id);
end $$;

-- Partidas da conta com replay guardado, para apagar os arquivos junto com ela.
create function public.highlight_ids(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(id), '[]') from public.highlights where p_name in (player, opponent)
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.highlights, public.highlight_likes from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.highlights, public.highlight_likes to service_role;
grant execute on all functions in schema public to service_role;
