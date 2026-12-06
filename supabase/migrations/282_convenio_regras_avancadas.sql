-- ════════════════════════════════════════════════════════════════════════
--  282 — Convênio: regras avançadas por empresa (tela "Financeiro ›
--  Convênios › Empresas" redesenhada)
--
--  Novos campos em tab_empresas_convenio, pedidos pelo novo layout da tela
--  (lista + painel de detalhe, em vez do modal antigo):
--    email_nfe               — e-mail p/ enviar a NF-e consolidada e o boleto
--    natureza_cfop_padrao    — rótulo livre (ex.: "Venda a consumidor · 5.102"),
--                              guardado para uso futuro na emissão consolidada;
--                              esta migration NÃO altera emitirNfeFechamento,
--                              que continua tributando pelo cadastro fiscal
--                              de cada produto (nenhum impacto em nota já emitida).
--    limite_cliente_padrao   — teto sugerido por cliente da empresa (a tela
--                              aplica isso ao vincular um cliente novo; não
--                              há enforcement no banco nesta migration).
--    forma_cobranca          — como a empresa prefere ser cobrada (hoje só
--                              'boleto' está integrado — ver server/boleto;
--                              'pix'/'manual' ficam disponíveis na tela, sem
--                              integração própria ainda).
--    desconto_percentual     — desconto do convênio nos produtos; guardado
--                              para uso futuro no PDV, SEM aplicação automática
--                              ainda (app_fechar_conta não lê esta coluna).
--    bloquear_apos_dias_vencido — days de carência ANTES de bloquear novas
--                              vendas em Convênio por boleto vencido (0 = bloqueia
--                              no dia seguinte ao vencimento, igual ao
--                              comportamento fixo da 259). ESTA coluna É usada
--                              de verdade: substitui o "vencimento < hoje" fixo
--                              de app_convenio_empresa_bloqueada.
--    identificacao_pdv       — como o operador do PDV identifica o cliente
--                              ('telefone', já em uso, ou 'cpf_pin', ainda sem
--                              tela própria de PIN — guardado p/ uso futuro).
--    imprimir_comprovante    — se o comprovante de convênio deve imprimir ao
--                              fechar a conta. USADO DE VERDADE: CashierPdv já
--                              lê esse campo antes de chamar a impressão.
--    enviar_extrato_mensal   — guardado p/ uso futuro (nenhum envio automático
--                              de extrato existe ainda no projeto).
--    aceitar_taxa_servico    — guardado p/ uso futuro (app_fechar_conta ainda
--                              NÃO calcula taxa de serviço separada por forma
--                              de pagamento — mudar isso é fora do escopo desta
--                              migration, que é só da tela de cadastro).
--
--  Tudo aditivo e idempotente. Requer a 259 (app_convenio_empresa_bloqueada).
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regclass('public.tab_empresas_convenio') is null
     or to_regprocedure('public.app_convenio_empresa_bloqueada(bigint)') is null then
    raise exception 'precheck 282: falta a migration 258/259 (Convênio); nada foi alterado.';
  end if;
end $$;

alter table public.tab_empresas_convenio
  add column if not exists email_nfe                  text,
  add column if not exists natureza_cfop_padrao        text,
  add column if not exists limite_cliente_padrao       numeric,
  add column if not exists forma_cobranca              text not null default 'boleto'
    check (forma_cobranca in ('boleto', 'pix', 'manual')),
  add column if not exists desconto_percentual         numeric not null default 0
    check (desconto_percentual >= 0 and desconto_percentual <= 100),
  add column if not exists bloquear_apos_dias_vencido  int not null default 0
    check (bloquear_apos_dias_vencido >= 0),
  add column if not exists identificacao_pdv           text not null default 'telefone'
    check (identificacao_pdv in ('telefone', 'cpf_pin')),
  add column if not exists imprimir_comprovante        boolean not null default true,
  add column if not exists enviar_extrato_mensal       boolean not null default false,
  add column if not exists aceitar_taxa_servico        boolean not null default false;

-- ── Bloqueio de inadimplência com carência configurável por empresa ────
-- Mesma ideia da 259 (boleto faturado + vencido bloqueia Convênio), só que
-- agora "vencido" considera a carência da própria empresa, não mais 0 dias fixos.
create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.tab_fechamento_convenio f
      join public.tab_empresas_convenio e on e.id = f.empresa_convenio_id
     where f.empresa_convenio_id = p_empresa_id
       and f.status = 'faturado'
       and f.boleto_status in ('emitido', 'vencido')
       and f.vencimento is not null
       and f.vencimento + coalesce(e.bloquear_apos_dias_vencido, 0) < current_date
  );
$$;
revoke all on function public.app_convenio_empresa_bloqueada(bigint) from public, anon;
grant execute on function public.app_convenio_empresa_bloqueada(bigint) to authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_empresas_convenio' and column_name = 'bloquear_apos_dias_vencido') as tem_carencia_configuravel,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_empresas_convenio' and column_name = 'imprimir_comprovante') as tem_imprimir_comprovante,
  (select p.prosrc like '%bloquear_apos_dias_vencido%' from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'app_convenio_empresa_bloqueada' limit 1) as bloqueio_usa_carencia;

-- Rollback:
-- create or replace function public.app_convenio_empresa_bloqueada(p_empresa_id bigint)
-- returns boolean
-- language sql stable security definer set search_path = public as $$
--   select exists (
--     select 1 from public.tab_fechamento_convenio f
--      where f.empresa_convenio_id = p_empresa_id
--        and f.status = 'faturado'
--        and f.boleto_status in ('emitido', 'vencido')
--        and f.vencimento is not null
--        and f.vencimento < current_date
--   );
-- $$;
-- revoke all on function public.app_convenio_empresa_bloqueada(bigint) from public, anon;
-- grant execute on function public.app_convenio_empresa_bloqueada(bigint) to authenticated;
-- alter table public.tab_empresas_convenio
--   drop column if exists aceitar_taxa_servico,
--   drop column if exists enviar_extrato_mensal,
--   drop column if exists imprimir_comprovante,
--   drop column if exists identificacao_pdv,
--   drop column if exists bloquear_apos_dias_vencido,
--   drop column if exists desconto_percentual,
--   drop column if exists forma_cobranca,
--   drop column if exists limite_cliente_padrao,
--   drop column if exists natureza_cfop_padrao,
--   drop column if exists email_nfe;
