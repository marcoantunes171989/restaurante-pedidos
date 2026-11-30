-- ============================================================
-- 168 — Reconciliação do drift remoto (PROD exact)
--
-- Origem: objetos que existem em HML (zzixvyspwszewhxzusot) e PROD
-- (rwnzggjxhxnfrhstbxkm) — idênticos entre si — mas que NÃO estavam
-- em nenhuma migration do repositório. Extraídos em 2026-11-14, somente
-- leitura (pg_get_constraintdef / pg_get_functiondef / pg_policies).
-- Ref.: docs/dev/ANALISE_IGUALDADE_AMBIENTES.md §3.1
--
-- Contrato:
--   * Idempotente: em PROD é no-op estrutural.
--   * Em HML: no-op estrutural; único efeito = GRANT EXECUTE das 3 funções
--     de relatório (HML hoje só tem owner; baseline de grants = PROD).
--   * Em DEV / banco novo: cria o que falta.
--   * Fail-closed: aborta se um objeto existir com definição divergente.
--   * Zero DML de negócio. Sem dados.
--
-- Fora do escopo (decisões pendentes, ver §6 da análise):
--   * fk_push_loja / fk_notif_loja / fk_notif_prefs_loja (RESTRICT da 165
--     vs SET NULL remoto) → DR-PUSH
--   * fn_notificar_pedido_evento + triggers de push em tab_pedidos → DR-PUSH
--   * extensões pg_net / pg_cron → DR-PG-CRON
--   * storage (bucket/policies) → DR-HML-REMOTE-BUCKET / DR-STORAGE-TENANT-WRITE
--
-- Contrato explícito da própria migration — idempotente, no-op
-- estrutural em PROD (objetos já existentes idênticos) e quase no-op
-- em HML (só GRANT EXECUTE); não há estado novo para desfazer nesses
-- ambientes.
-- Rollback:
--   select 1; -- nenhuma ação automática segura/necessária (ver nota acima)
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 0. Pré-condições
-- ------------------------------------------------------------
DO $pre$
BEGIN
  IF to_regclass('public.tab_lojas') IS NULL OR to_regclass('public.tab_pedidos') IS NULL THEN
    RAISE EXCEPTION 'm168: precheck — tabelas base ausentes';
  END IF;
  IF to_regprocedure('public.app_is_super()') IS NULL
     OR to_regprocedure('public.app_loja_id()') IS NULL
     OR to_regprocedure('public.app_caller_email()') IS NULL
     OR to_regprocedure('public.app_pedido_valor_total(jsonb)') IS NULL
     OR to_regprocedure('public.app_feature_enabled(text,bigint)') IS NULL THEN
    RAISE EXCEPTION 'm168: precheck — funções dependentes ausentes (requer 118 e 167)';
  END IF;
  IF (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
       WHERE attrelid = 'public.tab_pedidos'::regclass AND attname = 'id') <> 'text' THEN
    RAISE EXCEPTION 'm168: precheck — tab_pedidos.id deveria ser text';
  END IF;
END;
$pre$;

-- ------------------------------------------------------------
-- 1. Colunas
-- ------------------------------------------------------------
ALTER TABLE public.tab_lojas
  ADD COLUMN IF NOT EXISTS config_taxa_servico jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.tab_lojas.config_taxa_servico
  IS 'Parametrização da taxa de serviço do PDV/caixa por empresa.';

ALTER TABLE public.tab_pagamentos
  ADD COLUMN IF NOT EXISTS loja_id bigint;

-- order_id referencia tab_pedidos.id (text). Converte só se ainda for bigint.
DO $col$
DECLARE v_tipo text;
BEGIN
  SELECT format_type(atttypid, atttypmod) INTO v_tipo FROM pg_attribute
   WHERE attrelid = 'public.tab_fidelidade_transacoes'::regclass AND attname = 'order_id' AND NOT attisdropped;
  IF v_tipo = 'bigint' THEN
    ALTER TABLE public.tab_fidelidade_transacoes ALTER COLUMN order_id TYPE text USING order_id::text;
  ELSIF v_tipo IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION 'm168: tab_fidelidade_transacoes.order_id com tipo inesperado: %', v_tipo;
  END IF;
