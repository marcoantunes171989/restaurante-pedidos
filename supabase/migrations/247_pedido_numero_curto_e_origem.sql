-- ════════════════════════════════════════════════════════════
--  247 — Número curto do pedido (por loja, recomeça a cada dia) e
--        origem do pedido (ex.: 'whatsapp').
--
--  • tab_pedidos.id (PED-xxxxxxxxx) continua sendo a chave interna — nada
--    que referencia o pedido (pagamentos, fiscal, avisos) muda.
--  • numero: #1, #2, #3… por loja e por dia (fuso da loja,
--    tab_lojas.funcionamento.timezone; padrão America/Sao_Paulo). É o
--    número mostrado na cozinha, no caixa, nos cupons e para o cliente.
--  • numero_dia: o dia a que o número pertence (numero + dia = único).
--  • origem: de onde veio o pedido; a Edge Function whatsapp-evolution grava
--    'whatsapp' nos pedidos feitos pela conversa (relatórios de vendas).
--  Pedidos antigos ficam sem número (a tela mostra o PED- de sempre): numerar
--  o histórico alteraria atualizado_em, usado nos relatórios.
--  Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop trigger if exists trg_pedido_numero_curto on public.tab_pedidos;
-- drop function if exists public.fn_pedido_numero_curto();
-- drop index if exists public.tab_pedidos_numero_dia_uk;
-- drop index if exists public.tab_pedidos_origem_idx;
-- alter table public.tab_pedidos drop constraint if exists tab_pedidos_origem_chk;
-- alter table public.tab_pedidos drop column if exists numero, drop column if exists numero_dia, drop column if exists origem;

alter table public.tab_pedidos
  add column if not exists numero     integer,
  add column if not exists numero_dia date,
  add column if not exists origem     text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'tab_pedidos_origem_chk') then
    alter table public.tab_pedidos add constraint tab_pedidos_origem_chk
      check (origem is null or origem ~ '^[a-z_]{2,20}$');
  end if;
end $$;

create unique index if not exists tab_pedidos_numero_dia_uk
  on public.tab_pedidos (loja_id, numero_dia, numero) where numero is not null;
create index if not exists tab_pedidos_origem_idx
  on public.tab_pedidos (loja_id, origem, criado_em) where origem is not null;

comment on column public.tab_pedidos.numero is 'Número curto do pedido na loja, recomeça a cada dia (#1, #2…). Chave interna continua sendo id.';
comment on column public.tab_pedidos.origem is 'Origem do pedido para análise de vendas (ex.: whatsapp). Nulo = canais de sempre (salão/cardápio).';

-- Próximo número = maior número do dia na loja + 1. Uma trava por loja+dia
-- (pg_advisory_xact_lock, liberada no fim da transação) evita números repetidos
-- em pedidos simultâneos; o índice único acima é a segunda garantia.
create or replace function public.fn_pedido_numero_curto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tz  text;
  v_dia date;
begin
  if new.loja_id is null or new.numero is not null then
    return new;
  end if;
  select nullif(trim(l.funcionamento ->> 'timezone'), '') into v_tz
    from public.tab_lojas l where l.id = new.loja_id;
  begin
    v_dia := (coalesce(new.criado_em, now()) at time zone coalesce(v_tz, 'America/Sao_Paulo'))::date;
  exception when others then
    v_dia := (coalesce(new.criado_em, now()) at time zone 'America/Sao_Paulo')::date;
  end;
  perform pg_advisory_xact_lock(hashtextextended('pp_pedido_numero:' || new.loja_id || ':' || v_dia, 0));
  select coalesce(max(p.numero), 0) + 1 into new.numero
    from public.tab_pedidos p
   where p.loja_id = new.loja_id and p.numero_dia = v_dia;
  new.numero_dia := v_dia;
  return new;
exception when others then
  -- Numeração nunca pode impedir um pedido: sem número, a tela mostra o PED-.
  new.numero := null;
  new.numero_dia := null;
  return new;
end;
$$;
revoke all on function public.fn_pedido_numero_curto() from public, anon, authenticated;

drop trigger if exists trg_pedido_numero_curto on public.tab_pedidos;
create trigger trg_pedido_numero_curto
  before insert on public.tab_pedidos
  for each row execute function public.fn_pedido_numero_curto();
