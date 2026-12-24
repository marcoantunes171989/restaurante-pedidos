-- ════════════════════════════════════════════════════════════
--  370 — Convênio: estorno, nota fiscal e data da venda
--
--  1) Estornar uma venda em convênio cancela o título dela. Se o título já está
--     em um lote ou pago, o estorno é recusado (convenio_titulo_ja_faturado).
--  2) Nota autorizada da venda é ligada ao título em qualquer caminho de emissão,
--     para a venda não ser tributada de novo na NF-e consolidada.
--  3) Cancelar a nota devolve: a nota individual desliga do título; a NF-e de um
--     lote ainda sem pagamento e sem boleto cancela o lote e reabre as vendas.
--  4) Data do título no fuso de São Paulo (o banco roda em UTC).
--
--  Idempotente. Não altera dados já gravados.
-- ════════════════════════════════════════════════════════════

begin;

-- 1) Estorno. Roda dentro de app_venda_estornar: a recusa desfaz o estorno inteiro.
create or replace function public.app_convenio_estornar_titulo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.tab_lancamentos l
   where l.pagamento_id = new.pagamento_id and l.loja_id = new.loja_id and l.empresa_convenio_id is not null
   for update;
  if exists (select 1 from public.tab_lancamentos l
              where l.pagamento_id = new.pagamento_id and l.loja_id = new.loja_id and l.empresa_convenio_id is not null
                and l.status <> 'cancelado' and (l.status = 'pago' or l.fechamento_convenio_id is not null)) then
    raise exception 'convenio_titulo_ja_faturado';
  end if;
  update public.tab_lancamentos l set status = 'cancelado', atualizado_em = now()
   where l.pagamento_id = new.pagamento_id and l.loja_id = new.loja_id and l.empresa_convenio_id is not null
     and l.status = 'pendente';
  return new;
end;
$$;
revoke all on function public.app_convenio_estornar_titulo() from public, anon, authenticated;

drop trigger if exists trg_convenio_estorno on public.tab_venda_estorno;
create trigger trg_convenio_estorno
  after insert on public.tab_venda_estorno
  for each row execute function public.app_convenio_estornar_titulo();

-- 2 e 3) Nota fiscal autorizada ou cancelada.
create or replace function public.app_convenio_acompanhar_nota()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('autorizado', 'contingencia') then
    update public.tab_lancamentos l set nota_individual_id = new.id, atualizado_em = now()
     where l.loja_id = new.loja_id and l.empresa_convenio_id is not null and l.nota_individual_id is null
       and l.fechamento_convenio_id is null and l.status <> 'cancelado'
       and l.pagamento_id in (select v.pagamento_id from public.tab_venda v
                               where v.loja_id = new.loja_id and v.pedidos_ids && new.pedidos_ids);
  elsif new.status = 'cancelado' then
    update public.tab_lancamentos l set nota_individual_id = null, atualizado_em = now()
     where l.loja_id = new.loja_id and l.nota_individual_id = new.id;

    with reabertos as (
      update public.tab_fechamento_convenio f set status = 'cancelado'
       where f.loja_id = new.loja_id and f.documento_fiscal_id = new.id and f.status = 'faturado'
         and coalesce(f.boleto_status, '') not in ('emitido', 'vencido', 'pago')
      returning f.id
    )
    update public.tab_lancamentos l set fechamento_convenio_id = null, atualizado_em = now()
     where l.fechamento_convenio_id in (select id from reabertos) and l.status = 'pendente';
  end if;
  return new;
end;
$$;
revoke all on function public.app_convenio_acompanhar_nota() from public, anon, authenticated;

drop trigger if exists trg_convenio_nota on public.loja_fiscal_documento;
create trigger trg_convenio_nota
  after insert or update of status on public.loja_fiscal_documento
  for each row
  when (new.status in ('autorizado', 'contingencia', 'cancelado'))
  execute function public.app_convenio_acompanhar_nota();

-- 4) app_fechar_conta grava current_date (UTC): depois das 21h a venda caía no dia seguinte.
create or replace function public.app_convenio_data_local()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if new.data = current_date and new.data <> v_hoje then
    new.data := v_hoje;
    new.vencimento := public.app_pp_vencimento_convenio(new.empresa_convenio_id, v_hoje);
  end if;
  return new;
end;
$$;
revoke all on function public.app_convenio_data_local() from public, anon, authenticated;

drop trigger if exists trg_convenio_data_local on public.tab_lancamentos;
create trigger trg_convenio_data_local
  before insert on public.tab_lancamentos
  for each row
  when (new.empresa_convenio_id is not null and new.pagamento_id is not null)
  execute function public.app_convenio_data_local();

commit;

-- Conferência (não altera nada). Esperado: 3
select count(*) as gatilhos from pg_trigger
 where tgname in ('trg_convenio_estorno', 'trg_convenio_nota', 'trg_convenio_data_local') and not tgisinternal;

-- Rollback:
-- drop trigger if exists trg_convenio_estorno on public.tab_venda_estorno;
-- drop trigger if exists trg_convenio_nota on public.loja_fiscal_documento;
-- drop trigger if exists trg_convenio_data_local on public.tab_lancamentos;
-- drop function if exists public.app_convenio_estornar_titulo();
-- drop function if exists public.app_convenio_acompanhar_nota();
-- drop function if exists public.app_convenio_data_local();