END;
$col$;

-- ------------------------------------------------------------
-- 2. Unicidade de categoria por loja (substitui unique global)
-- ------------------------------------------------------------
ALTER TABLE public.tab_categorias DROP CONSTRAINT IF EXISTS tab_categorias_nome_key;
DROP INDEX IF EXISTS public.tab_categorias_nome_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_categorias_nome_loja
  ON public.tab_categorias USING btree (loja_id, lower(nome));

-- ------------------------------------------------------------
-- 3. Foreign keys de integridade (62)
-- ------------------------------------------------------------
-- FK legada da 014 substituída por fk_usuarios_cargo (ON DELETE SET NULL)
ALTER TABLE public.tab_usuarios DROP CONSTRAINT IF EXISTS tab_usuarios_cargo_id_fkey;

DO $fk$
DECLARE
  r record;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('loja_fiscal_regra','fk_loja_fiscal_regra_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE CASCADE'),
    ('tab_auditoria','fk_auditoria_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_auditoria','fk_auditoria_usuario','FOREIGN KEY (usuario_id) REFERENCES tab_usuarios(id) ON DELETE SET NULL'),
    ('tab_caixa_mov','fk_caixa_mov_forma','FOREIGN KEY (forma_pagamento_id) REFERENCES tab_formas_pagamento(id) ON DELETE SET NULL'),
    ('tab_caixa_mov','fk_caixa_mov_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_caixa_mov','fk_caixa_mov_usuario','FOREIGN KEY (usuario_id) REFERENCES tab_usuarios(id) ON DELETE SET NULL'),
    ('tab_caixas','fk_caixas_aberto_por','FOREIGN KEY (aberto_por) REFERENCES tab_usuarios(id) ON DELETE SET NULL'),
    ('tab_caixas','fk_caixas_fechado_por','FOREIGN KEY (fechado_por) REFERENCES tab_usuarios(id) ON DELETE SET NULL'),
    ('tab_caixas','fk_caixas_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_categorias','fk_categorias_impressora','FOREIGN KEY (impressora_id) REFERENCES tab_impressoras(id) ON DELETE SET NULL'),
    ('tab_categorias','fk_categorias_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_categorias','fk_categorias_setor','FOREIGN KEY (setor_id) REFERENCES tab_setores_cozinha(id) ON DELETE SET NULL'),
    ('tab_chamados','fk_chamados_atendido_por','FOREIGN KEY (atendido_por) REFERENCES tab_usuarios(id) ON DELETE SET NULL'),
    ('tab_chamados','fk_chamados_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_clientes','fk_clientes_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_comandas','fk_comandas_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE RESTRICT'),
    ('tab_cupom_usos','fk_cupom_usos_cupom','FOREIGN KEY (cupom_id) REFERENCES tab_cupons(id) ON DELETE CASCADE'),
    ('tab_cupom_usos','fk_cupom_usos_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_cupons','fk_cupons_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_dispositivos','fk_dispositivos_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_estoque_mov','fk_estoque_mov_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_estoque_mov','fk_estoque_mov_produto','FOREIGN KEY (produto_id) REFERENCES tab_produtos(id) ON DELETE SET NULL'),
    ('tab_fidelidade_recompensas','fk_fid_recomp_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fidelidade_regras','fk_fid_regras_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fidelidade_transacoes','fk_fid_trans_cliente','FOREIGN KEY (cliente_id) REFERENCES tab_clientes(id) ON DELETE SET NULL'),
    ('tab_fidelidade_transacoes','fk_fid_trans_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fidelidade_transacoes','fk_fid_trans_pedido','FOREIGN KEY (order_id) REFERENCES tab_pedidos(id) ON DELETE SET NULL'),
    ('tab_fiscal_cest','fk_fiscal_cest_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_cfop','fk_fiscal_cfop_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_cofins','fk_fiscal_cofins_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_icms','fk_fiscal_icms_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_ipi','fk_fiscal_ipi_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_lote_log','fk_fiscal_lote_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_lote_log','fk_fiscal_lote_produto','FOREIGN KEY (produto_id) REFERENCES tab_produtos(id) ON DELETE SET NULL'),
    ('tab_fiscal_ncm','fk_fiscal_ncm_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_perfis','fk_fiscal_perfis_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_fiscal_pis','fk_fiscal_pis_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_formas_pagamento','fk_formas_pagto_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_grupos_opcoes','fk_grupos_opcoes_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_grupos_opcoes','fk_grupos_opcoes_produto','FOREIGN KEY (produto_id) REFERENCES tab_produtos(id) ON DELETE CASCADE'),
    ('tab_impressoes_cozinha','fk_impressoes_impressora','FOREIGN KEY (impressora_id) REFERENCES tab_impressoras(id) ON DELETE SET NULL'),
    ('tab_impressoes_cozinha','fk_impressoes_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_impressoes_cozinha','fk_impressoes_pedido','FOREIGN KEY (pedido_id) REFERENCES tab_pedidos(id) ON DELETE SET NULL'),
    ('tab_impressoes_cozinha','fk_impressoes_setor','FOREIGN KEY (setor_id) REFERENCES tab_setores_cozinha(id) ON DELETE SET NULL'),
    ('tab_impressoras','fk_impressoras_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_lancamentos','fk_lancamentos_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_licenca_historico','fk_licenca_hist_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_mesas','fk_mesas_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_opcoes','fk_opcoes_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_pagamentos','fk_pagamentos_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_pedidos','fk_pedidos_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_pesquisa_satisfacao','fk_pesquisa_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_pesquisa_satisfacao','fk_pesquisa_pedido','FOREIGN KEY (pedido_id) REFERENCES tab_pedidos(id) ON DELETE SET NULL'),
    ('tab_produtos','fk_produtos_impressora','FOREIGN KEY (impressora_id) REFERENCES tab_impressoras(id) ON DELETE SET NULL'),
    ('tab_produtos','fk_produtos_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_produtos','fk_produtos_setor','FOREIGN KEY (setor_id) REFERENCES tab_setores_cozinha(id) ON DELETE SET NULL'),
    ('tab_promocoes','fk_promocoes_categoria','FOREIGN KEY (categoria_id) REFERENCES tab_categorias(id) ON DELETE SET NULL'),
    ('tab_promocoes','fk_promocoes_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_promocoes','fk_promocoes_produto','FOREIGN KEY (produto_id) REFERENCES tab_produtos(id) ON DELETE SET NULL'),
    ('tab_setores_cozinha','fk_setores_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL'),
    ('tab_usuarios','fk_usuarios_cargo','FOREIGN KEY (cargo_id) REFERENCES tab_cargos(id) ON DELETE SET NULL'),
    ('tab_usuarios','fk_usuarios_loja','FOREIGN KEY (loja_id) REFERENCES tab_lojas(id) ON DELETE SET NULL')
  ) AS v(tabela, nome, def)
  LOOP
    SELECT pg_get_constraintdef(co.oid) INTO v_def
      FROM pg_constraint co
     WHERE co.conrelid = format('public.%I', r.tabela)::regclass AND co.conname = r.nome;
    IF v_def IS NULL THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I %s', r.tabela, r.nome, r.def);
    ELSIF v_def <> r.def THEN
      RAISE EXCEPTION 'm168: % em % existe com definição divergente: %', r.nome, r.tabela, v_def;
    END IF;
  END LOOP;
