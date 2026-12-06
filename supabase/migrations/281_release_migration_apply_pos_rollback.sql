-- ════════════════════════════════════════════════════════════════════════
--  281 — Corrige "já aplicada" do executor de migrations do PROD (231) para
--  considerar um rollback POSTERIOR.
--
--  BUG (achado em 06/12/2026, ao investigar por que a 2ª tentativa de
--  publicação em PROD não reaplicou as migrations 276-279 depois de a 1ª
--  tentativa ter falhado e revertido tudo):
--
--  app_release_migration_apply (migration 231) decidia "já aplicada" assim:
--    select exists(
--      select 1 from public.tab_release_migracao_log
--      where arquivo = p_arquivo and tipo = 'apply' and sucesso = true
--    ) into v_ja_aplicada;
--  Isso pergunta só "alguma vez já existiu um apply bem-sucedido pra esse
--  arquivo" — tab_release_migracao_log é só INSERT (nunca UPDATE/DELETE),
--  então essa linha de sucesso nunca "expira". Quando uma release falha
--  DEPOIS de aplicar migrations e elas são revertidas (app_release_
--  migration_rollback, rodando de verdade o bloco "-- Rollback:" e também
--  só dando INSERT no mesmo log, com tipo='rollback'), a função nunca olha
--  esse rollback — na tentativa seguinte, o apply acha a linha de sucesso
--  ANTIGA, devolve {ok:false, erro:'ja_aplicada'}, e o cliente
--  (server/release-prod-migrate.js) trata isso como sucesso silencioso
--  (jaAplicada:true) e NUNCA roda o SQL de novo. Resultado: a release
--  inteira "passa" verde, mas o efeito da migration ficou revertido e sem
--  voltar — foi exatamente o que aconteceu com 276 (autorizadores de
--  caixa), 277 e 278 (fechamento cego/conferência tesouraria) e a 279
--  (login por CNPJ) na publicação de 06/12/2026 (845e293 falhou e reverteu;
--  947df53, a tentativa seguinte, "passou" sem reaplicar — as 4 precisaram
--  ser reaplicadas manualmente). O próprio código já documentava um caso
--  parecido (comentário sobre a 241 em 2026-11-30, aí por alguém desfazer
--  manualmente — agora o próprio rollback automático caiu na mesma lacuna).
--
--  CORREÇÃO: olhar só a ÚLTIMA linha de log daquele arquivo (por
--  criado_em/id, não só "existe alguma"). "Já aplicada" só quando essa
--  última linha for um apply bem-sucedido — um rollback bem-sucedido DEPOIS
--  reabre a possibilidade de aplicar de novo. Sem mudar a chave de acesso,
--  os grants, nem o contrato (parâmetros/retorno) da função — só a decisão
--  de pular ou não o SQL.
--
--  Aditivo e idempotente (create or replace function). Não altera dados em
--  tab_release_migracao_log nem tab_release_migracao_chave.
-- ════════════════════════════════════════════════════════════════════════

do $$
begin
  if to_regprocedure('public.app_release_migration_apply(text, text, text)') is null
     or to_regclass('public.tab_release_migracao_log') is null then
    raise exception 'precheck 281: app_release_migration_apply(text,text,text) ou tab_release_migracao_log ausente (aplique 231 antes).';
  end if;
end $$;

