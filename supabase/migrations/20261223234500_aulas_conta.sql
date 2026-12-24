-- Progresso das aulas por líder na conta.
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

create table public.lesson_drills (
  account text not null references public.accounts on delete cascade,
  leader text not null,
  drill text not null,
  done_at timestamptz not null default now(),
  primary key (account, leader, drill)
);
comment on table public.lesson_drills is 'Aulas por líder: uma linha por situação resolvida.';
alter table public.lesson_drills enable row level security;

-- Junta o que o navegador tem ao que já está na conta e devolve tudo: {"OP01-001": ["hand", "turn"]}.
-- Teto de 1000 situações por conta, para ninguém encher o banco.
create function public.lessons_sync(p_name text, p_done jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  insert into public.lesson_drills (account, leader, drill)
  select p_name, n.leader, n.drill from (
    select distinct l.key as leader, d as drill from jsonb_each(p_done) l, jsonb_array_elements_text(l.value) d
  ) n
  where not exists (select 1 from public.lesson_drills o where o.account = p_name and o.leader = n.leader and o.drill = n.drill)
  limit greatest(0, 1000 - (select count(*) from public.lesson_drills where account = p_name))
  on conflict do nothing;
  return (select coalesce(jsonb_object_agg(leader, drills), '{}') from (
    select leader, jsonb_agg(drill order by done_at, drill) as drills from public.lesson_drills where account = p_name group by leader
  ) t);
end $$;

revoke all on public.lesson_drills from public, anon, authenticated;
revoke execute on function public.lessons_sync(text, jsonb) from public, anon, authenticated;
grant select, insert, update, delete on public.lesson_drills to service_role;
grant execute on function public.lessons_sync(text, jsonb) to service_role;
