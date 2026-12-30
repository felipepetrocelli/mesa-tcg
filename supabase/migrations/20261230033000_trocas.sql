-- Trocas entre amigos: quem tem repetida a carta que falta ao outro.
-- Só acrescenta: o site que está no ar continua funcionando antes e depois desta migração.

create table public.trade_shares (
  account text primary key references public.accounts on delete cascade,
  since timestamptz not null default now()
);
comment on table public.trade_shares is 'Quem ligou as trocas entre amigos. Sem linha aqui, a coleção da conta não entra na comparação de ninguém.';
alter table public.trade_shares enable row level security;

create function public.trades_set(p_name text, p_on boolean) returns void
language plpgsql set search_path = '' as $$
begin
  if p_on then insert into public.trade_shares (account) values (p_name) on conflict do nothing;
  else delete from public.trade_shares where account = p_name;
  end if;
end $$;

-- Por conta e carta (código base): quantas tem e quantas pede o deck dela que mais usa a carta.
create function public.trade_cards(p_names text[]) returns table (account text, card text, have int, need int)
language sql stable set search_path = '' as $$
  with owned as (
    select c.account, k.key as card, k.value::int as n
    from public.collections c, jsonb_each_text(c.cards) k where c.account = any (p_names)
  ), asked as (
    select d.account, d.pos, split_part(k.key, '_', 1) as card, sum(k.value::int) as n
    from public.decks d,
      json_each_text(case when json_typeof(d.data -> 'cards') = 'object' then d.data -> 'cards' else '{}' end) k
    where d.account = any (p_names) and k.value ~ '^[0-9]{1,2}$' and k.key ~ '^[A-Z0-9]{1,6}-[0-9]{3}(_|$)'
    group by 1, 2, 3
    union all
    select d.account, d.pos, split_part(d.leader, '_', 1), 1
    from public.decks d where d.account = any (p_names) and d.leader ~ '^[A-Z0-9]{1,6}-[0-9]{3}(_|$)'
  ), needs as (
    select a.account, a.card, max(a.n)::int as n from asked a where a.n > 0 group by 1, 2
  )
  select coalesce(o.account, q.account), coalesce(o.card, q.card), coalesce(o.n, 0), coalesce(q.n, 0)
  from owned o full join needs q on q.account = o.account and q.card = o.card
$$;

-- Compara a conta com os amigos. Só entram amigos que têm um ao outro na lista e que ligaram as trocas, os dois.
-- Repetida: o que passa de 1 cópia e do que os decks da pessoa usam. Falta: não tem nenhuma, ou tem menos do que um deck pede.
-- Sai daqui só a carta que serve de troca, nunca a coleção inteira. n = quantas sobram; need = quantas faltam para um deck (0 = só não tem).
create function public.trades_get(p_name text) returns jsonb
language sql stable set search_path = '' as $$
  with fr as materialized (
    select f.friend as who, coalesce(c.cards <> '{}', false) as marked
    from public.friendships f
    join public.friendships b on b.account = f.friend and b.friend = f.account
    join public.trade_shares s on s.account = f.friend
    left join public.collections c on c.account = f.friend
    where f.account = p_name
      and exists (select 1 from public.trade_shares where account = p_name)
      and not exists (select 1 from public.suspensions x where x.account in (f.friend, p_name) and (x.until is null or x.until > now()))
  ), cards as materialized (
    select * from public.trade_cards(array(select who from fr where marked) || p_name)
  ), me as materialized (
    select * from cards where account = p_name
      and exists (select 1 from public.collections c where c.account = p_name and c.cards <> '{}')
  ), get as (
    select t.account as who, t.card, t.have - greatest(1, t.need) as n, greatest(0, coalesce(m.need - m.have, 0)) as need
    from cards t left join me m on m.card = t.card
    where t.account <> p_name and t.have > greatest(1, t.need) and (coalesce(m.have, 0) = 0 or m.need > m.have)
      and exists (select 1 from me)
  ), give as (
    select fr.who, m.card, m.have - greatest(1, m.need) as n, greatest(0, coalesce(t.need - t.have, 0)) as need
    from me m cross join fr left join cards t on t.account = fr.who and t.card = m.card
    where fr.marked and m.have > greatest(1, m.need) and (coalesce(t.have, 0) = 0 or t.need > t.have)
  )
  select jsonb_build_object(
    'on', exists (select 1 from public.trade_shares where account = p_name),
    'friends', coalesce((select jsonb_agg(jsonb_build_object('user', fr.who, 'marked', fr.marked,
      'get', coalesce((select jsonb_agg(jsonb_build_object('id', g.card, 'n', g.n, 'need', g.need) order by g.need desc, g.card) from get g where g.who = fr.who), '[]'),
      'give', coalesce((select jsonb_agg(jsonb_build_object('id', g.card, 'n', g.n, 'need', g.need) order by g.need desc, g.card) from give g where g.who = fr.who), '[]')
    ) order by fr.who) from fr), '[]'))
$$;

-- ---------------------------------------------------------------- permissões: só o servidor

revoke all on public.trade_shares from public, anon, authenticated;
revoke execute on function public.trades_set(text, boolean), public.trade_cards(text[]), public.trades_get(text) from public, anon, authenticated;
grant select, insert, update, delete on public.trade_shares to service_role;
grant execute on function public.trades_set(text, boolean), public.trade_cards(text[]), public.trades_get(text) to service_role;
