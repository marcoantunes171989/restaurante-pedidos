-- Canonical structural inventory (read-only safe). No data dumps.
\pset format unaligned
\pset fieldsep '|'
\pset tuples_only on

SELECT 'META_PG_VERSION|' || version();
SELECT 'META_CURRENT_DB|' || current_database();
SELECT 'META_MC|' || count(*) FROM supabase_migrations.schema_migrations;
SELECT 'META_LAST|' || COALESCE(max(version::int)::text,'NONE') FROM supabase_migrations.schema_migrations;

SELECT 'SCHEMA|' || nspname
FROM pg_namespace
WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema'
ORDER BY 1;

SELECT 'EXTENSION|' || e.extname || '|' || e.extversion
FROM pg_extension e
ORDER BY 1;

SELECT 'TABLE|' || n.nspname || '.' || c.relname || '|owner=' || pg_get_userbyid(c.relowner)
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r'
  AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;

SELECT 'COLUMN|' || n.nspname || '.' || c.relname || '.' || a.attname
  || '|type=' || pg_catalog.format_type(a.atttypid, a.atttypmod)
  || '|notnull=' || a.attnotnull::text
  || '|default=' || COALESCE(pg_get_expr(ad.adbin, ad.adrelid), '')
FROM pg_attribute a
JOIN pg_class c ON c.oid = a.attrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_attrdef ad ON ad.adrelid = a.attrelid AND ad.adnum = a.attnum
WHERE a.attnum > 0 AND NOT a.attisdropped
  AND c.relkind = 'r'
  AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;

SELECT 'CONSTRAINT|' || n.nspname || '.' || c.relname || '.' || con.conname
  || '|type=' || con.contype::text
  || '|def=' || pg_get_constraintdef(con.oid)
FROM pg_constraint con
JOIN pg_class c ON c.oid = con.conrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;

SELECT 'INDEX|' || n.nspname || '.' || c.relname || '.' || i.relname
  || '|unique=' || ix.indisunique::text
  || '|def=' || pg_get_indexdef(ix.indexrelid)
FROM pg_index ix
JOIN pg_class i ON i.oid = ix.indexrelid
JOIN pg_class c ON c.oid = ix.indrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;

SELECT 'SEQUENCE|' || n.nspname || '.' || c.relname
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'S'
  AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;

SELECT 'VIEW|' || n.nspname || '.' || c.relname || '|kind=' || c.relkind::text
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind IN ('v','m')
  AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;

SELECT 'FUNCTION|' || n.nspname || '.' || p.proname
  || '(' || pg_get_function_identity_arguments(p.oid) || ')'
  || '|ret=' || pg_get_function_result(p.oid)
  || '|lang=' || l.lanname
  || '|secdef=' || p.prosecdef::text
  || '|vol=' || p.provolatile::text
  || '|owner=' || pg_get_userbyid(p.proowner)
  || '|cfg=' || COALESCE(array_to_string(p.proconfig, ','), '')
  || '|acl=' || COALESCE(p.proacl::text, '')
  || '|srcsha=' || md5(p.prosrc)
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_language l ON l.oid = p.prolang
WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
  AND p.prokind IN ('f','p')
ORDER BY 1;

SELECT 'TRIGGER|' || n.nspname || '.' || c.relname || '.' || t.tgname
  || '|enabled=' || t.tgenabled::text
  || '|def=' || pg_get_triggerdef(t.oid)
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;

SELECT 'POLICY|' || n.nspname || '.' || c.relname || '.' || pol.polname
  || '|cmd=' || pol.polcmd::text
  || '|roles=' || COALESCE(array_to_string(ARRAY(SELECT quote_ident(r.rolname) FROM pg_roles r WHERE r.oid = ANY(pol.polroles)), ','), '')
  || '|qual=' || COALESCE(pg_get_expr(pol.polqual, pol.polrelid), '')
  || '|with=' || COALESCE(pg_get_expr(pol.polwithcheck, pol.polrelid), '')
FROM pg_policy pol
JOIN pg_class c ON c.oid = pol.polrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
ORDER BY 1;

SELECT 'RLS|' || n.nspname || '.' || c.relname
  || '|rowsecurity=' || c.relrowsecurity::text
  || '|forcerowsecurity=' || c.relforcerowsecurity::text
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relkind = 'r'
  AND n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
ORDER BY 1;
