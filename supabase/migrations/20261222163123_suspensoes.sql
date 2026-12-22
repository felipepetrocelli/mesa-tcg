-- Suspender jogador denunciado. Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

create table public.suspensions (
  id text primary key,
  account text unique references public.accounts on delete set null,
  browsers text[] not null default '{}',
  name text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  until timestamptz
);
comment on table public.suspensions is 'Jogadores suspensos pelo admin. browsers = resumos do número do navegador; until nulo = sem prazo. Se a conta for apagada, a suspensão continua valendo para os navegadores.';
alter table public.suspensions enable row level security;

-- Suspensão que vale agora para a conta ou o navegador (ou null). A conta suspensa que tenta jogar por outro navegador
-- leva o navegador junto, para não bastar sair da conta. Quem só divide o navegador não espalha a suspensão.
create function public.suspension_check(p_name text, p_browser text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  s public.suspensions;
  mine boolean;
begin
  select * into s from public.suspensions
  where (until is null or until > now()) and (account = p_name or p_browser = any (browsers))
  order by account is not distinct from p_name desc, until desc nulls first limit 1;
  if not found then return null; end if;
  mine := coalesce(s.account = p_name, false);
  if mine and p_browser is not null and not p_browser = any (s.browsers) and cardinality(s.browsers) < 20 then
    update public.suspensions set browsers = browsers || p_browser where id = s.id;
  end if;
  return jsonb_build_object('reason', s.reason, 'until', public.to_ms(s.until), 'account', mine);
end $$;

-- Suspende. Quem já estava suspenso fica com o prazo e o motivo novos, e os navegadores se somam.
create function public.suspension_add(p_row jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  who text := p_row ->> 'user';
  browser text := p_row ->> 'browser';
  known text[];
begin
  with old as (
    delete from public.suspensions
    where account = who or (who is null and account is null and browser = any (browsers))
    returning browsers
  )
  select array_agg(distinct b) into known from (select unnest(browsers) b from old union select browser) t where b is not null;
  insert into public.suspensions (id, account, browsers, name, reason, created_at, until)
  values (p_row ->> 'id', who, coalesce(known, '{}'), p_row ->> 'name', p_row ->> 'reason',
    public.from_ms((p_row ->> 'at')::bigint), public.from_ms((p_row ->> 'until')::bigint));
end $$;

create function public.suspension_list() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user', account, 'name', name, 'reason', reason,
    'at', public.to_ms(created_at), 'until', public.to_ms(until), 'browsers', cardinality(browsers)) order by created_at desc), '[]')
  from public.suspensions where until is null or until > now()
$$;

create function public.suspension_remove(p_id text) returns boolean
language sql set search_path = '' as $$
  with gone as (delete from public.suspensions where id = p_id returning 1) select exists (select 1 from gone)
$$;

create or replace function public.daily_cleanup() returns void
language sql set search_path = '' as $$
  delete from public.deck_inbox where sent_at < now() - interval '30 days';
  delete from public.suspensions where until < now() or (account is null and browsers = '{}');
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.suspensions from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.suspensions to service_role;
grant execute on all functions in schema public to service_role;