END;
$fk$;

-- ------------------------------------------------------------
-- 4. Policies (substitui as permissivas USING/CHECK true)
-- ------------------------------------------------------------
DROP POLICY IF EXISTS leads_leitura     ON public.tab_leads;
DROP POLICY IF EXISTS rls_pag_insert    ON public.tab_pagamentos;
DROP POLICY IF EXISTS lancamentos_all   ON public.tab_lancamentos;
DROP POLICY IF EXISTS pesquisa_leitura  ON public.tab_pesquisa_satisfacao;

DO $pol$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='tab_leads' AND policyname='rls_leads_select_seguro') THEN
    CREATE POLICY rls_leads_select_seguro ON public.tab_leads
      AS PERMISSIVE FOR SELECT TO public
      USING (app_is_super());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='tab_lancamentos' AND policyname='rls_loja_tab_lancamentos') THEN
    CREATE POLICY rls_loja_tab_lancamentos ON public.tab_lancamentos
      AS PERMISSIVE FOR ALL TO public
      USING (app_is_super() OR (loja_id = app_loja_id()))
      WITH CHECK (app_is_super() OR (loja_id = app_loja_id()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='tab_pesquisa_satisfacao' AND policyname='rls_pesquisa_select_seguro') THEN
    CREATE POLICY rls_pesquisa_select_seguro ON public.tab_pesquisa_satisfacao
      AS PERMISSIVE FOR SELECT TO public
      USING (app_is_super() OR (loja_id = app_loja_id()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='tab_pagamentos' AND policyname='rls_pag_insert_seguro') THEN
    CREATE POLICY rls_pag_insert_seguro ON public.tab_pagamentos
      AS PERMISSIVE FOR INSERT TO authenticated
      WITH CHECK (app_is_super() OR ((app_loja_id() IS NOT NULL) AND (COALESCE(cardinality(comandas), 0) > 0) AND (NOT (EXISTS ( SELECT 1
   FROM unnest(tab_pagamentos.comandas) informado(codigo)
  WHERE (NULLIF(TRIM(BOTH FROM informado.codigo), ''::text) IS NULL)))) AND (cardinality(comandas) = ( SELECT count(DISTINCT TRIM(BOTH FROM informado.codigo)) AS count
   FROM unnest(tab_pagamentos.comandas) informado(codigo))) AND (NOT (EXISTS ( SELECT 1
   FROM (unnest(tab_pagamentos.comandas) informado(codigo)
     LEFT JOIN tab_comandas c ON ((c.codigo = TRIM(BOTH FROM informado.codigo))))
  WHERE ((c.id IS NULL) OR (c.loja_id IS DISTINCT FROM app_loja_id()))))) AND (COALESCE(total, ('-1'::integer)::numeric) >= (0)::numeric) AND (COALESCE(troco, ('-1'::integer)::numeric) >= (0)::numeric) AND (jsonb_typeof(detalhes) = 'array'::text)));
  END IF;
END;
$pol$;

-- Catálogo SaaS (tab_acessos/tab_modulos/tab_plano_modulos/tab_planos):
-- o repositório criava tab_<t>_all; HML/PROD têm rls_tab_<t>_read (SELECT
-- TO authenticated USING true) + rls_tab_<t>_write (ALL TO public USING/
-- CHECK app_is_super()) — definição idêntica nos dois (lida em 2026-11-14).
DO $catalogo$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tab_acessos','tab_modulos','tab_plano_modulos','tab_planos'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_all', t);
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='rls_' || t || '_read') THEN
      EXECUTE format('ALTER POLICY %I ON public.%I TO authenticated', 'rls_' || t || '_read', t);
    ELSE
      EXECUTE format('CREATE POLICY %I ON public.%I AS PERMISSIVE FOR SELECT TO authenticated USING (true)', 'rls_' || t || '_read', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='rls_' || t || '_write') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I AS PERMISSIVE FOR ALL TO public USING (app_is_super()) WITH CHECK (app_is_super())', 'rls_' || t || '_write', t);
    END IF;
  END LOOP;
