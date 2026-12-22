-- Backup: junta todas as tabelas dos jogadores num JSON (o Worker guarda uma cópia por dia, fora do Supabase) e volta uma cópia.
-- As tabelas são descobertas na hora: tabela nova entra no backup sozinha. app_state fica fora (é o estado da mudança do KV).

-- Tabelas na ordem de gravar: as que são referenciadas por outras vêm antes.
create function public.backup_tables() returns text[]
language plpgsql stable set search_path = '' as $$
declare
  done text[] := '{}';
  ready text[];
begin
  loop
    select array_agg(c.relname::text order by c.relname) into ready
    from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'app_state' and c.relname <> all (done)
      and not exists (
        select 1 from pg_catalog.pg_constraint k join pg_catalog.pg_class p on p.oid = k.confrelid
        where k.contype = 'f' and k.conrelid = c.oid and k.confrelid <> c.oid
          and p.relnamespace = c.relnamespace and p.relname <> all (done));
    exit when ready is null;
    done := done || ready;
  end loop;
  if cardinality(done) <> (select count(*) from pg_catalog.pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname <> 'app_state') then
    raise exception 'Há tabelas que dependem uma da outra em círculo: o backup não sabe a ordem.';
  end if;
  return done;
end $$;

-- { tabela: [linhas] }
create function public.backup_dump() returns json
language plpgsql stable set search_path = '' as $$
declare
  t text;
  part json;
  parts text[] := '{}';
begin
  foreach t in array public.backup_tables() loop
    execute format('select coalesce(json_agg(x), ''[]'') from public.%I x', t) into part;
    parts := parts || (to_json(t)::text || ':' || part::text);
  end loop;
  return ('{' || array_to_string(parts, ',') || '}')::json;
end $$;

-- Troca o conteúdo das tabelas pelo da cópia, tudo ou nada. Tabela ou coluna criada depois da cópia fica com o valor padrão.
create function public.backup_restore(p_data json) returns void
language plpgsql set search_path = '' as $$
declare
  tables text[] := public.backup_tables();
  t text;
  col text;
  cols text;
  seq text;
  part json;
begin
  if json_array_length(p_data -> 'accounts') is null then raise exception 'Cópia inválida.'; end if;
  for i in reverse cardinality(tables) .. 1 loop
    if p_data -> tables[i] is not null then execute format('delete from public.%I where true', tables[i]); end if;
  end loop;
  foreach t in array tables loop
    part := p_data -> t;
    continue when part is null or json_array_length(part) = 0;
    select string_agg(quote_ident(attname), ', ' order by attnum) into cols
    from pg_catalog.pg_attribute
    where attrelid = format('public.%I', t)::regclass and attnum > 0 and not attisdropped and attgenerated = ''
      and attname in (select json_object_keys(part -> 0));
    execute format('insert into public.%I (%s) overriding system value select %s from json_populate_recordset(null::public.%I, $1)', t, cols, cols, t) using part;
    -- Os próximos números automáticos continuam depois dos que voltaram.
    for col in select attname from pg_catalog.pg_attribute where attrelid = format('public.%I', t)::regclass and attidentity <> '' loop
      seq := pg_get_serial_sequence(format('public.%I', t), col);
      execute format('select setval(%L::regclass, greatest(max(%I), nextval(%L::regclass))) from public.%I', seq, col, seq, t);
    end loop;
  end loop;
end $$;

revoke execute on function public.backup_tables(), public.backup_dump(), public.backup_restore(json) from public, anon, authenticated;
grant execute on function public.backup_tables(), public.backup_dump(), public.backup_restore(json) to service_role;
grant update on all sequences in schema public to service_role;
alter default privileges in schema public grant all on sequences to service_role;
