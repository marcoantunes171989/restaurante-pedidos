-- ════════════════════════════════════════════════════════════
--  231 — Execução automática de migrations no PROD (RELEASE-AUTO-07).
--
--  Rodar SÓ no PROD. Depende da 172 (tab_sistema_status, só pelo padrão
--  de projeto — não é usada aqui) e segue EXATAMENTE o mesmo padrão de
--  confiança da 174 (app_release_prod_status): o servidor do HML só tem
--  a chave anon do PROD, nunca uma senha de banco. Estas duas funções
--  são chamáveis por anon, MAS exigem uma chave de release separada
--  (p_chave, conferida por hash em tab_release_migracao_chave — uma
--  chave DIFERENTE da 174, porque esta aqui pode rodar DDL/DML, não só
--  ler contagens).
--
--  app_release_migration_apply:  roda o SQL de uma migration (já
--    validada no servidor como vinda do repositório, no SHA da
--    homologação, com confirmação do operador na tela). Uma chamada de
--    função é uma transação só — se o SQL falhar no meio, nada fica
--    aplicado, sem precisar de rollback manual.
--  app_release_migration_rollback: roda o SQL de rollback (bloco
--    "-- Rollback:" do cabeçalho da migration) para desfazer uma
--    migration já aplicada, se o deploy de código falhar depois.
--
--  Toda chamada fica registrada em tab_release_migracao_log (arquivo,
--  tipo, sucesso, erro) — nunca silenciosa.
--
--  A chave em si NÃO fica neste arquivo. Depois de rodar esta migration,
--  rode o script separado (fora do repositório) que grava o hash:
--    insert into public.tab_release_migracao_chave (id, chave_hash)
--    values (1, '<hash>')
--    on conflict (id) do update set chave_hash = excluded.chave_hash, atualizado_em = now();
--
--  Idempotente.
--
--  Rollback:
--    drop function if exists public.app_release_migration_rollback(text, text, text);
--    drop function if exists public.app_release_migration_apply(text, text, text);
--    drop table if exists public.tab_release_migracao_log;
--    drop table if exists public.tab_release_migracao_chave;
-- ════════════════════════════════════════════════════════════

create table if not exists public.tab_release_migracao_chave (
  id smallint primary key default 1,
  chave_hash text not null,
  atualizado_em timestamptz not null default now(),
  constraint tab_release_migracao_chave_linha_unica check (id = 1),
  constraint tab_release_migracao_chave_hash_formato check (chave_hash ~ '^[0-9a-f]{64}$')
);

comment on table public.tab_release_migracao_chave is
  'Linha única: hash SHA-256 da chave que o servidor do HML usa para app_release_migration_apply/rollback. Separada da chave de app_release_prod_status (174) — blast radius menor se uma delas vazar. Sem acesso para anon/authenticated.';

alter table public.tab_release_migracao_chave enable row level security;
revoke all on table public.tab_release_migracao_chave from public, anon, authenticated;

create table if not exists public.tab_release_migracao_log (
  id bigint generated always as identity primary key,
  arquivo text not null,
  tipo text not null,
  sucesso boolean not null,
  erro text null,
  criado_em timestamptz not null default now(),
  constraint tab_release_migracao_log_arquivo_formato check (arquivo ~ '^[0-9]{3,4}_[a-z0-9_-]{1,80}\.sql$'),
  constraint tab_release_migracao_log_tipo_check check (tipo in ('apply', 'rollback'))
);

comment on table public.tab_release_migracao_log is
  'Auditoria de toda execução automática de migration/rollback no PROD via RELEASE-AUTO-07. Sem acesso para anon/authenticated.';

create index if not exists tab_release_migracao_log_arquivo_idx
  on public.tab_release_migracao_log (arquivo, criado_em desc);

alter table public.tab_release_migracao_log enable row level security;
revoke all on table public.tab_release_migracao_log from public, anon, authenticated;

create or replace function public.app_release_migration_apply(p_chave text, p_arquivo text, p_sql text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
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

  select exists(
    select 1 from public.tab_release_migracao_log
    where arquivo = p_arquivo and tipo = 'apply' and sucesso = true
  ) into v_ja_aplicada;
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

create or replace function public.app_release_migration_rollback(p_chave text, p_arquivo text, p_sql text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hash text;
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

  begin
    execute p_sql;
  exception when others then
    insert into public.tab_release_migracao_log (arquivo, tipo, sucesso, erro)
    values (p_arquivo, 'rollback', false, sqlerrm);
    return jsonb_build_object('ok', false, 'erro', sqlerrm);
  end;

  insert into public.tab_release_migracao_log (arquivo, tipo, sucesso)
  values (p_arquivo, 'rollback', true);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.app_release_migration_rollback(text, text, text) from public;
grant execute on function public.app_release_migration_rollback(text, text, text) to anon, authenticated;
