-- ════════════════════════════════════════════════════════════
--  317 — Pedido externo: chave de agrupamento do cliente em coluna própria
--
--  Pedido externo (cardápio, WhatsApp, PDV delivery) não tem comanda de verdade: o sistema grava
--  "EXT-" + 6 últimos dígitos do telefone em tab_pedidos.comanda só para juntar os pedidos do mesmo
--  cliente. Essa chave não é comanda e não aparece nas telas. Agora o SERVIDOR também grava a
--  mesma chave em tab_pedidos.grupo_cliente (coluna que diz o que ela é).
--
--  Sem risco: tab_pedidos.comanda continua exatamente como está (as funções de criar pedido, baixa,
--  despacho, WhatsApp e consulta do cliente não mudam). Pedidos antigos NÃO são alterados (um UPDATE
--  mudaria atualizado_em e dispararia avisos); a tela usa o prefixo EXT- como alternativa neles.
--  Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop trigger if exists trg_pedido_grupo_cliente on public.tab_pedidos;
-- drop function if exists public.fn_pedido_grupo_cliente();
-- drop index if exists public.tab_pedidos_grupo_cliente_idx;
-- alter table public.tab_pedidos drop column if exists grupo_cliente;

begin;

alter table public.tab_pedidos add column if not exists grupo_cliente text;

comment on column public.tab_pedidos.grupo_cliente is 'Chave técnica que agrupa os pedidos externos do mesmo cliente (EXT- + 6 últimos dígitos do telefone). Não é comanda; nulo nos pedidos de mesa/balcão.';

create index if not exists tab_pedidos_grupo_cliente_idx
  on public.tab_pedidos (loja_id, grupo_cliente) where grupo_cliente is not null;

create or replace function public.fn_pedido_grupo_cliente()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.grupo_cliente is null and new.comanda is not null and new.comanda ~* '^EXT-' then
    new.grupo_cliente := new.comanda;
  end if;
  return new;
exception when others then
  return new; -- agrupar nunca pode impedir um pedido
end;
$$;
revoke all on function public.fn_pedido_grupo_cliente() from public, anon, authenticated;

drop trigger if exists trg_pedido_grupo_cliente on public.tab_pedidos;
create trigger trg_pedido_grupo_cliente
  before insert on public.tab_pedidos
  for each row execute function public.fn_pedido_grupo_cliente();

commit;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_pedidos' and column_name = 'grupo_cliente') as coluna_existe,
  exists (select 1 from pg_trigger where tgrelid = 'public.tab_pedidos'::regclass and tgname = 'trg_pedido_grupo_cliente') as gatilho_existe,
  has_function_privilege('anon', 'public.fn_pedido_grupo_cliente()', 'execute') = false as funcao_fechada_ao_publico;
