-- ════════════════════════════════════════════════════════════════════════
--  361_pedido_grava_pdv.sql — cada pedido guarda o PDV em que foi vendido.
--
--  Depende da 360 (tab_pdvs, tab_caixa_politica, tab_caixas.pdv_id).
--  Quem decide o PDV é o BANCO, por trigger BEFORE INSERT em tab_pedidos (o app não manda nada e nenhuma
--  RPC de criação de pedido foi alterada → não mexe no write fence do PDB):
--    • controle do caixa NÃO (controla = false) → PDV padrão da loja (o marcado como padrão; senão o 1º ativo);
--    • controle SIM (controla = true)           → PDV do caixa aberto da loja no momento da venda;
--    • loja sem política definida (legado)      → fica nulo.
--  Pedido que já nasce com pdv_id mantém o valor. Pedidos antigos continuam nulos (não há reescrita de dados).
--  Aditivo e idempotente.
-- ════════════════════════════════════════════════════════════════════════

do $$ begin
  if to_regclass('public.tab_pedidos') is null
     or to_regclass('public.tab_pdvs') is null
     or to_regclass('public.tab_caixa_politica') is null then
    raise exception 'precheck 361: falta tab_pedidos ou a migration 360 (tab_pdvs/tab_caixa_politica); nada foi alterado.';
  end if;
end $$;

alter table public.tab_pedidos add column if not exists pdv_id bigint references public.tab_pdvs(id);
create index if not exists idx_tab_pedidos_pdv on public.tab_pedidos (pdv_id) where pdv_id is not null;

create or replace function public.tg_pedido_grava_pdv()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_controla boolean;
begin
  if new.pdv_id is not null or new.loja_id is null then return new; end if;
  select pol.controla into v_controla from public.tab_caixa_politica pol where pol.loja_id = new.loja_id;
  if v_controla is false then
    select p.id into new.pdv_id from public.tab_pdvs p
     where p.loja_id = new.loja_id and p.ativo order by p.padrao desc, p.codigo limit 1;
  elsif v_controla is true then
    select c.pdv_id into new.pdv_id from public.tab_caixas c
     where c.loja_id = new.loja_id and c.status = 'aberto' order by c.aberto_em desc limit 1;
  end if;
  return new;
end $$;

drop trigger if exists tg_pedido_grava_pdv on public.tab_pedidos;
create trigger tg_pedido_grava_pdv before insert on public.tab_pedidos
  for each row execute function public.tg_pedido_grava_pdv();

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  exists (select 1 from information_schema.columns where table_schema='public' and table_name='tab_pedidos' and column_name='pdv_id') as pedido_tem_pdv,
  exists (select 1 from pg_trigger where tgname = 'tg_pedido_grava_pdv' and not tgisinternal) as gatilho_ativo;

-- Rollback:
-- drop trigger if exists tg_pedido_grava_pdv on public.tab_pedidos;
-- drop function if exists public.tg_pedido_grava_pdv();
-- drop index if exists public.idx_tab_pedidos_pdv;
-- alter table public.tab_pedidos drop column if exists pdv_id;
