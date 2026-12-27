-- ════════════════════════════════════════════════════════════
--  403 — Suprimento com PIN conferido no servidor
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Aplicar só com autorização do Marco, primeiro em HML.
--
--  Antes: o PDV pedia o PIN do supervisor no suprimento, mas o servidor só conferia
--  o da sangria. O comprovante saía com o nome do supervisor e o movimento e a
--  auditoria ficavam com o operador como autorizador ('sem_pin').
--
--  Agora: com "PIN obrigatório = Sim" (357), o suprimento é conferido como a sangria
--  e grava quem autorizou. Com "Não", nada muda. Só app_caixa_movimentar é
--  redefinida; o resto do corpo é o da 393. O limite do dinheiro na gaveta
--  continua só na sangria.
--
--  Com "Sim", o suprimento passa a exigir também a permissão de receber pagamento, como
--  a sangria: gestor ou usuário de caixa sem ela recebe "Sem permissão".
--  Loja em "Sim" (padrão da 358) sem supervisor ou fiscal com PIN deixa de fazer
--  suprimento. Antes de aplicar, conferir quais lojas estão assim.
--  Os suprimentos já gravados não mudam.
--
--  Ordem: publicar o app antes e aplicar a migration em seguida. Com o app antigo,
--  o painel não mostra o campo do PIN no suprimento e o servidor recusa.
--  Entre publicar o app e aplicar esta, o painel já pede o PIN no suprimento, mas o
--  servidor ainda o ignora: aplicar em seguida e só então testar.
--  Requer a 393; idempotente.
--
--  Atenção: rodar a 380 ou a 393 depois desta desfaz a conferência do suprimento.
--
--  Desfazer: bloco "Rollback" no fim (volta a função da 393).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_caixa_movimentar(bigint,text,numeric,text,text,text)') is null
     or to_regprocedure('public.app_caixa_conferir_supervisor(bigint,text)') is null
     or to_regprocedure('public.app_pp_caixa_dinheiro(bigint)') is null then
    raise exception 'precheck 403: aplique antes a migration 393.';
  end if;
end;
$pre$;

