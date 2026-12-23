-- Aviso automático de erro. Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

create table public.app_errors (
  id text primary key,
  message text not null,
  stack text not null,
  screen text not null,
  browser text not null,
  commit text not null,
  crash boolean not null,
  times int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  news_at timestamptz not null default now(),
  done_at timestamptz
);
create index on public.app_errors (last_at desc);
comment on table public.app_errors is 'Erros do app avisados sozinhos, um por defeito (id = resumo da mensagem e do arquivo). Sem dados de conta. news_at = quando apareceu ou voltou depois de resolvido.';
alter table public.app_errors enable row level security;

-- Erro repetido só soma e guarda os detalhes do mais recente. Resolvido volta a abrir quando acontece numa versão
-- compilada depois da resolução: em aba antiga, que ainda tem o defeito, não.
-- Guarda os 200 mais recentes, por até 90 dias sem repetir.
create function public.error_add(p_row jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.app_errors as e (id, message, stack, screen, browser, commit, crash)
  values (p_row ->> 'id', p_row ->> 'message', p_row ->> 'stack', p_row ->> 'screen', p_row ->> 'browser', p_row ->> 'commit', (p_row ->> 'crash')::boolean)
  on conflict (id) do update set
    message = excluded.message, stack = excluded.stack, screen = excluded.screen, browser = excluded.browser, commit = excluded.commit,
    crash = e.crash or excluded.crash, times = e.times + 1, last_at = now(),
    news_at = case when e.done_at < public.from_ms((p_row ->> 'build')::bigint) then now() else e.news_at end,
    done_at = case when e.done_at < public.from_ms((p_row ->> 'build')::bigint) then null else e.done_at end;
  delete from public.app_errors where last_at < now() - interval '90 days'
    or id in (select id from public.app_errors order by last_at desc offset 200);
end $$;

create function public.error_list() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'message', message, 'stack', stack, 'screen', screen, 'browser', browser, 'commit', commit,
    'crash', crash, 'times', times, 'first', public.to_ms(first_at), 'at', public.to_ms(last_at), 'done', done_at is not null) order by last_at desc), '[]')
  from public.app_errors
$$;

create function public.error_set_done(p_id text, p_done boolean) returns boolean
language plpgsql set search_path = '' as $$
begin
  update public.app_errors set done_at = case when p_done then now() end where id = p_id;
  return found;
end $$;

create function public.error_remove(p_id text) returns void
language sql set search_path = '' as $$ delete from public.app_errors where id = p_id $$;

create function public.error_unread(p_name text) returns int
language sql stable set search_path = '' as $$
  select count(*)::int from public.app_errors
  where done_at is null and news_at > coalesce((select feedback_seen_at from public.accounts where name = p_name), 'epoch')
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.app_errors from public, anon, authenticated;
grant select, insert, update, delete on public.app_errors to service_role;
revoke execute on function public.error_add(jsonb), public.error_list(), public.error_set_done(text, boolean), public.error_remove(text), public.error_unread(text) from public, anon, authenticated;
grant execute on function public.error_add(jsonb), public.error_list(), public.error_set_done(text, boolean), public.error_remove(text), public.error_unread(text) to service_role;