END;
$catalogo$;

-- ------------------------------------------------------------
-- 5. Funções do relatório de vendas (corpo exato de PROD)
--    md5(pg_get_functiondef) esperado:
--      app_loja_timezone               0e26d975a96dac897453b68440e8b645
--      app_pode_ver_relatorio_vendas   c2ffe1784cb470d761d9dfa3688dc7d5
--      app_relatorio_vendas_resumo_v1  90d65580a5fbff62e217e6fd7e1dd7da
--    Cria se ausente; aborta se existir com corpo diferente.
-- ------------------------------------------------------------
DO $guard_fn$
DECLARE r record; v_md5 text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.app_loja_timezone(bigint)', '0e26d975a96dac897453b68440e8b645'),
    ('public.app_pode_ver_relatorio_vendas(bigint)', 'c2ffe1784cb470d761d9dfa3688dc7d5'),
    ('public.app_relatorio_vendas_resumo_v1(bigint,timestamp with time zone,timestamp with time zone)', '90d65580a5fbff62e217e6fd7e1dd7da')
  ) AS v(sig, esperado)
  LOOP
    IF to_regprocedure(r.sig) IS NOT NULL THEN
      v_md5 := md5(replace(pg_get_functiondef(to_regprocedure(r.sig)), E'\r', ''));
      IF v_md5 <> r.esperado THEN
        RAISE EXCEPTION 'm168: % existe com corpo divergente (md5 %)', r.sig, v_md5;
      END IF;
    END IF;
  END LOOP;
