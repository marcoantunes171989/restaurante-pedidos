-- ════════════════════════════════════════════════════════════════════════
--  271_comandas_status_e_pedido_atual.sql — Comanda como entidade com
--  estado próprio (seção 8/3.3 da especificação "PDV Premium V3").
--
--  tab_comandas (migration 019) já existe e já funciona como o registro de
--  comandas válidas da loja (código, ativo/inativo) — NÃO é uma tabela
--  nova. O que faltava para a aba "Comandas" da V3 (seção 3.3) é o ESTADO
--  da comanda: está livre ou em uso, e por qual pedido agora.
--
--  `pedido_atual_ref` é texto solto (não FK), de propósito: o PDV hoje já
--  casa comanda com pedido por `command`/`chaveConta` em texto (ver
--  pdvHelpers.js, `ehPedidoExterno`/`chaveConta`), não por uma tabela de
--  pedidos relacional nestas migrations — orders/pedidos vivem numa API
--  própria (ver "[api-local]" no app), não em tab_pedidos. Criar uma FK
--  para uma tabela que não existe aqui quebraria a migration; uma FK para
--  a tabela errada seria pior ainda. Texto solto mantém a mesma garantia
--  que o PDV já tem hoje (nenhuma), sem inventar uma relação que não existe.
--
--  Tudo aditivo e idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_comandas') is null then
    raise exception 'precheck 271: falta a migration 019 (tab_comandas); nada foi alterado.';
  end if;
end $$;

alter table public.tab_comandas
  add column if not exists status text not null default 'livre',
  add column if not exists pedido_atual_ref text,
  add column if not exists atualizado_em timestamptz not null default now();

do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'tab_comandas_status_valido'
  ) then
    alter table public.tab_comandas
      add constraint tab_comandas_status_valido check (status in ('livre', 'aberta'));
  end if;
end $$;

-- Toda comanda sem pedido_atual_ref é "livre" por definição — nunca "aberta" sem pedido.
update public.tab_comandas set status = 'livre' where pedido_atual_ref is null and status <> 'livre';

create index if not exists idx_comandas_loja_status on public.tab_comandas (loja_id, status);

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_comandas' and column_name = 'status') as tem_status,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_comandas' and column_name = 'pedido_atual_ref') as tem_pedido_atual_ref,
  not exists (select 1 from public.tab_comandas where status not in ('livre', 'aberta')) as status_sempre_valido;

-- Rollback:
-- drop index if exists idx_comandas_loja_status;
-- alter table public.tab_comandas drop constraint if exists tab_comandas_status_valido;
-- alter table public.tab_comandas
--   drop column if exists atualizado_em,
--   drop column if exists pedido_atual_ref,
--   drop column if exists status;