create or replace function public.app_caixa_movimentar(
  p_caixa_id  bigint,
  p_tipo      text,
  p_valor     numeric,
  p_descricao text default null,
  p_pin       text default null,
  p_chave     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email  text := lower(trim(coalesce(public.app_caller_email(), '')));
  v_user   public.tab_usuarios%rowtype;
  v_caixa  public.tab_caixas%rowtype;
  v_mov    public.tab_caixa_mov%rowtype;
  v_desc   text := nullif(left(trim(coalesce(p_descricao, '')), 300), '');
  v_aut    jsonb;
  v_aut_id bigint;
  v_aut_nome text;
  v_fonte  text := 'sem_pin';
  v_gaveta numeric;
  v_chave  text := nullif(left(trim(coalesce(p_chave, '')), 80), '');
begin
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    perform public.app_assert_business_write_allowed(null, null);
  end if;

  if v_email = '' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  if p_tipo is null or p_tipo not in ('sangria', 'suprimento') then
    return jsonb_build_object('ok', false, 'code', 'INVALID_TYPE');
  end if;
  -- NaN e infinito são maiores que o teto.
  if p_valor is null or p_valor <= 0 or p_valor > 99999999.99 or p_valor <> round(p_valor, 2) then
    return jsonb_build_object('ok', false, 'code', 'INVALID_VALUE');
  end if;

  -- Caixa de outra empresa responde igual a caixa inexistente.
  select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id;
  if not found or v_caixa.loja_id is null
     or not coalesce(public.app_pp_caixa_pode_gravar(v_caixa.loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'CASH_NOT_FOUND');
  end if;
  -- Trava o caixa: não fecha nem recebe outra sangria no meio desta.
  select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id for update;
  -- 393: mesma chave = mesmo clique repetido. Devolve o que já foi gravado, sem lançar de novo.
  if v_chave is not null then
    select * into v_mov from public.tab_caixa_mov m where m.caixa_id = v_caixa.id and m.chave = v_chave;
    if found then
      if v_mov.tipo = p_tipo and v_mov.valor = p_valor and v_mov.usuario_id is not distinct from public.app_usuario_id() then
        return jsonb_build_object('ok', true, 'repetido', true, 'movimento', to_jsonb(v_mov));
      end if;
      return jsonb_build_object('ok', false, 'code', 'DUPLICATE_KEY');
    end if;
  end if;
  if v_caixa.status is distinct from 'aberto' then
    return jsonb_build_object('ok', false, 'code', 'CASH_CLOSED');
  end if;

  select * into v_user from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;
  v_aut_id := v_user.id;
  v_aut_nome := coalesce(nullif(trim(v_user.nome), ''), v_email);

  -- 403: o suprimento passa pela mesma conferência da sangria. Com o parâmetro em Não, o suprimento
  -- segue como antes, sem exigir a permissão de receber pagamento que a conferência pede.
  if p_tipo = 'sangria'
     or coalesce((select l.exigir_pin_supervisor from public.tab_lojas l where l.id = v_caixa.loja_id), false) then
    v_aut := public.app_caixa_conferir_supervisor(v_caixa.loja_id, p_pin);
    if not coalesce((v_aut ->> 'ok')::boolean, false) then
      return jsonb_build_object('ok', false, 'code', coalesce(v_aut ->> 'code', 'INVALID_PIN'));
    end if;
    v_fonte := v_aut ->> 'fonte';
    if v_fonte <> 'sem_pin' then
      v_aut_id := (v_aut -> 'autorizador' ->> 'id')::bigint;
      v_aut_nome := v_aut -> 'autorizador' ->> 'nome';
    end if;
  end if;

  if p_tipo = 'sangria' then
    -- Mesma conta da tela (src/lib/caixaResumo.js). Depois do PIN, para a recusa
    -- não servir de pista do valor no fechamento cego.
    v_gaveta := public.app_pp_caixa_dinheiro(v_caixa.id);
    if p_valor > v_gaveta then
      return jsonb_build_object('ok', false, 'code', 'NOT_ENOUGH_CASH');
    end if;
  end if;

  insert into public.tab_caixa_mov
    (loja_id, caixa_id, tipo, valor, descricao, usuario_id, autorizado_por_id, autorizado_por_nome, autorizacao_fonte, chave)
  values
    (v_caixa.loja_id, v_caixa.id, p_tipo, p_valor, v_desc, v_user.id, v_aut_id, v_aut_nome, v_fonte, v_chave)
  returning * into v_mov;

  insert into public.tab_auditoria
    (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
  values
    (v_caixa.loja_id, v_user.id, coalesce(nullif(trim(v_user.nome), ''), v_email), v_email,
     p_tipo || '_caixa', 'caixa', v_caixa.id,
     jsonb_build_object('movimentoId', v_mov.id, 'valor', p_valor, 'motivo', v_desc,
       'autorizadoPor', v_aut_nome, 'autorizadoPorId', v_aut_id, 'fonte', v_fonte),
     case when p_tipo = 'sangria' then 'alto' else 'medio' end, 'servidor');

  return jsonb_build_object('ok', true, 'movimento', to_jsonb(v_mov));
end;
$$;
revoke all on function public.app_caixa_movimentar(bigint, text, numeric, text, text, text) from public, anon;
grant execute on function public.app_caixa_movimentar(bigint, text, numeric, text, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | false | true
select
  has_function_privilege('authenticated', 'public.app_caixa_movimentar(bigint, text, numeric, text, text, text)', 'execute') as logado_chama,
  has_function_privilege('anon', 'public.app_caixa_movimentar(bigint, text, numeric, text, text, text)', 'execute')          as anon_chama,
  position('403:' in pg_get_functiondef('public.app_caixa_movimentar(bigint,text,numeric,text,text,text)'::regprocedure)) > 0 as suprimento_conferido;

-- Rollback:
-- create or replace function public.app_caixa_movimentar(
--   p_caixa_id  bigint,
--   p_tipo      text,
--   p_valor     numeric,
--   p_descricao text default null,
--   p_pin       text default null,
--   p_chave     text default null
-- )
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = public, extensions
-- as $$
-- declare
--   v_email  text := lower(trim(coalesce(public.app_caller_email(), '')));
--   v_user   public.tab_usuarios%rowtype;
--   v_caixa  public.tab_caixas%rowtype;
--   v_mov    public.tab_caixa_mov%rowtype;
--   v_desc   text := nullif(left(trim(coalesce(p_descricao, '')), 300), '');
--   v_aut    jsonb;
--   v_aut_id bigint;
--   v_aut_nome text;
--   v_fonte  text := 'sem_pin';
--   v_gaveta numeric;
--   v_chave  text := nullif(left(trim(coalesce(p_chave, '')), 80), '');
-- begin
--   if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
--     perform public.app_assert_business_write_allowed(null, null);
--   end if;
--
--   if v_email = '' then
--     return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
--   end if;
--   if p_tipo is null or p_tipo not in ('sangria', 'suprimento') then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_TYPE');
--   end if;
--   if p_valor is null or p_valor <= 0 or p_valor > 99999999.99 or p_valor <> round(p_valor, 2) then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_VALUE');
--   end if;
--
--   select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id;
--   if not found or v_caixa.loja_id is null
--      or not coalesce(public.app_pp_caixa_pode_gravar(v_caixa.loja_id), false) then
--     return jsonb_build_object('ok', false, 'code', 'CASH_NOT_FOUND');
--   end if;
--   select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id for update;
--   if v_chave is not null then
--     select * into v_mov from public.tab_caixa_mov m where m.caixa_id = v_caixa.id and m.chave = v_chave;
--     if found then
--       if v_mov.tipo = p_tipo and v_mov.valor = p_valor and v_mov.usuario_id is not distinct from public.app_usuario_id() then
--         return jsonb_build_object('ok', true, 'repetido', true, 'movimento', to_jsonb(v_mov));
--       end if;
--       return jsonb_build_object('ok', false, 'code', 'DUPLICATE_KEY');
--     end if;
--   end if;
--   if v_caixa.status is distinct from 'aberto' then
--     return jsonb_build_object('ok', false, 'code', 'CASH_CLOSED');
--   end if;
--
--   select * into v_user from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;
--   v_aut_id := v_user.id;
--   v_aut_nome := coalesce(nullif(trim(v_user.nome), ''), v_email);
--
--   if p_tipo = 'sangria' then
--     v_aut := public.app_caixa_conferir_supervisor(v_caixa.loja_id, p_pin);
--     if not coalesce((v_aut ->> 'ok')::boolean, false) then
--       return jsonb_build_object('ok', false, 'code', coalesce(v_aut ->> 'code', 'INVALID_PIN'));
--     end if;
--     v_fonte := v_aut ->> 'fonte';
--     if v_fonte <> 'sem_pin' then
--       v_aut_id := (v_aut -> 'autorizador' ->> 'id')::bigint;
--       v_aut_nome := v_aut -> 'autorizador' ->> 'nome';
--     end if;
--
--     v_gaveta := public.app_pp_caixa_dinheiro(v_caixa.id);
--     if p_valor > v_gaveta then
--       return jsonb_build_object('ok', false, 'code', 'NOT_ENOUGH_CASH');
--     end if;
--   end if;
--
--   insert into public.tab_caixa_mov
--     (loja_id, caixa_id, tipo, valor, descricao, usuario_id, autorizado_por_id, autorizado_por_nome, autorizacao_fonte, chave)
--   values
--     (v_caixa.loja_id, v_caixa.id, p_tipo, p_valor, v_desc, v_user.id, v_aut_id, v_aut_nome, v_fonte, v_chave)
--   returning * into v_mov;
--
--   insert into public.tab_auditoria
--     (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
--   values
--     (v_caixa.loja_id, v_user.id, coalesce(nullif(trim(v_user.nome), ''), v_email), v_email,
--      p_tipo || '_caixa', 'caixa', v_caixa.id,
--      jsonb_build_object('movimentoId', v_mov.id, 'valor', p_valor, 'motivo', v_desc,
--        'autorizadoPor', v_aut_nome, 'autorizadoPorId', v_aut_id, 'fonte', v_fonte),
--      case when p_tipo = 'sangria' then 'alto' else 'medio' end, 'servidor');
--
--   return jsonb_build_object('ok', true, 'movimento', to_jsonb(v_mov));
-- end;
-- $$;
-- revoke all on function public.app_caixa_movimentar(bigint, text, numeric, text, text, text) from public, anon;
-- grant execute on function public.app_caixa_movimentar(bigint, text, numeric, text, text, text) to authenticated, service_role;
-- notify pgrst, 'reload schema';