END;
$guard_fn$;

DO $fn_tz$
BEGIN
IF to_regprocedure('public.app_loja_timezone(bigint)') IS NULL THEN
EXECUTE $def$CREATE OR REPLACE FUNCTION public.app_loja_timezone(p_loja_id bigint)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_timezone text;
BEGIN

    -- ---------------------------------------------------------------
    -- Loja obrigatória
    -- ---------------------------------------------------------------

    IF p_loja_id IS NULL THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'LOJA_TIMEZONE_LOJA_OBRIGATORIA';
    END IF;


    -- ---------------------------------------------------------------
    -- Autoridade:
    -- tab_lojas.funcionamento.timezone
    -- ---------------------------------------------------------------

    SELECT
        CASE

            WHEN jsonb_typeof(
                to_jsonb(l)
                    -> 'funcionamento'
            ) = 'object'

            THEN NULLIF(
                btrim(
                    to_jsonb(l)
                        -> 'funcionamento'
                        ->> 'timezone'
                ),
                ''
            )

            ELSE NULL

        END

      INTO v_timezone

    FROM public.tab_lojas l

    WHERE l.id = p_loja_id;


    -- ---------------------------------------------------------------
    -- Loja inexistente
    -- ---------------------------------------------------------------

    IF NOT FOUND THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'LOJA_TIMEZONE_LOJA_INEXISTENTE';
    END IF;


    -- ---------------------------------------------------------------
    -- Timezone não configurado
    -- ---------------------------------------------------------------

    IF v_timezone IS NULL THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'LOJA_TIMEZONE_NAO_CONFIGURADO';
    END IF;


    -- ---------------------------------------------------------------
    -- Timezone precisa existir no catálogo PostgreSQL
    -- ---------------------------------------------------------------

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_timezone_names tz
        WHERE tz.name = v_timezone
    ) THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'LOJA_TIMEZONE_INVALIDO';
    END IF;


    RETURN v_timezone;

END;
$function$
$def$;
END IF;
END;
$fn_tz$;

