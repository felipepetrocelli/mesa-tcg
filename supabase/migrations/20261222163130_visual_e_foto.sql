-- Personalizar a mesa: tapete, verso das cartas e figura ou foto do perfil.
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.
-- A imagem da foto fica no KV da Cloudflare (photo:<id>), fora do banco e do backup; aqui fica só o id e a situação dela.

create table public.looks (
  account text primary key references public.accounts on delete cascade,
  mat text not null default '',
  back text not null default '',
  avatar text not null default '',
  photo_id text unique,
  photo_status text check (photo_status in ('pending', 'ok', 'refused')),
  photo_at timestamptz,
  check (photo_id is null or photo_status in ('pending', 'ok')),
  check (photo_id is not null or photo_status is null or photo_status = 'refused')
);
create index on public.looks (photo_status, photo_at) where photo_id is not null;
comment on table public.looks is 'Aparência de cada conta. avatar = figura do app ou "foto". Foto só aparece para os outros com photo_status = ok.';
alter table public.looks enable row level security;

create function public.look_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('mat', mat, 'back', back, 'avatar', avatar, 'photoId', photo_id, 'status', photo_status)
  from public.looks where account = p_name
$$;

create function public.look_save(p_name text, p_look jsonb) returns void
language sql set search_path = '' as $$
  insert into public.looks (account, mat, back, avatar) values (p_name, p_look ->> 'mat', p_look ->> 'back', p_look ->> 'avatar')
  on conflict (account) do update set mat = excluded.mat, back = excluded.back, avatar = excluded.avatar
$$;

-- Troca a foto (p_id null = tira). Devolve o id da anterior, para a imagem dela ser apagada.
create function public.photo_set(p_name text, p_id text, p_status text) returns text
language plpgsql set search_path = '' as $$
declare
  old text;
begin
  insert into public.looks (account) values (p_name) on conflict (account) do nothing;
  select photo_id into old from public.looks where account = p_name for update;
  update public.looks set photo_id = p_id, photo_status = p_status, photo_at = case when p_id is null then null else now() end,
    avatar = case when p_id is not null then 'foto' when avatar = 'foto' then '' else avatar end
  where account = p_name;
  return old;
end $$;

-- Aprova, ou recusa e tira do ar. Vale só para aquela imagem: se a pessoa trocou a foto, devolve null e nada muda.
create function public.photo_decide(p_id text, p_ok boolean) returns text
language sql set search_path = '' as $$
  update public.looks set photo_status = case when p_ok then 'ok' else 'refused' end, photo_id = case when p_ok then photo_id end,
    avatar = case when p_ok or avatar <> 'foto' then avatar else '' end
  where photo_id = p_id returning account
$$;

create function public.photo_public(p_id text) returns boolean
language sql stable set search_path = '' as $$ select exists (select 1 from public.looks where photo_id = p_id and photo_status = 'ok') $$;

create function public.photos_waiting() returns int
language sql stable set search_path = '' as $$ select count(*)::int from public.looks where photo_status = 'pending' $$;

-- Para o admin: as que esperam (mais antigas primeiro) e as últimas aprovadas.
create function public.photos_list() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pending', (select coalesce(jsonb_agg(jsonb_build_object('id', photo_id, 'user', account, 'at', public.to_ms(photo_at)) order by photo_at), '[]')
      from (select * from public.looks where photo_status = 'pending' order by photo_at limit 30) t),
    'ok', (select coalesce(jsonb_agg(jsonb_build_object('id', photo_id, 'user', account, 'at', public.to_ms(photo_at)) order by photo_at desc), '[]')
      from (select * from public.looks where photo_status = 'ok' order by photo_at desc limit 200) t))
$$;

-- { conta: figura } do que os outros podem ver; quem não escolheu nada (ou espera aprovação) fica de fora.
create function public.avatars_get(p_names jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(account, case when avatar = 'foto' then 'foto:' || photo_id else avatar end), '{}')
  from public.looks
  where account in (select jsonb_array_elements_text(p_names)) and avatar <> '' and (avatar <> 'foto' or photo_status = 'ok')
$$;

revoke all on public.looks from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on public.looks to service_role;
grant execute on all functions in schema public to service_role;
