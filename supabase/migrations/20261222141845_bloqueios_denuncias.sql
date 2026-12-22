-- Bloquear jogador e denúncias. Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

-- ---------------------------------------------------------------- tabelas

create table public.blocks (
  id text primary key,
  account text not null references public.accounts on delete cascade,
  blocked text references public.accounts on delete cascade,
  browser text,
  name text not null,
  created_at timestamptz not null default now(),
  check (account <> blocked),
  check (blocked is not null or browser is not null)
);
create unique index on public.blocks (account, blocked) where blocked is not null;
create unique index on public.blocks (account, browser) where blocked is null;
create index on public.blocks (blocked);
comment on table public.blocks is 'Jogadores bloqueados por cada conta. blocked = conta; browser = resumo do número do navegador (quem joga sem conta).';
alter table public.blocks enable row level security;

-- As denúncias chegam na mesma caixa dos bugs e sugestões.
alter table public.feedback drop constraint feedback_kind_check;
alter table public.feedback add constraint feedback_kind_check check (kind in ('bug', 'ideia', 'denuncia'));
alter table public.feedback add column reported text references public.accounts on delete set null;
alter table public.feedback add column report jsonb;
create index on public.feedback (reported);
comment on column public.feedback.reported is 'Denúncia: conta denunciada.';
comment on column public.feedback.report is 'Denúncia: { reason, name, code, verified }. verified = o servidor confirmou que os dois se encontraram na partida rápida.';

-- ---------------------------------------------------------------- funções

create function public.blocks_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user', blocked, 'browser', browser, 'name', name, 'at', public.to_ms(created_at)) order by created_at desc), '[]')
  from public.blocks where account = p_name
$$;

-- Bloqueia (ou atualiza o bloqueio) e desfaz a amizade nos dois sentidos.
create function public.block_add(p_name text, p_row jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  who text := p_row ->> 'user';
begin
  delete from public.blocks where account = p_name
    and (blocked = who or (who is null and blocked is null and browser = p_row ->> 'browser'));
  insert into public.blocks (id, account, blocked, browser, name, created_at)
  values (p_row ->> 'id', p_name, who, p_row ->> 'browser', p_row ->> 'name', public.from_ms((p_row ->> 'at')::bigint));
  delete from public.friendships where (account = p_name and friend = who) or (account = who and friend = p_name);
end $$;

create function public.block_remove(p_name text, p_id text) returns void
language sql set search_path = '' as $$ delete from public.blocks where account = p_name and id = p_id $$;

create function public.has_blocked(p_name text, p_other text) returns boolean
language sql stable set search_path = '' as $$ select exists (select 1 from public.blocks where account = p_name and blocked = p_other) $$;

create or replace function public.feedback_list() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', public.to_ms(sent_at), 'kind', kind, 'text', text, 'contact', contact,
    'info', info, 'user', account, 'done', done, 'reported', reported, 'report', report) order by sent_at desc), '[]')
  from (select * from public.feedback order by sent_at desc limit 300) t
$$;

create or replace function public.feedback_add(p_row jsonb) returns void
language sql set search_path = '' as $$
  insert into public.feedback (id, sent_at, kind, text, contact, info, account, done, reported, report)
  values (p_row ->> 'id', public.from_ms((p_row ->> 'at')::bigint), p_row ->> 'kind', p_row ->> 'text', p_row ->> 'contact', p_row ->> 'info',
    (select name from public.accounts where name = p_row ->> 'user'), coalesce((p_row ->> 'done')::boolean, false),
    (select name from public.accounts where name = p_row ->> 'reported'), nullif(p_row -> 'report', 'null'))
  on conflict (id) do nothing
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.blocks from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.blocks to service_role;
grant execute on all functions in schema public to service_role;
