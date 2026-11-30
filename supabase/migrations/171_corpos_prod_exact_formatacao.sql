-- ════════════════════════════════════════════════════════════
--  171 — Corpos PROD-exact de 4 funções (diferença SOMENTE de formatação)
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  HML e PROD executam estas funções com o mesmo corpo, diferente do
--  repositório apenas em espaços, quebras de linha, maiúsculas e
--  comentários (md5 do corpo sem espaços/comentários idêntico — verificado
--  somente leitura em 2026-11-14). Esta migration versiona o corpo exato
--  de PROD para que repositório, DEV, HML e PROD fiquem byte a byte iguais.
--  Nenhuma mudança de comportamento, assinatura, SECURITY DEFINER,
--  search_path ou ACL (CREATE OR REPLACE preserva a ACL).
--
--  Fora do escopo: app_loja_id — diverge em COMPORTAMENTO (ordem claim
--  JWT × banco) e depende de decisão humana.
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    public.app_listar_cargos()
--      repo e1b72400375b195568022edc837fcfdf (095_usuarios_cargos_listar_rpc.sql) | PROD 9f2f3766700d7df98ace544c65bf32ec
--    public.app_listar_eventos_acesso(uuid,text[],timestamp with time zone,timestamp with time zone,integer,integer,bigint)
--      repo 9dfe475b0ac0af410b909360a1095cdb (103_controle_acessos_filtro_loja_eventos.sql) | PROD 139a267231a1ddebc1452e071ba9173d
--    public.app_pode_controle_acessos()
--      repo 3db7b470035c64bbb892f4edb26781bf (102_controle_acessos_somente_super.sql) | PROD 331d8e1f71c64474c56069225111b786
--    public.app_sessao_trocar_contexto(uuid,uuid,bigint)
--      repo 7c53edefa4f3c2b7292f58e738d54c44 (116_super_admin_contexto_sessao.sql) | PROD 750cd4c9853500dd62d59bdafe4f78d5
--
--  Diferença é SOMENTE de formatação (mesmo md5 de corpo sem espaços/
--  comentários); sem mudança de comportamento, assinatura, ACL ou
--  segurança a desfazer. Se preciso, os corpos anteriores (byte a
--  byte) estão em 095/102/103/116 citados acima.
--  Rollback:
--    select 1; -- nenhuma ação automática necessária (ver nota acima)
-- ════════════════════════════════════════════════════════════

begin;

do $pre171$
declare
  v_pins constant jsonb := '[{"sig":"public.app_listar_cargos()","repo":"e1b72400375b195568022edc837fcfdf","prod":"9f2f3766700d7df98ace544c65bf32ec"},{"sig":"public.app_listar_eventos_acesso(uuid,text[],timestamp with time zone,timestamp with time zone,integer,integer,bigint)","repo":"9dfe475b0ac0af410b909360a1095cdb","prod":"139a267231a1ddebc1452e071ba9173d"},{"sig":"public.app_pode_controle_acessos()","repo":"3db7b470035c64bbb892f4edb26781bf","prod":"331d8e1f71c64474c56069225111b786"},{"sig":"public.app_sessao_trocar_contexto(uuid,uuid,bigint)","repo":"7c53edefa4f3c2b7292f58e738d54c44","prod":"750cd4c9853500dd62d59bdafe4f78d5"}]'::jsonb;
  v_pin jsonb;
  v_md5 text;
begin
  for v_pin in select value from jsonb_array_elements(v_pins) loop
    if to_regprocedure(v_pin->>'sig') is null then
      raise exception 'migration 171: % ausente', v_pin->>'sig';
    end if;
    select md5(prosrc) into v_md5 from pg_proc where oid = to_regprocedure(v_pin->>'sig');
    if v_md5 not in (v_pin->>'repo', v_pin->>'prod') then
      raise exception 'migration 171: pré-imagem desconhecida de % (md5 %) — fail-closed', v_pin->>'sig', v_md5;
    end if;
  end loop;
end
$pre171$;

