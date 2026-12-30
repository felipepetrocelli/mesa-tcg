-- Anotações por confronto: o que o jogador escreveu contra cada Líder.
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

create table public.matchup_notes (
  account text not null references public.accounts on delete cascade,
  foe text not null,
  mine text not null default '',
  body text not null check (body <> '' and length(body) <= 4000),
  rev bigint not null,
  primary key (account, foe, mine)
);
comment on table public.matchup_notes is 'Anotações por confronto. foe = Líder do oponente; mine = meu Líder (vazio: qualquer um); rev = versão (hora da mudança, em ms).';
alter table public.matchup_notes enable row level security;

-- Grava as mudanças e devolve todas as anotações da conta, da mais nova para a mais antiga.
-- Cada mudança diz em qual versão se baseia (rev). Se outro aparelho gravou depois, ela não entra: o app junta os textos e manda de novo.
-- Texto vazio apaga. Teto de 500 por conta.
create function public.notes_sync(p_name text, p_rows jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  r record;
  cur bigint;
begin
  -- Um aparelho por vez na mesma conta.
  perform 1 from public.accounts where name = p_name for update;
  for r in select * from jsonb_to_recordset(p_rows) as x(foe text, mine text, text text, rev bigint) loop
    select n.rev into cur from public.matchup_notes n where n.account = p_name and n.foe = r.foe and n.mine = r.mine;
    continue when coalesce(cur, 0) <> r.rev;
    if r.text = '' then
      delete from public.matchup_notes n where n.account = p_name and n.foe = r.foe and n.mine = r.mine;
    elsif cur is not null then
      update public.matchup_notes n set body = r.text, rev = greatest(cur + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)
      where n.account = p_name and n.foe = r.foe and n.mine = r.mine;
    elsif (select count(*) from public.matchup_notes n where n.account = p_name) < 500 then
      insert into public.matchup_notes (account, foe, mine, body, rev)
      values (p_name, r.foe, r.mine, r.text, (extract(epoch from clock_timestamp()) * 1000)::bigint);
    end if;
  end loop;
  return (select coalesce(jsonb_agg(jsonb_build_object('foe', n.foe, 'mine', n.mine, 'text', n.body, 'rev', n.rev) order by n.rev desc), '[]')
    from public.matchup_notes n where n.account = p_name);
end $$;

revoke all on public.matchup_notes from public, anon, authenticated;
revoke execute on function public.notes_sync(text, jsonb) from public, anon, authenticated;
grant select, insert, update, delete on public.matchup_notes to service_role;
grant execute on function public.notes_sync(text, jsonb) to service_role;
