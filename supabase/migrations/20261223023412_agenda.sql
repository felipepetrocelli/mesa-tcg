-- Agenda: partidas marcadas entre amigos, com dia e hora. Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

-- ---------------------------------------------------------------- tabela

create table public.meetups (
  id text primary key,
  host text not null references public.accounts on delete cascade,
  guest text not null references public.accounts on delete cascade,
  mode text not null check (mode in ('virtual', 'fisico')),
  starts_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  asked_by text not null,
  reminded_early boolean not null default false,
  reminded_start boolean not null default false,
  host_in timestamptz,
  guest_in timestamptz,
  created_at timestamptz not null default now(),
  check (host <> guest),
  check (asked_by in (host, guest))
);
create index on public.meetups (host);
create index on public.meetups (guest);
create index on public.meetups (starts_at);
comment on table public.meetups is 'Partidas marcadas entre amigos. id = código da sala; host abre a sala e guest entra. asked_by = quem propôs o horário atual (o outro responde). host_in e guest_in = última vez que cada um abriu a sala. Somem 1 dia depois do horário.';
alter table public.meetups enable row level security;

-- ---------------------------------------------------------------- funções

create function public.meetup_json(m public.meetups, p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'with', case when m.host = p_name then m.guest else m.host end, 'mode', m.mode,
    'at', public.to_ms(m.starts_at), 'status', m.status, 'mine', m.asked_by = p_name)
$$;

-- Um dos dois bloqueou o outro: a partida some para os dois e não gera avisos.
create function public.meetup_blocked(m public.meetups) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.blocks b where (b.account = m.host and b.blocked = m.guest) or (b.account = m.guest and b.blocked = m.host))
$$;

-- A dupla já tem outra partida a menos de 1 hora desse horário?
create function public.meetup_clash(p_id text, p_a text, p_b text, p_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.meetups where id <> p_id and host in (p_a, p_b) and guest in (p_a, p_b)
    and starts_at > p_at - interval '1 hour' and starts_at < p_at + interval '1 hour')
$$;

-- Marca uma partida. Devolve { meetup } ou { error } com a mensagem para o jogador ('' = código repetido, tente outro).
create function public.meetup_add(p_id text, p_host text, p_guest text, p_mode text, p_at bigint) returns jsonb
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
  insert into public.meetups (id, host, guest, mode, starts_at, asked_by) values (p_id, p_host, p_guest, p_mode, public.from_ms(p_at), p_host)
  on conflict (id) do nothing returning * into m;
  if m.id is null then return jsonb_build_object('error', ''); end if;
  return jsonb_build_object('meetup', public.meetup_json(m, p_host));
end $$;

-- As partidas da conta, da mais próxima para a mais distante. Ficam na lista até 3 horas depois do horário; pedido sem resposta sai na hora marcada.
create function public.meetup_list(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.meetup_json(m, p_name) order by m.starts_at), '[]') from public.meetups m
  where p_name in (m.host, m.guest) and m.starts_at > now() - case m.status when 'accepted' then interval '3 hours' else interval '0' end
    and not public.meetup_blocked(m)
$$;

-- Aceita o horário que a pessoa viu (p_at). null: mudou, foi desmarcada ou não é ela quem responde.
create function public.meetup_accept(p_id text, p_name text, p_at bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  m public.meetups;
begin
  -- Aceitou em cima da hora: o aviso de 30 minutos não faz mais sentido.
  update public.meetups u set status = 'accepted', reminded_early = u.starts_at <= now() + interval '30 minutes'
  where u.id = p_id and p_name in (u.host, u.guest) and u.asked_by <> p_name and u.status = 'pending'
    and u.starts_at = public.from_ms(p_at) and u.starts_at > now() and not public.meetup_blocked(u)
  returning * into m;
  return case when m.id is null then null else public.meetup_json(m, p_name) end;
end $$;

-- Propõe outro horário: vale para os dois lados e volta a esperar a resposta do outro. Devolve { meetup } ou { error }.
create function public.meetup_move(p_id text, p_name text, p_at bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  m public.meetups;
begin
  select * into m from public.meetups u where u.id = p_id and p_name in (u.host, u.guest) and not public.meetup_blocked(u) for update;
  if m.id is null then return jsonb_build_object('error', 'Essa partida foi desmarcada.'); end if;
  if public.meetup_clash(m.id, m.host, m.guest, public.from_ms(p_at)) then
    return jsonb_build_object('error', 'Vocês já têm uma partida marcada perto desse horário.');
  end if;
  update public.meetups set starts_at = public.from_ms(p_at), status = 'pending', asked_by = p_name,
    reminded_early = false, reminded_start = false, host_in = null, guest_in = null
  where id = m.id returning * into m;
  return jsonb_build_object('meetup', public.meetup_json(m, p_name));
end $$;

-- Recusa ou desmarca. Devolve a partida como estava, para avisar o outro; null: já não existia.
create function public.meetup_remove(p_id text, p_name text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  m public.meetups;
begin
  delete from public.meetups where id = p_id and p_name in (host, guest) returning * into m;
  return case when m.id is null or public.meetup_blocked(m) then null else public.meetup_json(m, p_name) end;
end $$;

-- Abre a sala de uma partida combinada, de 30 minutos antes a 3 horas depois do horário.
-- host: esta conta cria a sala. call: avisar o outro (ele não abriu a sala e não foi avisado nos últimos 5 minutos).
create function public.meetup_enter(p_id text, p_name text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  m public.meetups;
begin
  select * into m from public.meetups u where u.id = p_id and p_name in (u.host, u.guest) and u.status = 'accepted'
    and now() between u.starts_at - interval '30 minutes' and u.starts_at + interval '3 hours' and not public.meetup_blocked(u) for update;
  if m.id is null then return null; end if;
  update public.meetups set host_in = case when host = p_name then now() else host_in end, guest_in = case when guest = p_name then now() else guest_in end
  where id = p_id;
  return public.meetup_json(m, p_name) || jsonb_build_object('host', m.host = p_name, 'call',
    case when m.host = p_name then m.guest_in is null and coalesce(m.host_in < now() - interval '5 minutes', true)
    else m.host_in is null and coalesce(m.guest_in < now() - interval '5 minutes', true) end);
end $$;

-- Lembretes que venceram, um por pessoa: { to, with, at, id, start }. Cada um sai uma vez só. Roda a cada 5 minutos e aproveita para apagar o que passou.
create function public.meetup_due() returns jsonb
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
  select jsonb_agg(jsonb_build_object('to', p.who, 'with', p.other, 'at', public.to_ms((m).starts_at), 'id', (m).id, 'start', start)) into out
  from done, lateral (values ((m).host, (m).guest, (m).host_in), ((m).guest, (m).host, (m).guest_in)) p (who, other, inside)
  -- Quem já abriu a sala não precisa de lembrete.
  where p.inside is null and not public.meetup_blocked(m);
  return coalesce(out, '[]');
end $$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.meetups from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.meetups to service_role;
grant execute on all functions in schema public to service_role;
