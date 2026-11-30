-- PP-ENV-RECON-03 apply SQL
-- RUN_ID: PP-ENV-RECON-03-20261111-071629-ACC7D4B9
-- FK_FIX: ON DELETE SET NULL -> RESTRICT (loja_id NOT NULL; PG17; RECON-02 clone validated)
-- PP-ENV-RECON-02 proposed additive SQL
-- RUN_ID: PP-ENV-RECON-02-20261111-000453-8E99A849
-- TARGET (when approved): DEV real — NOT executed in this microgate against real DBs
-- CLONE: authorized rehearsal only
-- Source of truth for notification tables: supabase/migrations/064_push_notificacoes.sql (trimmed to schema objects)
-- app_feature_flags_loja: NO complete repo DDL found — NOT invented here (see JUSTIFICATION)
--
-- As 3 tabelas são novas (IF NOT EXISTS); dropar remove
-- triggers/policies/índices junto. app_usuario_id() só é criada se
-- ainda não existir (helper compartilhado da 064) — não é dropada
-- aqui para não remover um helper que outras partes do sistema já
-- podem estar usando.
-- Rollback:
--   drop table if exists public.tab_notificacao_prefs;
--   drop table if exists public.tab_notificacoes;
--   drop table if exists public.tab_push_subscriptions;

BEGIN;

