-- Destaques e desafios entre amigos saíram do app (30/12/2026). Os prazos da política de privacidade só eram
-- aplicados quando alguém usava essas funções; agora a limpeza diária cuida deles, com os mesmos prazos.
create or replace function public.daily_cleanup() returns void
language sql set search_path = '' as $$
  delete from public.deck_inbox where sent_at < now() - interval '30 days';
  delete from public.suspensions where until < now() or (account is null and browsers = '{}');
  delete from public.group_messages where sent_at < now() - interval '90 days';
  delete from public.highlights where created_at < now() - interval '180 days'
    or (status = 'pending' and created_at < now() - interval '7 days');
  delete from public.challenges where created_at < now() - interval '1 year';
$$;

revoke execute on function public.daily_cleanup() from public, anon, authenticated;
grant execute on function public.daily_cleanup() to service_role;
