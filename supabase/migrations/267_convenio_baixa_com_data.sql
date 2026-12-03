-- ════════════════════════════════════════════════════════════════════════
--  267_convenio_baixa_com_data.sql — "Dar baixa" do fechamento de convênio
--  passa a aceitar a data em que o pagamento aconteceu (em vez de sempre
--  usar o momento do clique).
--
--  Pedido do usuário: habilitar um campo pra informar a data da baixa do
--  título financeiro — essa data precisa refletir no título (tab_lancamentos,
--  que é a mesma tabela por trás de "Contas a Receber" da conta do cliente)
--  e no fechamento (tab_fechamento_convenio.pago_em).
--
--  Tudo aditivo e idempotente. Requer a 258 (app_convenio_dar_baixa original).
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regprocedure('public.app_convenio_dar_baixa(bigint)') is null then
    raise exception 'precheck 267: falta a migration 258 (app_convenio_dar_baixa); nada foi alterado.';
  end if;
end $$;

-- tab_lancamentos (títulos) passa a guardar a data em que a baixa aconteceu —
-- "Contas a Receber"/conta do cliente mostra essa data, em vez de só "pago".
alter table public.tab_lancamentos
  add column if not exists data_pagamento date;

-- Substitui a versão de 1 parâmetro por esta (mesmo nome, assinatura nova) —
-- evita deixar as duas versões coexistindo (uma delas ficaria morta).
drop function if exists public.app_convenio_dar_baixa(bigint);

create or replace function public.app_convenio_dar_baixa(p_fechamento_id bigint, p_data_baixa date default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_data date := coalesce(p_data_baixa, current_date);
begin
  update public.tab_fechamento_convenio
     set status = 'pago', pago_em = v_data::timestamptz
   where id = p_fechamento_id and status = 'faturado';
  if not found then raise exception 'fechamento_invalido'; end if;

  update public.tab_lancamentos
     set status = 'pago', data_pagamento = v_data, atualizado_em = now()
   where fechamento_convenio_id = p_fechamento_id;
end;
$$;

revoke all on function public.app_convenio_dar_baixa(bigint, date) from public, anon;
grant execute on function public.app_convenio_dar_baixa(bigint, date) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_lancamentos' and column_name = 'data_pagamento') as lancamentos_tem_data_pagamento,
  has_function_privilege('authenticated', 'public.app_convenio_dar_baixa(bigint, date)', 'execute') as navegador_pode_dar_baixa_com_data;

-- Rollback:
-- create or replace function public.app_convenio_dar_baixa(p_fechamento_id bigint)
-- returns void language plpgsql security definer set search_path = public as $$
-- begin
--   update public.tab_fechamento_convenio set status = 'pago', pago_em = now() where id = p_fechamento_id and status = 'faturado';
--   if not found then raise exception 'fechamento_invalido'; end if;
--   update public.tab_lancamentos set status = 'pago', atualizado_em = now() where fechamento_convenio_id = p_fechamento_id;
-- end;
-- $$;
-- drop function if exists public.app_convenio_dar_baixa(bigint, date);
-- alter table public.tab_lancamentos drop column if exists data_pagamento;