create or replace function public.app_release_migration_apply(p_chave text, p_arquivo text, p_sql text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
  v_ultimo_tipo text;
  v_ultimo_sucesso boolean;
  v_ja_aplicada boolean;
begin
  select chave_hash into v_hash from public.tab_release_migracao_chave where id = 1;
  if v_hash is null
     or p_chave is null
     or char_length(p_chave) < 32
     or encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') <> v_hash then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_arquivo is null or p_arquivo !~ '^[0-9]{3,4}_[a-z0-9_-]{1,80}\.sql$' then
    return jsonb_build_object('ok', false, 'erro', 'arquivo_invalido');
  end if;
  if p_sql is null or btrim(p_sql) = '' then
    return jsonb_build_object('ok', false, 'erro', 'sql_vazio');
  end if;

  -- "Já aplicada" olha só a ÚLTIMA linha de log deste arquivo — um rollback
  -- bem-sucedido DEPOIS de um apply bem-sucedido reabre a aplicação (ver
  -- cabeçalho da 281). Sem linha nenhuma, segue como "não aplicada".
  select l.tipo, l.sucesso
    into v_ultimo_tipo, v_ultimo_sucesso
    from public.tab_release_migracao_log l
   where l.arquivo = p_arquivo
   order by l.criado_em desc, l.id desc
   limit 1;
  v_ja_aplicada := coalesce(v_ultimo_tipo = 'apply' and v_ultimo_sucesso = true, false);
  if v_ja_aplicada then
    return jsonb_build_object('ok', false, 'erro', 'ja_aplicada');
  end if;

  begin
    execute p_sql;
  exception when others then
    insert into public.tab_release_migracao_log (arquivo, tipo, sucesso, erro)
    values (p_arquivo, 'apply', false, sqlerrm);
    return jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;

  insert into public.tab_release_migracao_log (arquivo, tipo, sucesso)
  values (p_arquivo, 'apply', true);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.app_release_migration_apply(text, text, text) from public;
grant execute on function public.app_release_migration_apply(text, text, text) to anon, authenticated;
comment on function public.app_release_migration_apply(text, text, text) is
  'Aplica uma migration no PROD via automação de release (RELEASE-AUTO-07). "Já aplicada" considera só a ÚLTIMA linha de log do arquivo — um rollback bem-sucedido depois de um apply reabre a aplicação (corrigido na 281; ver seu cabeçalho). SECURITY DEFINER; exige p_chave (RELEASE_PROD_MIGRATE_KEY) por hash.';

notify pgrst, 'reload schema';

-- Conferência (não altera nada): deve devolver true.
-- select proname from pg_proc where proname = 'app_release_migration_apply';

-- Rollback:
-- create or replace function public.app_release_migration_apply(p_chave text, p_arquivo text, p_sql text)
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public
-- as $$
-- declare
--   v_hash text;
--   v_ja_aplicada boolean;
-- begin
--   select chave_hash into v_hash from public.tab_release_migracao_chave where id = 1;
--   if v_hash is null
--      or p_chave is null
--      or char_length(p_chave) < 32
--      or encode(sha256(convert_to(p_chave, 'UTF8')), 'hex') <> v_hash then
--     raise exception 'forbidden' using errcode = '42501';
--   end if;
--   if p_arquivo is null or p_arquivo !~ '^[0-9]{3,4}_[a-z0-9_-]{1,80}\.sql$' then
--     return jsonb_build_object('ok', false, 'erro', 'arquivo_invalido');
--   end if;
--   if p_sql is null or btrim(p_sql) = '' then
--     return jsonb_build_object('ok', false, 'erro', 'sql_vazio');
--   end if;
--   select exists(
--     select 1 from public.tab_release_migracao_log
--     where arquivo = p_arquivo and tipo = 'apply' and sucesso = true
--   ) into v_ja_aplicada;
--   if v_ja_aplicada then
--     return jsonb_build_object('ok', false, 'erro', 'ja_aplicada');
--   end if;
--   begin
--     execute p_sql;
--   exception when others then
--     insert into public.tab_release_migracao_log (arquivo, tipo, sucesso, erro)
--     values (p_arquivo, 'apply', false, sqlerrm);
--     return jsonb_build_object('ok', false, 'erro', sqlerrm);
--   end;
--   insert into public.tab_release_migracao_log (arquivo, tipo, sucesso)
--   values (p_arquivo, 'apply', true);
--   return jsonb_build_object('ok', true);
-- end;
-- $$;
