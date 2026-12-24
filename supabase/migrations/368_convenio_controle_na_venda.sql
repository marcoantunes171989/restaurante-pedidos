-- ════════════════════════════════════════════════════════════════════════
--  368 — Convênio: controle na hora da venda
--
--  Até aqui o servidor só recusava uma venda em convênio quando o cliente não
--  tinha empresa (258) ou a empresa tinha boleto vencido (259/282). Empresa
--  inativa, cliente bloqueado, vínculo vencido e limites eram só informativos.
--
--  Um gatilho no título (tab_lancamentos), gravado dentro de app_fechar_conta,
--  passa a recusar a venda inteira nesses casos:
--    convenio_empresa_inativa   — empresa com ativo = false
--    convenio_cliente_bloqueado — tab_clientes.bloqueado_convenio
--    convenio_vinculo_vencido   — validade_vinculo_convenio anterior a hoje
--    convenio_limite_cliente    — limite do cliente (ou o padrão da empresa)
--    convenio_limite_empresa    — tab_empresas_convenio.limite_credito
--  "Usado" = títulos pendentes que ainda não entraram em um fechamento.
--  Sem limite preenchido (null) não há teto. Títulos já gravados não mudam.
--
--  Aditiva e idempotente. Requer 282 e 283.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_empresas_convenio') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_clientes' and column_name = 'bloqueado_convenio') then
    raise exception 'precheck 368: falta a migration 282/283 (Convênio); nada foi alterado.';
  end if;
end $$;

create or replace function public.app_convenio_conferir_venda()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_emp    public.tab_empresas_convenio%rowtype;
  v_cli    public.tab_clientes%rowtype;
  v_limite numeric;
  v_usado  numeric;
begin
  -- A linha da empresa fica travada até o fim da venda: dois caixas vendendo
  -- ao mesmo tempo não passam do limite juntos.
  select * into v_emp from public.tab_empresas_convenio e where e.id = new.empresa_convenio_id for update;
  if not found then return new; end if;
  if v_emp.ativo is false then raise exception 'convenio_empresa_inativa'; end if;

  select * into v_cli from public.tab_clientes c where c.id = new.cliente_id;
  if v_cli.bloqueado_convenio then raise exception 'convenio_cliente_bloqueado'; end if;
  if v_cli.validade_vinculo_convenio < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'convenio_vinculo_vencido';
  end if;

  v_limite := coalesce(v_cli.limite_ciclo_convenio, v_emp.limite_cliente_padrao);
  if v_limite is not null then
    select coalesce(sum(l.valor), 0) into v_usado from public.tab_lancamentos l
     where l.empresa_convenio_id = v_emp.id and l.cliente_id = new.cliente_id
       and l.status = 'pendente' and l.fechamento_convenio_id is null;
    if v_usado + new.valor > v_limite then
      raise exception 'convenio_limite_cliente' using detail = to_char(greatest(0, v_limite - v_usado), 'FM999999990.00');
    end if;
  end if;

  if v_emp.limite_credito is not null then
    select coalesce(sum(l.valor), 0) into v_usado from public.tab_lancamentos l
     where l.empresa_convenio_id = v_emp.id
       and l.status = 'pendente' and l.fechamento_convenio_id is null;
    if v_usado + new.valor > v_emp.limite_credito then
      raise exception 'convenio_limite_empresa' using detail = to_char(greatest(0, v_emp.limite_credito - v_usado), 'FM999999990.00');
    end if;
  end if;

  return new;
end;
$$;
revoke all on function public.app_convenio_conferir_venda() from public, anon, authenticated;

drop trigger if exists trg_convenio_conferir_venda on public.tab_lancamentos;
create trigger trg_convenio_conferir_venda
  before insert on public.tab_lancamentos
  for each row
  when (new.empresa_convenio_id is not null and new.pagamento_id is not null and new.status = 'pendente')
  execute function public.app_convenio_conferir_venda();

-- Conferência (não altera nada). Esperado: true
select exists (select 1 from pg_trigger where tgname = 'trg_convenio_conferir_venda' and not tgisinternal) as gatilho_ativo;

-- Rollback:
-- drop trigger if exists trg_convenio_conferir_venda on public.tab_lancamentos;
-- drop function if exists public.app_convenio_conferir_venda();
