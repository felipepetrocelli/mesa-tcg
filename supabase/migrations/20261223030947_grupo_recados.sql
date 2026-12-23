-- Recados do grupo (chat entre os membros). Precisa da migração 20261223023516_grupos.
-- Só acrescenta: o site que está no ar continua funcionando antes, durante e depois desta migração.

create table public.group_messages (
  id bigint generated always as identity primary key,
  grp text not null,
  account text not null,
  text text not null check (length(text) between 1 and 500),
  sent_at timestamptz not null default clock_timestamp(),
  -- Quem sai do grupo ou apaga a conta leva os recados junto.
  foreign key (grp, account) references public.group_members on delete cascade
);
create index on public.group_messages (grp, id);
create index on public.group_messages (grp, account);
create index on public.group_messages (account, sent_at);
create index on public.group_messages (sent_at);
comment on table public.group_messages is 'Recados entre os membros de um grupo, por 90 dias. Recado denunciado é copiado para a denúncia (feedback.report.message).';
alter table public.group_messages enable row level security;

alter table public.group_members add column chat_seen bigint not null default 0;
comment on column public.group_members.chat_seen is 'Último recado que a pessoa viu (group_messages.id).';

-- Quem é tirado do grupo perde os recados, como perde as partidas.
create function public.group_chat_drop_out() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.group_messages where grp = new.grp and account = new.account;
  return null;
end $$;
create trigger group_chat_drop_out after update of role on public.group_members
  for each row when (new.role = 'fora') execute function public.group_chat_drop_out();

-- ---------------------------------------------------------------- funções

-- Recados que a pessoa pode ver: sem os vencidos e sem os de quem ela bloqueou.
create function public.group_chat_visible(p_code text, p_name text) returns setof public.group_messages
language sql stable set search_path = '' as $$
  select x.* from public.group_messages x
  where x.grp = p_code and x.sent_at > now() - interval '90 days'
    and not exists (select 1 from public.blocks b where b.account = p_name and b.blocked = x.account)
$$;

-- Página de 50 recados, do mais antigo para o mais novo: os últimos ou os anteriores a p_before. null: não é membro.
-- Pedir os últimos marca tudo como visto.
create function public.group_chat_get(p_code text, p_name text, p_before bigint default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  me text := public.group_role(p_code, p_name);
  rows_ jsonb;
begin
  if me is null or me = 'fora' then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'user', account, 'text', text, 'at', public.to_ms(sent_at)) order by id), '[]') into rows_
  from (select * from public.group_chat_visible(p_code, p_name) where p_before is null or id < p_before order by id desc limit 51) x;
  if p_before is null then
    update public.group_members set chat_seen = (rows_ -> -1 ->> 'id')::bigint
    where grp = p_code and account = p_name and chat_seen < (rows_ -> -1 ->> 'id')::bigint;
  end if;
  return jsonb_build_object('more', jsonb_array_length(rows_) > 50, 'messages', case when jsonb_array_length(rows_) > 50 then rows_ - 0 else rows_ end);
end $$;

-- Manda um recado. Devolve null se deu certo, ou a mensagem para o jogador.
create function public.group_chat_send(p_code text, p_name text, p_text text) returns text
language plpgsql set search_path = '' as $$
begin
  -- Trava a conta para o limite valer com pedidos ao mesmo tempo, mesmo em grupos diferentes.
  perform 1 from public.accounts where name = p_name for no key update;
  perform 1 from public.group_members where grp = p_code and account = p_name and role <> 'fora';
  if not found then return 'Grupo não encontrado, ou você não participa dele.'; end if;
  if (select count(*) from public.group_messages where account = p_name and sent_at > now() - interval '1 minute') >= 10
    or (select count(*) from public.group_messages where account = p_name and sent_at > now() - interval '1 hour') >= 100 then
    return 'Muitos recados seguidos. Espere um pouco.';
  end if;
  insert into public.group_messages (grp, account, text) values (p_code, p_name, p_text);
  return null;
end $$;

-- Apaga um recado: quem escreveu, a equipe do grupo ou, com p_by null, quem cuida do app.
create function public.group_chat_remove(p_code text, p_by text, p_id bigint) returns boolean
language plpgsql set search_path = '' as $$
begin
  delete from public.group_messages where id = p_id and grp = p_code
    and (p_by is null or account = p_by or public.group_role(p_code, p_by) in ('dono', 'ajudante'));
  return found;
end $$;

-- Um recado, para a denúncia: só quem é membro consegue. null: não existe mais ou não é membro.
create function public.group_chat_one(p_code text, p_name text, p_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', x.id, 'user', x.account, 'text', x.text, 'at', public.to_ms(x.sent_at), 'group', g.code, 'groupName', g.name)
  from public.group_messages x join public.groups g on g.code = x.grp
  where x.id = p_id and x.grp = p_code and public.group_role(p_code, p_name) in ('dono', 'ajudante', 'membro')
$$;

-- Igual à da migração dos grupos, mais `unread`: recados novos de outras pessoas desde que entrou e desde a última visita.
create or replace function public.group_list(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', g.code, 'kind', g.kind, 'name', g.name,
    'members', (select count(*) from public.group_members where grp = g.code and role <> 'fora'),
    'unread', (select count(*) from public.group_chat_visible(g.code, p_name) x where x.id > m.chat_seen and x.sent_at > m.joined_at and x.account <> p_name)
    ) order by m.joined_at desc), '[]')
  from public.groups g join public.group_members m on m.grp = g.code where m.account = p_name and m.role <> 'fora'
$$;

create or replace function public.daily_cleanup() returns void
language sql set search_path = '' as $$
  delete from public.deck_inbox where sent_at < now() - interval '30 days';
  delete from public.suspensions where until < now() or (account is null and browsers = '{}');
  delete from public.group_messages where sent_at < now() - interval '90 days';
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.group_messages from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.group_messages to service_role;
grant usage, select, update on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