-- app_listar_cargos: repo (095_usuarios_cargos_listar_rpc.sql) md5 e1b72400375b195568022edc837fcfdf → PROD md5 9f2f3766700d7df98ace544c65bf32ec
CREATE OR REPLACE FUNCTION public.app_listar_cargos()
 RETURNS SETOF tab_cargos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.tab_cargos limit 1) then
    insert into public.tab_cargos (nome, descricao) values
      ('Gestor','Administração geral da empresa'),
      ('Operador','Operação geral do sistema'),
      ('Caixa','Financeiro e fechamento de contas'),
      ('Cozinha','Produção e preparo dos pedidos'),
      ('Garçom','Atendimento e comandas das mesas'),
      ('Painel','Exibição do painel de pedidos'),
      ('Cliente','Acesso ao tablet/cardápio');
  end if;
  return query select c.* from public.tab_cargos c order by c.nome;
end; $function$
;

-- app_listar_eventos_acesso: repo (103_controle_acessos_filtro_loja_eventos.sql) md5 9dfe475b0ac0af410b909360a1095cdb → PROD md5 139a267231a1ddebc1452e071ba9173d
CREATE OR REPLACE FUNCTION public.app_listar_eventos_acesso(p_session_id uuid DEFAULT NULL::uuid, p_tipos text[] DEFAULT NULL::text[], p_desde timestamp with time zone DEFAULT NULL::timestamp with time zone, p_ate timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(id uuid, session_id uuid, user_id bigint, loja_id bigint, event_type text, route text, description text, metadata jsonb, created_at timestamp with time zone, usuario_nome text, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_lim int := greatest(1, least(coalesce(p_limit, 50), 200));
  v_off int := greatest(0, coalesce(p_offset, 0));
  v_loja bigint := public.app_loja_id();
  v_super boolean := public.app_is_super();
begin
  if not public.app_pode_controle_acessos() then
    raise exception 'forbidden';
  end if;

  return query
  with base as (
    select e.*, u.nome as u_nome
    from public.tab_access_events e
    left join public.tab_usuarios u on u.id = e.user_id
    where (v_super or e.loja_id is not distinct from v_loja or e.loja_id is null)
      and (p_session_id is null or e.session_id = p_session_id)
      and (
        p_session_id is not null
        or p_loja_id is null
        or e.loja_id = p_loja_id
      )
      and (p_tipos is null or e.event_type = any (p_tipos))
      and (p_desde is null or e.created_at >= p_desde)
      and (p_ate is null or e.created_at <= p_ate)
  ),
  contado as (select count(*)::bigint as c from base)
  select
    b.id, b.session_id, b.user_id, b.loja_id, b.event_type, b.route,
    b.description, b.metadata, b.created_at, b.u_nome,
    (select c from contado)
  from base b
  order by b.created_at desc
  limit v_lim offset v_off;
end;
$function$
;

-- app_pode_controle_acessos: repo (102_controle_acessos_somente_super.sql) md5 3db7b470035c64bbb892f4edb26781bf → PROD md5 331d8e1f71c64474c56069225111b786
CREATE OR REPLACE FUNCTION public.app_pode_controle_acessos()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return public.app_is_super();
end;
$function$
;

-- app_sessao_trocar_contexto: repo (116_super_admin_contexto_sessao.sql) md5 7c53edefa4f3c2b7292f58e738d54c44 → PROD md5 750cd4c9853500dd62d59bdafe4f78d5
CREATE OR REPLACE FUNCTION public.app_sessao_trocar_contexto(p_session_token uuid, p_new_session_token uuid, p_loja_id bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid bigint := public.app_usuario_id();
    v_old public.tab_user_sessions%rowtype;
    v_new_id uuid;
BEGIN

    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    IF NOT public.app_is_super() THEN
        RAISE EXCEPTION 'super_admin_required';
    END IF;

    IF p_session_token IS NULL
       OR p_new_session_token IS NULL THEN
        RAISE EXCEPTION 'invalid_session_token';
    END IF;

    IF p_loja_id IS NOT NULL
       AND NOT EXISTS (
            SELECT 1
              FROM public.tab_lojas l
             WHERE l.id = p_loja_id
               AND l.ativo IS TRUE
       ) THEN
        RAISE EXCEPTION 'invalid_company';
    END IF;

    SELECT *
      INTO v_old
      FROM public.tab_user_sessions s
     WHERE s.session_token = p_session_token
       AND s.user_id = v_uid
       AND s.status = 'active'
     ORDER BY s.login_at DESC
     LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'ok', false,
            'reason', 'session_missing'
        );
    END IF;

    IF v_old.loja_id IS NOT DISTINCT FROM p_loja_id THEN
        RETURN jsonb_build_object(
            'ok', true,
            'changed', false,
            'session_id', v_old.id
        );
    END IF;

    UPDATE public.tab_user_sessions
       SET status = 'closed',
           logout_at = now(),
           last_activity_at = now()
     WHERE id = v_old.id;

    INSERT INTO public.tab_access_events (
        session_id,
        user_id,
        loja_id,
        event_type,
        description,
        metadata
    )
    VALUES (
        v_old.id,
        v_uid,
        v_old.loja_id,
        'CONTEXT_CHANGED',
        CASE
            WHEN p_loja_id IS NULL
                THEN 'Empresa em foco removida'
            ELSE
                'Empresa em foco alterada'
        END,
        jsonb_build_object(
            'previous_loja_id', v_old.loja_id,
            'new_loja_id', p_loja_id
        )
    );

    INSERT INTO public.tab_user_sessions (
        user_id,
        loja_id,
        session_token,
        login_at,
        last_activity_at,
        ip_address,
        city,
        state,
        country,
        device_type,
        device_name,
        device_id,
        os,
        browser,
        browser_version,
        is_pwa,
        user_agent,
        login_method
    )
    VALUES (
        v_uid,
        p_loja_id,
        p_new_session_token,
        now(),
        now(),
        v_old.ip_address,
        v_old.city,
        v_old.state,
        v_old.country,
        v_old.device_type,
        v_old.device_name,
        v_old.device_id,
        v_old.os,
        v_old.browser,
        v_old.browser_version,
        v_old.is_pwa,
        v_old.user_agent,
        'company_context'
    )
    RETURNING id INTO v_new_id;

    INSERT INTO public.tab_access_events (
        session_id,
        user_id,
        loja_id,
        event_type,
        description,
        metadata
    )
    VALUES (
        v_new_id,
        v_uid,
        p_loja_id,
        'LOGIN',
        CASE
            WHEN p_loja_id IS NULL
                THEN 'Sessão geral do Super Admin'
            ELSE
                'Entrada na empresa em foco'
        END,
        jsonb_build_object(
            'context_switch', true,
            'previous_loja_id', v_old.loja_id
        )
    );

    RETURN jsonb_build_object(
        'ok', true,
        'changed', true,
        'session_id', v_new_id
    );

END;
$function$
;

do $post171$
declare
  v_pins constant jsonb := '[{"sig":"public.app_listar_cargos()","prod":"9f2f3766700d7df98ace544c65bf32ec"},{"sig":"public.app_listar_eventos_acesso(uuid,text[],timestamp with time zone,timestamp with time zone,integer,integer,bigint)","prod":"139a267231a1ddebc1452e071ba9173d"},{"sig":"public.app_pode_controle_acessos()","prod":"331d8e1f71c64474c56069225111b786"},{"sig":"public.app_sessao_trocar_contexto(uuid,uuid,bigint)","prod":"750cd4c9853500dd62d59bdafe4f78d5"}]'::jsonb;
  v_pin jsonb;
  v_md5 text;
begin
  for v_pin in select value from jsonb_array_elements(v_pins) loop
    select md5(prosrc) into v_md5 from pg_proc where oid = to_regprocedure(v_pin->>'sig');
    if v_md5 is distinct from v_pin->>'prod' then
      raise exception 'postcheck 171: % com corpo divergente de PROD (md5 %)', v_pin->>'sig', v_md5;
    end if;
  end loop;
end
$post171$;

commit;
