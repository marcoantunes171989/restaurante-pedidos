-- ============================================================
-- DEV ONLY — alinhamento de owner do schema public com HML/PROD.
--
-- HML/PROD: 100% dos objetos de public pertencem a `postgres`.
-- DEV local (restauração Strategy A): maioria pertence a `supabase_admin`,
-- o que faz o probe WFC-2 acusar OWNER_DRIFT e impede o role `postgres`
-- de aplicar migrations. Ver DR-OWNER-MODEL em
-- docs/dev/ANALISE_IGUALDADE_AMBIENTES.md.
--
-- Executar SOMENTE no Supabase local (127.0.0.1:54422) como supabase_admin.
-- Nunca em HML/PROD (lá já é postgres). Idempotente. Sem DML.
-- ============================================================
do $owner$
declare
  r record;
begin
  if current_setting('server_version_num')::int < 150000 then
    raise exception 'dev_owner_alignment: versão inesperada';
  end if;
  -- Somente conexão local (socket do container ou endereço loopback/privado).
  -- HML/PROD respondem com endereço público → aborta.
  if inet_server_addr() is not null
     and not (inet_server_addr() <<= inet '127.0.0.0/8' or inet_server_addr() <<= inet '::1/128'
              or inet_server_addr() <<= inet '10.0.0.0/8' or inet_server_addr() <<= inet '172.16.0.0/12'
              or inet_server_addr() <<= inet '192.168.0.0/16') then
    raise exception 'dev_owner_alignment: conexão não local (%) — somente DEV local', inet_server_addr();
  end if;

  -- tabelas, views, materialized views, foreign tables (índices/sequences OWNED BY acompanham)
  for r in
    select c.oid::regclass as obj, c.relkind
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p','v','m','f')
      and pg_get_userbyid(c.relowner) <> 'postgres'
  loop
    execute format('alter %s %s owner to postgres',
      case r.relkind when 'v' then 'view' when 'm' then 'materialized view' when 'f' then 'foreign table' else 'table' end,
      r.obj);
  end loop;

  -- sequences avulsas
  for r in
    select c.oid::regclass as obj
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'S' and pg_get_userbyid(c.relowner) <> 'postgres'
  loop
    execute format('alter sequence %s owner to postgres', r.obj);
  end loop;

  -- funções/procedures (exceto membros de extensão)
  for r in
    select p.oid::regprocedure as obj, p.prokind
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and pg_get_userbyid(p.proowner) <> 'postgres'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter %s %s owner to postgres', case r.prokind when 'p' then 'procedure' else 'function' end, r.obj);
  end loop;

  -- tipos avulsos (enum/domain)
  for r in
    select t.oid::regtype as obj, t.typtype
    from pg_type t join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typtype in ('e','d') and pg_get_userbyid(t.typowner) <> 'postgres'
  loop
    execute format('alter %s %s owner to postgres', case r.typtype when 'd' then 'domain' else 'type' end, r.obj);
  end loop;
end
$owner$;