DO $fn_pode$
BEGIN
IF to_regprocedure('public.app_pode_ver_relatorio_vendas(bigint)') IS NULL THEN
EXECUTE $def$CREATE OR REPLACE FUNCTION public.app_pode_ver_relatorio_vendas(p_loja_id bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_email text;
    v_user  public.tab_usuarios%rowtype;
    v_acoes jsonb;
BEGIN

    -- ---------------------------------------------------------------
    -- Loja sempre precisa ser explícita.
    -- ---------------------------------------------------------------

    IF p_loja_id IS NULL THEN
        RETURN false;
    END IF;


    -- ---------------------------------------------------------------
    -- Loja precisa existir.
    -- ---------------------------------------------------------------

    IF NOT EXISTS (
        SELECT 1
        FROM public.tab_lojas l
        WHERE l.id = p_loja_id
    ) THEN
        RETURN false;
    END IF;


    -- ---------------------------------------------------------------
    -- SUPER ADMIN
    -- ---------------------------------------------------------------

    IF COALESCE(
        public.app_is_super(),
        false
    ) THEN
        RETURN true;
    END IF;


    -- ---------------------------------------------------------------
    -- IDENTIDADE
    -- ---------------------------------------------------------------

    v_email := public.app_caller_email();

    IF v_email IS NULL
       OR btrim(v_email) = '' THEN
        RETURN false;
    END IF;


    SELECT u.*
      INTO v_user
    FROM public.tab_usuarios u
    WHERE lower(trim(u.email))
          = lower(trim(v_email))
    LIMIT 1;


    IF NOT FOUND THEN
        RETURN false;
    END IF;


    -- ---------------------------------------------------------------
    -- USUÁRIO PRECISA ESTAR ATIVO
    -- ---------------------------------------------------------------

    IF COALESCE(
        v_user.ativo,
        false
    ) IS NOT TRUE THEN
        RETURN false;
    END IF;


    -- ---------------------------------------------------------------
    -- TENANT
    -- ---------------------------------------------------------------

    IF v_user.loja_id IS NULL
       OR v_user.loja_id IS DISTINCT FROM p_loja_id THEN
        RETURN false;
    END IF;


    -- ---------------------------------------------------------------
    -- AUTORIDADE ADMINISTRATIVA
    -- ---------------------------------------------------------------

    IF NOT (
        'admin' = ANY(
            COALESCE(
                v_user.ids_acesso,
                '{}'::text[]
            )
        )
    ) THEN
        RETURN false;
    END IF;


    -- ---------------------------------------------------------------
    -- PERMISSÃO GRANULAR OPCIONAL
    --
    -- Retrocompatibilidade:
    --
    -- admin ausente / [] = permitido
    --
    -- admin configurado com ações:
    -- precisa conter ver_relatorio_vendas.
    -- ---------------------------------------------------------------

    v_acoes :=
        COALESCE(
            v_user.permissoes_acoes,
            '{}'::jsonb
        ) -> 'admin';


    IF v_acoes IS NOT NULL
       AND jsonb_typeof(v_acoes) = 'array'
       AND jsonb_array_length(v_acoes) > 0
       AND NOT (
           v_acoes @> '["ver_relatorio_vendas"]'::jsonb
       )
    THEN
        RETURN false;
    END IF;


    RETURN true;

END;
$function$
$def$;
END IF;
END;
$fn_pode$;

DO $fn_rel$
BEGIN
IF to_regprocedure('public.app_relatorio_vendas_resumo_v1(bigint,timestamp with time zone,timestamp with time zone)') IS NULL THEN
EXECUTE $def$CREATE OR REPLACE FUNCTION public.app_relatorio_vendas_resumo_v1(p_loja_id bigint, p_inicio timestamp with time zone, p_fim timestamp with time zone)
 RETURNS TABLE(loja_id bigint, periodo_inicio timestamp with time zone, periodo_fim timestamp with time zone, pedidos_total bigint, pedidos_vendas bigint, pedidos_pagos bigint, pedidos_em_aberto bigint, pedidos_cancelados bigint, valor_pedidos_criados numeric, valor_vendas_ativas numeric, valor_pedidos_pagos numeric, valor_pedidos_em_aberto numeric, valor_cancelado numeric, ticket_medio_pedidos_pagos numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN

    -- ================================================================
    -- ENTRADA
    -- ================================================================

    IF p_loja_id IS NULL THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'RELATORIO_VENDAS_LOJA_OBRIGATORIA';
    END IF;


    IF p_inicio IS NULL
       OR p_fim IS NULL
       OR p_inicio >= p_fim
    THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'RELATORIO_VENDAS_PERIODO_INVALIDO';
    END IF;


    -- ================================================================
    -- AUTORIZACAO
    -- ================================================================

    IF NOT public.app_pode_ver_relatorio_vendas(
        p_loja_id
    ) THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'RELATORIO_VENDAS_FORBIDDEN';
    END IF;


    -- ================================================================
    -- FEATURE FLAG
    -- ================================================================

    IF NOT public.app_feature_enabled(
        'relatorio_vendas_v1',
        p_loja_id
    ) THEN
        RAISE EXCEPTION
            USING
                ERRCODE = 'P0001',
                MESSAGE =
                    'RELATORIO_VENDAS_FEATURE_DISABLED';
    END IF;


    -- ================================================================
    -- CONSULTA CANONICA OTIMIZADA
    --
    -- MATERIALIZED impede que app_pedido_valor_total()
    -- seja reinserida/recalculada em multiplas agregacoes.
    -- ================================================================

    RETURN QUERY

    WITH base AS MATERIALIZED (

        SELECT
            p.id,
            p.status,
            p.status_pagamento,

            public.app_pedido_valor_total(
                p.itens
            ) AS valor

        FROM public.tab_pedidos p

        WHERE p.loja_id = p_loja_id
          AND p.criado_em >= p_inicio
          AND p.criado_em <  p_fim
    ),

    agregado AS (

        SELECT

            COUNT(*)::bigint
                AS pedidos_total,

            COUNT(*) FILTER (
                WHERE status <> 'cancelado'
            )::bigint
                AS pedidos_vendas,

            COUNT(*) FILTER (
                WHERE status <> 'cancelado'
                  AND status_pagamento = 'pago'
            )::bigint
                AS pedidos_pagos,

            COUNT(*) FILTER (
                WHERE status <> 'cancelado'
                  AND status_pagamento <> 'pago'
            )::bigint
                AS pedidos_em_aberto,

            COUNT(*) FILTER (
                WHERE status = 'cancelado'
            )::bigint
                AS pedidos_cancelados,


            COALESCE(
                SUM(valor),
                0
            )::numeric
                AS valor_pedidos_criados,


            COALESCE(
                SUM(valor) FILTER (
                    WHERE status <> 'cancelado'
                ),
                0
            )::numeric
                AS valor_vendas_ativas,


            COALESCE(
                SUM(valor) FILTER (
                    WHERE status <> 'cancelado'
                      AND status_pagamento = 'pago'
                ),
                0
            )::numeric
                AS valor_pedidos_pagos,


            COALESCE(
                SUM(valor) FILTER (
                    WHERE status <> 'cancelado'
                      AND status_pagamento <> 'pago'
                ),
                0
            )::numeric
                AS valor_pedidos_em_aberto,


            COALESCE(
                SUM(valor) FILTER (
                    WHERE status = 'cancelado'
                ),
                0
            )::numeric
                AS valor_cancelado

        FROM base
    )

    SELECT
        p_loja_id,
        p_inicio,
        p_fim,

        a.pedidos_total,
        a.pedidos_vendas,
        a.pedidos_pagos,
        a.pedidos_em_aberto,
        a.pedidos_cancelados,

        ROUND(a.valor_pedidos_criados, 2),
        ROUND(a.valor_vendas_ativas, 2),
        ROUND(a.valor_pedidos_pagos, 2),
        ROUND(a.valor_pedidos_em_aberto, 2),
        ROUND(a.valor_cancelado, 2),

        CASE
            WHEN a.pedidos_pagos > 0
            THEN ROUND(
                a.valor_pedidos_pagos
                / a.pedidos_pagos,
                2
            )
            ELSE 0::numeric
        END

    FROM agregado a;


EXCEPTION
    WHEN OTHERS THEN

        IF SQLERRM LIKE
           'PAYMENT_V2_PEDIDO_VALOR_INVALIDO:%'
        THEN
            RAISE EXCEPTION
                USING
                    ERRCODE = 'P0001',
                    MESSAGE =
                        'RELATORIO_VENDAS_PEDIDO_VALOR_INVALIDO';
        END IF;

        RAISE;

END;
$function$
$def$;
END IF;
END;
$fn_rel$;

-- Grants = baseline PROD
REVOKE ALL ON FUNCTION public.app_loja_timezone(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_loja_timezone(bigint) TO service_role;

REVOKE ALL ON FUNCTION public.app_pode_ver_relatorio_vendas(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_pode_ver_relatorio_vendas(bigint) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.app_relatorio_vendas_resumo_v1(bigint, timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_relatorio_vendas_resumo_v1(bigint, timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

-- ------------------------------------------------------------
-- 6. Realtime
-- ------------------------------------------------------------
DO $rt$
DECLARE t text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'm168: publicação supabase_realtime ausente — etapa ignorada';
    RETURN;
  END IF;
  FOREACH t IN ARRAY ARRAY['tab_acessos','tab_cupom_usos','tab_lancamentos','tab_usuarios'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END;
$rt$;

-- ------------------------------------------------------------
-- 7. Pós-condições (aborta e faz rollback se algo não bater)
-- ------------------------------------------------------------
DO $post$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_constraint co JOIN pg_namespace ns ON ns.oid = co.connamespace
   WHERE ns.nspname = 'public' AND co.contype = 'f' AND co.conname LIKE 'fk\_%'
     -- FKs geridas por outras migrations/decisões (165/064 push, 167, 118) não entram na conta
     AND co.conname NOT IN ('fk_push_loja','fk_notif_loja','fk_notif_prefs_loja',
                            'fk_app_feature_flags_loja_loja','fk_pa_pagamento_tenant','fk_pa_pedido_tenant');
  IF n < 62 THEN RAISE EXCEPTION 'm168: postcheck — esperado >= 62 FKs fk_* desta migration, obtido %', n; END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
              AND policyname IN ('leads_leitura','rls_pag_insert','lancamentos_all','pesquisa_leitura')) THEN
    RAISE EXCEPTION 'm168: postcheck — policies permissivas ainda presentes';
  END IF;

  SELECT count(*) INTO n FROM pg_policies WHERE schemaname='public'
   AND policyname IN ('rls_leads_select_seguro','rls_pag_insert_seguro','rls_loja_tab_lancamentos','rls_pesquisa_select_seguro');
  IF n <> 4 THEN RAISE EXCEPTION 'm168: postcheck — policies seguras: %/4', n; END IF;

  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
              AND policyname IN ('rls_tab_acessos_read','rls_tab_modulos_read','rls_tab_plano_modulos_read','rls_tab_planos_read')
              AND roles <> ARRAY['authenticated']::name[]) THEN
    RAISE EXCEPTION 'm168: postcheck — policies de leitura não restritas a authenticated';
  END IF;

  SELECT count(*) INTO n FROM pg_policies WHERE schemaname='public'
   AND tablename IN ('tab_acessos','tab_modulos','tab_plano_modulos','tab_planos')
   AND (policyname LIKE 'rls\_tab\_%\_read' OR policyname LIKE 'rls\_tab\_%\_write');
  IF n <> 8 THEN RAISE EXCEPTION 'm168: postcheck — policies do catálogo SaaS: %/8', n; END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
              AND policyname IN ('tab_acessos_all','tab_modulos_all','tab_plano_modulos_all','tab_planos_all')) THEN
    RAISE EXCEPTION 'm168: postcheck — policy legada tab_*_all ainda presente';
  END IF;

  IF md5(replace(pg_get_functiondef('public.app_loja_timezone(bigint)'::regprocedure), E'\r','')) <> '0e26d975a96dac897453b68440e8b645'
     OR md5(replace(pg_get_functiondef('public.app_pode_ver_relatorio_vendas(bigint)'::regprocedure), E'\r','')) <> 'c2ffe1784cb470d761d9dfa3688dc7d5'
     OR md5(replace(pg_get_functiondef('public.app_relatorio_vendas_resumo_v1(bigint,timestamp with time zone,timestamp with time zone)'::regprocedure), E'\r','')) <> '90d65580a5fbff62e217e6fd7e1dd7da' THEN
    RAISE EXCEPTION 'm168: postcheck — corpo de função diverge de PROD';
  END IF;

  IF has_function_privilege('anon', 'public.app_relatorio_vendas_resumo_v1(bigint,timestamp with time zone,timestamp with time zone)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.app_relatorio_vendas_resumo_v1(bigint,timestamp with time zone,timestamp with time zone)', 'EXECUTE') THEN
    RAISE EXCEPTION 'm168: postcheck — grants do relatório incorretos';
  END IF;

  IF to_regclass('public.uq_categorias_nome_loja') IS NULL
     OR EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tab_categorias_nome_key') THEN
    RAISE EXCEPTION 'm168: postcheck — unicidade de categoria por loja';
  END IF;
END;
$post$;

COMMIT;
