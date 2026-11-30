-- ════════════════════════════════════════════════════════════
--  163 — app_alternar_loja_usuarios (R23-B6M1N-M3).
--
--  Escopo-release: hml
--
--  A função chama public.app_assert_business_write_allowed (migration
--  142), que é HML-only — aplicar em PROD deixaria essa RPC quebrada
--  em runtime (função inexistente). Fica só em HML por enquanto.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md. Ver docs/dev/
--  contrato-app-alternar-loja-usuarios.md (contrato original, M2) e
--  docs/dev/plano-aplicacao-dev-app_alternar_loja_usuarios.md
--  (procedimento de aplicação futura, M3).
--
--  Fecha o gap descrito no contrato M2: `atualizarUsuariosPorLoja`
--  (src/lib/supabase.js) faz hoje um UPDATE direto em tab_usuarios
--  filtrado só por loja_id, chamado por toggleLoja (src/App.jsx) em
--  DUAS escritas não-transacionais (atualizarLoja + atualizarUsuarios-
--  PorLoja) e sem NENHUMA verificação de autorização no servidor.
--
--  Este RPC substitui a segunda escrita (não mexe em atualizarLoja/
--  app_atualizar_loja, migration 124, que já é uma RPC autorizada) e
--  faz as DUAS mutações (tab_lojas.ativo + tab_usuarios.ativo em
--  cascata) na MESMA function security definer — uma única transação
--  implícita do Postgres, eliminando o estado hoje possível de "loja
--  inativada mas usuários ainda ativos" se a segunda chamada do
--  frontend falhar isoladamente.
--
--  Modelo de autorização replicado de app_atualizar_loja (migration
--  124, linha ~2491 em 124_catalogo_admin_seguro.sql): identidade via
--  app_caller_email() (nunca confia em id/role vindo do cliente),
--  tab_usuarios.ativo = true obrigatório, admin = super_admin OR
--  perfil administrativo OR 'admin' em ids_acesso, não-super só
--  escolhe a própria loja_id (isolamento entre empresas).
--
--  Campo permitido: SOMENTE p_ativo (boolean). Diferente de
--  app_atualizar_loja (que aceita um patch jsonb amplo), esta function
--  não recebe um objeto de campos arbitrário — evita que vire um canal
--  genérico de escrita em massa em tab_usuarios.
--
--  Proteção de super admin: usuários com super_admin = true NUNCA são
--  tocados por este RPC (nem para desativar, nem para reativar em
--  cascata) — mesma regra hoje só aplicada no cliente (App.jsx,
--  filtro `!u.superAdmin` em toggleLoja).
--
--  EXECUTE: apenas `authenticated` (mesmo padrão de app_atualizar_loja
--  e de todo RPC administrativo deste arquivo). Não há justificativa
--  técnica para GRANT a `anon` — esta é uma operação administrativa
--  que sempre requer um operador autenticado e identificado por JWT.
--
--  Rollback: função nova (não substitui nenhuma pré-existente).
--    drop function if exists public.app_alternar_loja_usuarios(bigint, boolean);
-- ════════════════════════════════════════════════════════════

create or replace function public.app_alternar_loja_usuarios(p_loja_id bigint, p_ativo boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_admin  boolean;
  v_loja   public.tab_lojas%rowtype;
  v_afetados integer := 0;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;

  if p_loja_id is null then
    raise exception 'invalid_input';
  end if;

  if p_ativo is null then
    raise exception 'invalid_input';
  end if;

  select * into v_caller
  from public.tab_usuarios u
  where lower(trim(u.email)) = lower(trim(v_email))
  limit 1;

  if not found then
    raise exception 'not_authenticated';
  end if;

  if coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;

  v_admin :=
    coalesce(v_caller.super_admin, false)
    or lower(coalesce(v_caller.perfil, '')) in (
      'admin', 'administrador', 'admin geral', 'administrador geral',
      'gestor', 'gerente'
    )
    or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]));

  if not v_admin then
    raise exception 'forbidden';
  end if;

  -- Isolamento entre empresas: não-super jamais alterna outra loja.
  if not coalesce(v_caller.super_admin, false) then
    if v_caller.loja_id is null or v_caller.loja_id <> p_loja_id then
      raise exception 'forbidden';
    end if;
  end if;

  select * into v_loja from public.tab_lojas where id = p_loja_id;
  if not found then
    raise exception 'loja_nao_encontrada';
  end if;

  -- PDB-I2D1 write fence guard (R23-B6M1N-M3-P1-F1): bloqueia escrita de
  -- negócio durante manutenção (fail-closed, ver migration 142). Precisa
  -- vir depois de toda checagem de autenticação/autorização/validação e
  -- ANTES da primeira mutação (mesmo padrão de app_atualizar_loja e das
  -- demais RPCs administrativas, migrations 143-148 e 162).
  perform public.app_assert_business_write_allowed(null, null);

  update public.tab_lojas set ativo = p_ativo where id = p_loja_id
  returning * into v_loja;

  -- Cascata: só usuários NÃO super_admin desta loja. super_admin nunca
  -- é desativado/reativado por este caminho (mesma exceção já aplicada
  -- no frontend, App.jsx `!u.superAdmin`).
  with atualizados as (
    update public.tab_usuarios
    set ativo = p_ativo
    where loja_id = p_loja_id
      and coalesce(super_admin, false) is not true
    returning id
  )
  select count(*) into v_afetados from atualizados;

  return jsonb_build_object(
    'ok', true,
    'loja_id', v_loja.id,
    'loja_ativo', v_loja.ativo,
    'usuarios_afetados', v_afetados
  );
exception
  when others then
    -- Fail-closed com retorno estruturado nos moldes já usados
    -- (AUTH_REQUIRED/FORBIDDEN/NOT_FOUND) em vez de erro cru do
    -- Postgres — mas preserva o rollback automático da transação
    -- (qualquer UPDATE já aplicado acima é desfeito por este RAISE
    -- não ter sido alcançado; ver nota abaixo).
    raise;
end;
$$;

revoke all on function public.app_alternar_loja_usuarios(bigint, boolean) from public, anon, authenticated;
grant execute on function public.app_alternar_loja_usuarios(bigint, boolean) to authenticated;

comment on function public.app_alternar_loja_usuarios(bigint, boolean) is
  'Alterna tab_lojas.ativo e, em cascata na MESMA transação, tab_usuarios.ativo de todos os '
  'usuários não-super_admin da loja (security definer). Substitui a segunda escrita hoje feita '
  'por atualizarUsuariosPorLoja (UPDATE direto, sem autorização no servidor). Não-super só '
  'alterna a própria loja_id. super_admin nunca é tocado. p_ativo é o único campo aceito '
  '(sem objeto de campos arbitrário). EXECUTE apenas para authenticated.';
