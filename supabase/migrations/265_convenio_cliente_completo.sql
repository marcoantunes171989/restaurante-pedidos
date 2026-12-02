-- ════════════════════════════════════════════════════════════════════════
--  265_convenio_cliente_completo.sql — Convênio: empresa por CPF (pessoa
--  física) + cadastro de cliente mais completo (endereço) + vínculos
--  familiares entre clientes de uma mesma empresa conveniada.
--
--  Pedido do usuário: permitir cadastrar a "empresa conveniada" usando CPF
--  (a própria pessoa física é o convênio e o cliente), ampliar "Vincular
--  cliente" para incluir nome/telefone/CPF opcional/endereço completo
--  (hoje só localiza por telefone, sem nome nem endereço — ver
--  VincularClienteConvenioModal em src/App.jsx), e permitir vínculos
--  familiares (pai/mãe/filho/cônjuge/outro) entre clientes da mesma
--  empresa, para controle no momento da venda.
--
--  Tudo aditivo e idempotente. Requer a 258 (tab_empresas_convenio,
--  tab_clientes.empresa_convenio_id/documento).
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_empresas_convenio') is null
     or to_regclass('public.tab_clientes') is null then
    raise exception 'precheck 265: falta a migration 258 (tab_empresas_convenio); nada foi alterado.';
  end if;
end $$;

-- ── Empresa conveniada: aceitar CPF (pessoa física) além de CNPJ ───────
alter table public.tab_empresas_convenio
  add column if not exists documento_tipo text not null default 'cnpj' check (documento_tipo in ('cnpj', 'cpf')),
  add column if not exists cpf text;

alter table public.tab_empresas_convenio alter column cnpj drop not null;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tab_empresas_convenio_documento_ck') then
    alter table public.tab_empresas_convenio
      add constraint tab_empresas_convenio_documento_ck
      check ((documento_tipo = 'cnpj' and cnpj is not null and cnpj <> '')
          or (documento_tipo = 'cpf' and cpf is not null and cpf <> ''));
  end if;
end $$;

-- Backfill: toda empresa já cadastrada até aqui tem CNPJ (coluna era NOT NULL).
update public.tab_empresas_convenio set documento_tipo = 'cnpj' where documento_tipo is null;

-- ── Cliente: endereço completo (mesmo formato jsonb do endereço da empresa/NF-e) ──
alter table public.tab_clientes
  add column if not exists endereco jsonb;

-- ── Vínculos familiares entre clientes (pai/mãe/filho/cônjuge/outro) ───
create table if not exists public.tab_clientes_vinculos (
  id            bigint primary key generated always as identity,
  loja_id       bigint references public.tab_lojas(id),
  cliente_id    bigint not null references public.tab_clientes(id) on delete cascade,
  parente_id    bigint not null references public.tab_clientes(id) on delete cascade,
  tipo_vinculo  text not null check (tipo_vinculo in ('pai', 'mae', 'filho', 'conjuge', 'outro')),
  criado_em     timestamptz not null default now(),
  constraint tab_clientes_vinculos_nao_consigo_mesmo check (cliente_id <> parente_id),
  constraint tab_clientes_vinculos_unico unique (cliente_id, parente_id)
);
create index if not exists idx_clientes_vinculos_cliente on public.tab_clientes_vinculos (cliente_id);
create index if not exists idx_clientes_vinculos_parente on public.tab_clientes_vinculos (parente_id);

alter table public.tab_clientes_vinculos enable row level security;
drop policy if exists "clientes_vinculos_all" on public.tab_clientes_vinculos;
create policy "clientes_vinculos_all" on public.tab_clientes_vinculos for all using (true) with check (true);
-- Mesmo padrão de permissão de tab_empresas_convenio/tab_fechamento_convenio (258) — RLS
-- "using(true)" já controla o acesso; sem o grant explícito a tabela nova fica sem
-- privilégio nenhum e authenticated recebe "permission denied" mesmo passando pela RLS.
grant select, insert, update, delete on public.tab_clientes_vinculos to authenticated, anon;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'tab_clientes_vinculos') then
    alter publication supabase_realtime add table public.tab_clientes_vinculos;
  end if;
end $$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_empresas_convenio' and column_name = 'documento_tipo') as empresa_aceita_cpf,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_clientes' and column_name = 'endereco') as cliente_tem_endereco,
  exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'tab_clientes_vinculos') as tabela_vinculos_familiares;

-- Rollback:
-- drop table if exists public.tab_clientes_vinculos;
-- alter table public.tab_clientes drop column if exists endereco;
-- alter table public.tab_empresas_convenio
--   drop constraint if exists tab_empresas_convenio_documento_ck,
--   alter column cnpj set not null,
--   drop column if exists cpf,
--   drop column if exists documento_tipo;
