-- ============================================================
-- CANDIDATE (NOT IN REPO) — CONV2-PKG-002 Feature Flags
-- Target: DEV local only (future human-authorized apply)
-- Source structure: PROD + HML_REMOTE (identical columns/constraints/body)
-- Grants baseline: PROD (HML grants CONFLICT — documented separately)
-- NO commercial flag values. Synthetic fixtures only in clone tests.
-- Proposed sequence hint: 167 (verify against repo before assign)
-- ============================================================
--
-- Tabela e função novas (CREATE OR REPLACE aqui é estilo defensivo,
-- não substitui versão anterior diferente).
-- Rollback:
--   DROP FUNCTION IF EXISTS public.app_feature_enabled(text, bigint);
--   DROP TABLE IF EXISTS public.app_feature_flags_loja;

BEGIN;

-- Preconditions
DO $pre$
BEGIN
  IF to_regclass('public.tab_lojas') IS NULL THEN
    RAISE EXCEPTION 'ff_candidate: precheck fail — public.tab_lojas ausente';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='app_is_super') THEN
    RAISE EXCEPTION 'ff_candidate: precheck fail — public.app_is_super ausente';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='app_loja_id') THEN
    RAISE EXCEPTION 'ff_candidate: precheck fail — public.app_loja_id ausente';
  END IF;

  -- Fail-closed if divergent object already exists
  IF to_regclass('public.app_feature_flags_loja') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='app_feature_flags_loja' AND column_name='feature_key'
    ) OR EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='app_feature_flags_loja' AND column_name='id'
    ) THEN
      RAISE EXCEPTION 'ff_candidate: app_feature_flags_loja existe com contrato divergente — abort';
    END IF;
  END IF;
END;
$pre$;

CREATE TABLE IF NOT EXISTS public.app_feature_flags_loja (
  feature_key text NOT NULL,
  loja_id bigint NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_app_feature_flags_loja PRIMARY KEY (feature_key, loja_id),
  CONSTRAINT ck_app_feature_flags_loja_feature_key CHECK ((feature_key ~ '^[a-z][a-z0-9_]{2,79}$'::text)),
  CONSTRAINT fk_app_feature_flags_loja_loja FOREIGN KEY (loja_id) REFERENCES public.tab_lojas(id) ON DELETE RESTRICT
);

ALTER TABLE public.app_feature_flags_loja ENABLE ROW LEVEL SECURITY;
-- PROD/HML currently have RLS ON with zero policies (deny-by-default for non-bypass).
-- Intentionally no policies created here to preserve fail-closed tenant isolation.
-- Access path is SECURITY DEFINER function + service_role/owner.

ALTER TABLE public.app_feature_flags_loja OWNER TO postgres;

REVOKE ALL ON TABLE public.app_feature_flags_loja FROM PUBLIC;
-- PROD baseline ACL (documented conflict vs HML which grants service_role only Dxtm)
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.app_feature_flags_loja TO service_role;

CREATE OR REPLACE FUNCTION public.app_feature_enabled(p_feature_key text, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_super       boolean;
    v_loja_sessao bigint;
    v_loja_alvo   bigint;
    v_enabled     boolean;
BEGIN

    -- Entrada inválida nunca habilita funcionalidade.
    IF p_feature_key IS NULL
       OR btrim(p_feature_key) = '' THEN
        RETURN false;
    END IF;

    v_super       := COALESCE(public.app_is_super(), false);
    v_loja_sessao := public.app_loja_id();


    -- ================================================================
    -- SUPER ADMIN
    -- Precisa informar loja explicitamente.
    -- ================================================================

    IF v_super THEN

        IF p_loja_id IS NULL THEN
            RETURN false;
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.tab_lojas l
            WHERE l.id = p_loja_id
        ) THEN
            RETURN false;
        END IF;

        v_loja_alvo := p_loja_id;


    -- ================================================================
    -- USUÁRIO NORMAL
    -- Sempre limitado à própria loja.
    -- ================================================================

    ELSE

        IF v_loja_sessao IS NULL THEN
            RETURN false;
        END IF;

        IF p_loja_id IS NOT NULL
           AND p_loja_id <> v_loja_sessao THEN
            RETURN false;
        END IF;

        v_loja_alvo := v_loja_sessao;

    END IF;


    -- ================================================================
    -- AUSÊNCIA DA FLAG = FALSE
    -- ================================================================

    SELECT f.enabled
      INTO v_enabled
    FROM public.app_feature_flags_loja f
    WHERE f.feature_key = lower(btrim(p_feature_key))
      AND f.loja_id = v_loja_alvo;

    RETURN COALESCE(v_enabled, false);

END;
$function$;

ALTER FUNCTION public.app_feature_enabled(text, bigint) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.app_feature_enabled(text, bigint) FROM PUBLIC;
-- PROD baseline function grants (HML conflict: authenticated/service_role false there)
GRANT EXECUTE ON FUNCTION public.app_feature_enabled(text, bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.app_feature_enabled(text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.app_feature_enabled(text, bigint) TO postgres;


-- DERIVED PATCH (PREAPPLY-04): Supabase default privileges grant EXECUTE to anon
-- on newly created functions. PROD baseline requires anon=false. Explicit revoke.
REVOKE ALL ON FUNCTION public.app_feature_enabled(text, bigint) FROM anon;
REVOKE ALL ON TABLE public.app_feature_flags_loja FROM anon;
REVOKE ALL ON TABLE public.app_feature_flags_loja FROM authenticated;

-- Postconditions
DO $post$
DECLARE
  v_oid oid;
BEGIN
  IF to_regclass('public.app_feature_flags_loja') IS NULL THEN
    RAISE EXCEPTION 'ff_candidate: postcheck fail — table missing';
  END IF;
  SELECT p.oid INTO v_oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='app_feature_enabled'
     AND pg_get_function_identity_arguments(p.oid)='p_feature_key text, p_loja_id bigint';
  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'ff_candidate: postcheck fail — function missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.app_feature_flags_loja'::regclass) THEN
    RAISE EXCEPTION 'ff_candidate: postcheck fail — RLS not enabled';
  END IF;
END;
$post$;

COMMIT;
