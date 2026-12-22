-- Liga: quem perdeu pode confirmar a partida dias depois (ranking confiável). Ela chega com a hora em que foi jogada,
-- então "é a mesma partida" compara a distância entre as horas, e não só se já existe uma mais nova.
create or replace function public.league_loss(p_loser text, p_winner text, p_row jsonb, p_code text default null) returns jsonb
language plpgsql set search_path = '' as $$
declare
  l record;
  at_ timestamptz := public.from_ms((p_row ->> 'at')::bigint);
  out_ jsonb := '[]';
begin
  for l in
    select code, name, per_pair from public.leagues
    where (p_code is null or code = p_code) and ends_at > now()
      and exists (select 1 from public.league_members where league = code and account = p_loser)
      and exists (select 1 from public.league_members where league = code and account = p_winner)
    order by code for update
  loop
    continue when (select count(*) from public.league_games where league = l.code
      and ((loser = p_loser and winner = p_winner) or (loser = p_winner and winner = p_loser))) >= l.per_pair;
    -- Marcada à mão logo depois da partida no app (ou o contrário): é a mesma.
    continue when exists (select 1 from public.league_games g where g.league = l.code and g.loser = p_loser and g.winner = p_winner
      and abs(extract(epoch from g.played_at - at_)) < case when g.manual or p_code is not null then 600 else 30 end);
    insert into public.league_games (league, loser, winner, played_at, leader, opp_leader, turns, manual)
    values (l.code, p_loser, p_winner, at_, coalesce(p_row ->> 'leader', ''), coalesce(p_row ->> 'oppLeader', ''),
      coalesce((p_row ->> 'turns')::int, 0), p_code is not null);
    out_ := out_ || to_jsonb(l.name);
  end loop;
  return out_;
end $$;
