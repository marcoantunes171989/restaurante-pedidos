-- ════════════════════════════════════════════════════════════
--  318 — Dá número curto (Pedido Nº) aos pedidos antigos que ficaram sem ele
--
--  Os pedidos anteriores à migration 247 não têm numero/numero_dia (a tela mostra os 4 últimos
--  dígitos do id). Aqui eles recebem o número do dia na loja, na ordem em que foram criados:
--  1, 2, 3… por loja e por dia (fuso da loja). Em dias que já têm pedidos numerados, continua
--  depois do maior número.
--
--  Sem efeitos colaterais: os gatilhos que atualizam atualizado_em (usado nos relatórios de
--  permanência) e o que gera notificação ficam DESLIGADOS só durante o ajuste, tudo na mesma
--  bloco único (se algo falhar, nada muda e os gatilhos voltam). Os ids ajustados ficam guardados em
--  bkp_318_pedidos_renumerados para desfazer. Idempotente: rodar de novo não faz nada.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- alter table public.tab_pedidos disable trigger trg_pedidos_atualizado_em;
-- alter table public.tab_pedidos disable trigger trg_notificar_pedido_update;
-- update public.tab_pedidos set numero = null, numero_dia = null where id in (select id from public.bkp_318_pedidos_renumerados);
-- alter table public.tab_pedidos enable trigger trg_pedidos_atualizado_em;
-- alter table public.tab_pedidos enable trigger trg_notificar_pedido_update;
-- drop table if exists public.bkp_318_pedidos_renumerados;

begin;

do $pre$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_pedidos' and column_name = 'numero_dia') then
    raise exception 'precheck 318: falta a migration 247 (número curto); nada foi alterado';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.tab_pedidos'::regclass and tgname = 'trg_pedidos_atualizado_em')
     or not exists (select 1 from pg_trigger where tgrelid = 'public.tab_pedidos'::regclass and tgname = 'trg_notificar_pedido_update') then
    raise exception 'precheck 318: gatilhos de tab_pedidos não são os esperados; nada foi alterado';
  end if;
end;
$pre$;

create table if not exists public.bkp_318_pedidos_renumerados (id text primary key);
alter table public.bkp_318_pedidos_renumerados enable row level security;
revoke all on public.bkp_318_pedidos_renumerados from public, anon, authenticated;

-- Tudo num único bloco (uma instrução só): ou renumera e religa os gatilhos, ou não muda nada.
do $ajuste$
begin
  alter table public.tab_pedidos disable trigger trg_pedidos_atualizado_em;
  alter table public.tab_pedidos disable trigger trg_notificar_pedido_update;

  with base as (
    select p.id, p.loja_id, p.criado_em,
           (p.criado_em at time zone coalesce(
              (select n.name from pg_timezone_names n where n.name = nullif(btrim(l.funcionamento ->> 'timezone'), '') limit 1),
              'America/Sao_Paulo'))::date as dia
      from public.tab_pedidos p
      join public.tab_lojas l on l.id = p.loja_id
     where p.numero is null and p.loja_id is not null and p.criado_em is not null
  ), novos as (
    select b.id, b.dia,
           row_number() over (partition by b.loja_id, b.dia order by b.criado_em, b.id)
             + coalesce((select max(x.numero) from public.tab_pedidos x where x.loja_id = b.loja_id and x.numero_dia = b.dia and x.numero is not null), 0) as novo_numero
      from base b
  ), guarda as (
    insert into public.bkp_318_pedidos_renumerados (id) select id from novos on conflict do nothing returning id
  )
  update public.tab_pedidos p
     set numero = n.novo_numero, numero_dia = n.dia
    from novos n
   where p.id = n.id and p.numero is null;

  alter table public.tab_pedidos enable trigger trg_pedidos_atualizado_em;
  alter table public.tab_pedidos enable trigger trg_notificar_pedido_update;
end;
$ajuste$;

commit;

-- Conferência (não altera nada). Esperado: 0 | 0 | true
select
  (select count(*) from public.tab_pedidos where numero is null and loja_id is not null and criado_em is not null) as sem_numero,
  (select count(*) from (select loja_id, numero_dia, numero from public.tab_pedidos where numero is not null group by 1, 2, 3 having count(*) > 1) d) as repetidos,
  (select count(*) from pg_trigger where tgrelid = 'public.tab_pedidos'::regclass and tgname in ('trg_pedidos_atualizado_em', 'trg_notificar_pedido_update') and tgenabled = 'O') = 2 as gatilhos_ligados;
