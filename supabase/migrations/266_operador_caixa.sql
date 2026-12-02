-- ════════════════════════════════════════════════════════════════════════
--  266_operador_caixa.sql — Cadastro de operador de caixa (pessoa física
--  que opera o PDV), separado do usuário administrativo (login por
--  e-mail/senha em tab_usuarios).
--
--  Pedido do usuário: poder registrar quem abriu e quem fechou cada sessão
--  de caixa por um nome + código curto (sem precisar de login completo), e
--  usar essa identidade no cupom da NFC-e (campo "Operador", migration 265)
--  em vez do usuário do painel.
--
--  tab_operadores_caixa segue o MESMO padrão de RLS das demais tabelas
--  operacionais por loja (migration 048: `app_is_super() or loja_id =
--  app_loja_id()`), não o padrão permissivo das tabelas de Convênio —
--  é dado operacional sensível da loja, não um cadastro auxiliar aberto.
--
--  Tudo aditivo e idempotente. Requer a 042 (tab_caixas).
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_caixas') is null
     or to_regprocedure('public.app_is_super()') is null
     or to_regprocedure('public.app_loja_id()') is null then
    raise exception 'precheck 266: falta a migration 042 (tab_caixas) ou as funções app_is_super/app_loja_id; nada foi alterado.';
  end if;
end $$;

create table if not exists public.tab_operadores_caixa (
  id        bigint primary key generated always as identity,
  loja_id   bigint not null references public.tab_lojas(id),
  nome      text not null,
  codigo    text not null,
  ativo     boolean not null default true,
  criado_em timestamptz not null default now(),
  constraint tab_operadores_caixa_codigo_unico unique (loja_id, codigo)
);
create index if not exists idx_operadores_caixa_loja on public.tab_operadores_caixa (loja_id);

alter table public.tab_operadores_caixa enable row level security;
drop policy if exists "rls_loja_tab_operadores_caixa" on public.tab_operadores_caixa;
create policy "rls_loja_tab_operadores_caixa" on public.tab_operadores_caixa
  for all using (public.app_is_super() or loja_id = public.app_loja_id())
  with check (public.app_is_super() or loja_id = public.app_loja_id());

-- Mesmo problema encontrado na migration 265: tabela nova criada fora do
-- pipeline oficial de migration não herda o GRANT padrão do projeto —
-- sem isso, authenticated recebe "permission denied" mesmo passando pela RLS.
grant select, insert, update, delete on public.tab_operadores_caixa to authenticated;

-- ── tab_caixas: quem abriu/fechou a sessão (operador físico, não o usuário do painel) ──
alter table public.tab_caixas
  add column if not exists operador_abertura_id bigint references public.tab_operadores_caixa(id),
  add column if not exists operador_fechamento_id bigint references public.tab_operadores_caixa(id);

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'tab_operadores_caixa') as tabela_operadores_caixa,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_caixas' and column_name = 'operador_abertura_id') as caixa_tem_operador_abertura,
  has_table_privilege('authenticated', 'public.tab_operadores_caixa', 'insert') as authenticated_pode_cadastrar;

-- Rollback:
-- alter table public.tab_caixas
--   drop column if exists operador_fechamento_id,
--   drop column if exists operador_abertura_id;
-- drop table if exists public.tab_operadores_caixa;