-- Prechecks
DO $$
BEGIN
  IF to_regclass('public.tab_usuarios') IS NULL THEN
    RAISE EXCEPTION 'precheck: tab_usuarios missing';
  END IF;
  IF to_regclass('public.tab_lojas') IS NULL THEN
    RAISE EXCEPTION 'precheck: tab_lojas missing';
  END IF;
  IF to_regprocedure('public.app_usuario_id()') IS NULL THEN
    -- create minimal helper if absent (064)
    CREATE OR REPLACE FUNCTION public.app_usuario_id()
    RETURNS bigint
    LANGUAGE sql
    STABLE
    AS $fn$
      SELECT id FROM public.tab_usuarios
       WHERE lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
       LIMIT 1
    $fn$;
  END IF;
  IF to_regprocedure('public.app_loja_id()') IS NULL THEN
    RAISE EXCEPTION 'precheck: app_loja_id() missing — apply auth foundation first';
  END IF;
  IF to_regprocedure('public.app_is_super()') IS NULL THEN
    RAISE EXCEPTION 'precheck: app_is_super() missing — apply auth foundation first';
  END IF;
  IF to_regprocedure('public.fn_atualizar_timestamp()') IS NULL THEN
    RAISE EXCEPTION 'precheck: fn_atualizar_timestamp() missing';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.tab_push_subscriptions (
  id            bigint       PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  usuario_id    bigint       NOT NULL DEFAULT public.app_usuario_id() REFERENCES public.tab_usuarios(id) ON DELETE CASCADE,
  loja_id       bigint       NOT NULL DEFAULT public.app_loja_id(),
  device_id     text,
  endpoint      text         NOT NULL UNIQUE,
  p256dh        text         NOT NULL,
  auth_chave    text         NOT NULL,
  plataforma    text,
  ativo         boolean      NOT NULL DEFAULT true,
  criado_em     timestamptz  NOT NULL DEFAULT now(),
  atualizado_em timestamptz  NOT NULL DEFAULT now(),
  last_seen_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_subs_usuario ON public.tab_push_subscriptions (usuario_id, ativo);
CREATE INDEX IF NOT EXISTS idx_push_subs_loja    ON public.tab_push_subscriptions (loja_id, ativo);
DROP TRIGGER IF EXISTS trg_push_subs_atualizado_em ON public.tab_push_subscriptions;
CREATE TRIGGER trg_push_subs_atualizado_em
  BEFORE UPDATE ON public.tab_push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.fn_atualizar_timestamp();
ALTER TABLE public.tab_push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "push_subs_dono" ON public.tab_push_subscriptions;
CREATE POLICY "push_subs_dono" ON public.tab_push_subscriptions FOR ALL
  USING (public.app_is_super() OR usuario_id = public.app_usuario_id())
  WITH CHECK (public.app_is_super() OR usuario_id = public.app_usuario_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tab_push_subscriptions TO service_role;

CREATE TABLE IF NOT EXISTS public.tab_notificacoes (
  id          bigint       PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  loja_id     bigint       NOT NULL,
  usuario_id  bigint       NOT NULL REFERENCES public.tab_usuarios(id) ON DELETE CASCADE,
  event_id    text         NOT NULL,
  tipo        text         NOT NULL CHECK (tipo IN ('novo_pedido', 'caixa_aguardando')),
  pedido_id   text,
  titulo      text         NOT NULL,
  corpo       text         NOT NULL,
  rota        text,
  lido_em     timestamptz,
  criado_em   timestamptz  NOT NULL DEFAULT now(),
  UNIQUE (event_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS idx_notificacoes_usuario ON public.tab_notificacoes (usuario_id, criado_em DESC);
CREATE INDEX IF NOT EXISTS idx_notificacoes_nao_lidas ON public.tab_notificacoes (usuario_id) WHERE lido_em IS NULL;
ALTER TABLE public.tab_notificacoes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notificacoes_select_dono" ON public.tab_notificacoes;
CREATE POLICY "notificacoes_select_dono" ON public.tab_notificacoes FOR SELECT
  USING (public.app_is_super() OR usuario_id = public.app_usuario_id());
DROP POLICY IF EXISTS "notificacoes_update_dono" ON public.tab_notificacoes;
CREATE POLICY "notificacoes_update_dono" ON public.tab_notificacoes FOR UPDATE
  USING (public.app_is_super() OR usuario_id = public.app_usuario_id())
  WITH CHECK (public.app_is_super() OR usuario_id = public.app_usuario_id());
GRANT SELECT, INSERT, UPDATE ON public.tab_notificacoes TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='tab_notificacoes'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.tab_notificacoes;
    END IF;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.tab_notificacao_prefs (
  usuario_id          bigint      PRIMARY KEY DEFAULT public.app_usuario_id() REFERENCES public.tab_usuarios(id) ON DELETE CASCADE,
  loja_id             bigint      NOT NULL DEFAULT public.app_loja_id(),
  push_ativo          boolean     NOT NULL DEFAULT true,
  alerta_novo_pedido  boolean     NOT NULL DEFAULT true,
  alerta_caixa        boolean     NOT NULL DEFAULT true,
  som                 boolean     NOT NULL DEFAULT true,
  alertas_visuais     boolean     NOT NULL DEFAULT true,
  atualizado_em       timestamptz NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS trg_notif_prefs_atualizado_em ON public.tab_notificacao_prefs;
CREATE TRIGGER trg_notif_prefs_atualizado_em
  BEFORE UPDATE ON public.tab_notificacao_prefs
  FOR EACH ROW EXECUTE FUNCTION public.fn_atualizar_timestamp();
ALTER TABLE public.tab_notificacao_prefs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "notif_prefs_dono" ON public.tab_notificacao_prefs;
CREATE POLICY "notif_prefs_dono" ON public.tab_notificacao_prefs FOR ALL
  USING (public.app_is_super() OR usuario_id = public.app_usuario_id())
  WITH CHECK (public.app_is_super() OR usuario_id = public.app_usuario_id());
GRANT SELECT ON public.tab_notificacao_prefs TO service_role;

-- Optional FK to lojas if absent (PROD has fk_notif_* / fk_push_loja)
DO $$
BEGIN
  IF to_regclass('public.tab_lojas') IS NOT NULL THEN
    BEGIN
      ALTER TABLE public.tab_push_subscriptions
        ADD CONSTRAINT fk_push_loja FOREIGN KEY (loja_id) REFERENCES public.tab_lojas(id) ON DELETE RESTRICT;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER TABLE public.tab_notificacoes
        ADD CONSTRAINT fk_notif_loja FOREIGN KEY (loja_id) REFERENCES public.tab_lojas(id) ON DELETE RESTRICT;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER TABLE public.tab_notificacao_prefs
        ADD CONSTRAINT fk_notif_prefs_loja FOREIGN KEY (loja_id) REFERENCES public.tab_lojas(id) ON DELETE RESTRICT;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

COMMIT;

-- JUSTIFICATION: app_feature_flags_loja DDL NOT synthesized.
-- PROD/HML structure known, but CREATE statement absent from repo migrations.
-- Decision: REQUIRES_FURTHER_EVIDENCE before proposing inventing SQL.
