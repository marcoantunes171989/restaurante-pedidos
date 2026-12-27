-- ════════════════════════════════════════════════════════════
--  393 — Fechamento do caixa no servidor e proteção contra lançamento repetido
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Aplicar só com autorização do Marco, primeiro em HML.
--
--  Antes: o navegador calculava o valor esperado e a diferença e gravava o
--  fechamento direto em tab_caixas, com o PIN conferido só pela tela. Quem opera
--  o caixa também podia mudar o valor de abertura. E uma sangria repetida depois
--  de queda da internet era gravada duas vezes.
--
--  Agora:
--   * fechar só por app_caixa_fechar, que recebe o caixa, trava, confere o acesso
--     (379) e o PIN (357/358/378), calcula o esperado e a diferença, grava o
--     usuário logado, quem autorizou e a auditoria;
--   * repetir o mesmo fechamento em até 10 minutos devolve o que já foi gravado;
--     outro fechamento do mesmo caixa é recusado;
--   * pela API, caixa aberto não é mais alterado, e a abertura nasce sempre
--     aberta, sem valor negativo e em nome do usuário logado;
--   * app_caixa_movimentar (380) ganha p_chave: a mesma chave não lança de novo.
--     O resto da função é o corpo da 380.
--
--  Cada chamada informa o caixa: a loja pode ter mais de um aberto.
--
--  Recusa responde {"ok": false, "code": ...} sem erro, para não desfazer a
--  contagem de PIN errado da 378.
--
--  Ordem: publicar o app antes e aplicar a migration em seguida. App antigo com a
--  migration não fecha o caixa. Requer 278, 360, 379 e 380; idempotente.
--
--  Desfazer: bloco "Rollback" no fim (as colunas ficam, com o que já foi gravado).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_caixa_conferir_supervisor(bigint,text)') is null
     or to_regprocedure('public.app_pp_caixa_pode_gravar(bigint)') is null
     or to_regprocedure('public.app_usuario_id()') is null
     or (to_regprocedure('public.app_caixa_movimentar(bigint,text,numeric,text,text)') is null
         and to_regprocedure('public.app_caixa_movimentar(bigint,text,numeric,text,text,text)') is null)
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_caixas' and column_name = 'senha_operador') then
    raise exception 'precheck 393: aplique antes as migrations 358, 360, 379 e 380.';
  end if;
end;
$pre$;

alter table public.tab_caixa_mov add column if not exists chave text;
create unique index if not exists uq_tab_caixa_mov_chave on public.tab_caixa_mov (caixa_id, chave) where chave is not null;

-- Como na 380: fechamento_fonte diz se o id é de tab_usuarios ou de tab_autorizadores_caixa.
alter table public.tab_caixas add column if not exists fechamento_autorizado_por_id   bigint;
alter table public.tab_caixas add column if not exists fechamento_autorizado_por_nome text;
alter table public.tab_caixas add column if not exists fechamento_fonte               text;

-- ── Dinheiro que deve haver na gaveta: mesma conta da tela (src/lib/caixaResumo.js) ──
create or replace function public.app_pp_caixa_dinheiro(p_caixa_id bigint)
returns numeric language sql stable security definer set search_path = public as $$
  select round(coalesce(c.valor_abertura, 0) + coalesce((
           select sum(case
                    when m.tipo = 'suprimento' then m.valor
                    when m.tipo = 'sangria' then -m.valor
                    when m.tipo in ('venda', 'estorno')
                         and split_part(regexp_replace(coalesce(m.descricao, ''), '^(Venda|Estorno)\s*', '', 'i'), ' · ', 1) ~* 'dinheiro'
                      then case when m.tipo = 'venda' then m.valor else -m.valor end
                    else 0
                  end)
             from public.tab_caixa_mov m where m.caixa_id = c.id), 0), 2)
    from public.tab_caixas c where c.id = p_caixa_id;
$$;
revoke all on function public.app_pp_caixa_dinheiro(bigint) from public, anon, authenticated;

-- ── Sangria e suprimento: corpo da 380 com a chave contra repetição ──
drop function if exists public.app_caixa_movimentar(bigint, text, numeric, text, text);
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

  if p_tipo = 'sangria' then
    v_aut := public.app_caixa_conferir_supervisor(v_caixa.loja_id, p_pin);
    if not coalesce((v_aut ->> 'ok')::boolean, false) then
      return jsonb_build_object('ok', false, 'code', coalesce(v_aut ->> 'code', 'INVALID_PIN'));
    end if;
    v_fonte := v_aut ->> 'fonte';
    if v_fonte <> 'sem_pin' then
      v_aut_id := (v_aut -> 'autorizador' ->> 'id')::bigint;
      v_aut_nome := v_aut -> 'autorizador' ->> 'nome';
    end if;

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

drop policy if exists pp_caixa_mov_direto_so_venda on public.tab_caixa_mov;
create policy pp_caixa_mov_direto_so_venda on public.tab_caixa_mov
  as restrictive for insert to anon, authenticated
  with check (tipo = 'venda' and valor >= 0 and valor <> 'NaN'::numeric
              and autorizado_por_id is null and autorizado_por_nome is null and autorizacao_fonte is null and chave is null);

-- ── Fechamento ──
create or replace function public.app_caixa_fechar(
  p_caixa_id       bigint,
  p_valor_contado  numeric,
  p_informados     jsonb  default null,
  p_operador_id    bigint default null,
  p_senha_operador text   default null,
  p_pin            text   default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email    text := lower(trim(coalesce(public.app_caller_email(), '')));
  v_user     public.tab_usuarios%rowtype;
  v_caixa    public.tab_caixas%rowtype;
  v_aut      jsonb;
  v_aut_id   bigint;
  v_aut_nome text;
  v_fonte    text;
  v_esperado numeric;
begin
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    perform public.app_assert_business_write_allowed(null, null);
  end if;

  if v_email = '' then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  -- Zero vale: gaveta vazia. NaN e infinito são maiores que o teto.
  if p_valor_contado is null or p_valor_contado < 0 or p_valor_contado > 99999999.99 or p_valor_contado <> round(p_valor_contado, 2) then
    return jsonb_build_object('ok', false, 'code', 'INVALID_VALUE');
  end if;
  if p_informados is not null and jsonb_typeof(p_informados) <> 'null' then
    if jsonb_typeof(p_informados) <> 'object' or length(p_informados::text) > 10000 then
      return jsonb_build_object('ok', false, 'code', 'INVALID_VALUE');
    end if;
    if exists (select 1 from jsonb_each(p_informados) e where jsonb_typeof(e.value) <> 'number' or e.value::text like '-%') then
      return jsonb_build_object('ok', false, 'code', 'INVALID_VALUE');
    end if;
  end if;

  -- Caixa de outra empresa responde igual a caixa inexistente.
  select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id;
  if not found or v_caixa.loja_id is null
     or not coalesce(public.app_pp_caixa_pode_gravar(v_caixa.loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'CASH_NOT_FOUND');
  end if;
  -- Trava o caixa: venda, sangria ou outro fechamento esperam este terminar.
  select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id for update;
  select * into v_user from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;

  if v_caixa.status is distinct from 'aberto' then
    -- A resposta se perdeu e o mesmo usuário repetiu o mesmo fechamento.
    if v_caixa.status = 'fechado' and v_caixa.fechado_por = v_user.id and v_caixa.valor_fechamento = p_valor_contado
       and v_caixa.fechado_em > now() - interval '10 minutes' then
      return jsonb_build_object('ok', true, 'repetido', true, 'caixa', to_jsonb(v_caixa) - 'senha_operador');
    end if;
    return jsonb_build_object('ok', false, 'code', 'CASH_CLOSED');
  end if;

  v_aut := public.app_caixa_conferir_supervisor(v_caixa.loja_id, p_pin);
  if not coalesce((v_aut ->> 'ok')::boolean, false) then
    return jsonb_build_object('ok', false, 'code', coalesce(v_aut ->> 'code', 'INVALID_PIN'));
  end if;
  v_fonte := v_aut ->> 'fonte';
  if v_fonte = 'sem_pin' then
    v_aut_id := v_user.id;
    v_aut_nome := coalesce(nullif(trim(v_user.nome), ''), v_email);
  else
    v_aut_id := (v_aut -> 'autorizador' ->> 'id')::bigint;
    v_aut_nome := v_aut -> 'autorizador' ->> 'nome';
  end if;

  if p_operador_id is not null and not exists (
       select 1 from public.tab_operadores_caixa o where o.id = p_operador_id and o.loja_id = v_caixa.loja_id) then
    return jsonb_build_object('ok', false, 'code', 'OPERATOR', 'erro', 'operador_invalido');
  end if;

  v_esperado := public.app_pp_caixa_dinheiro(v_caixa.id);
  begin
    -- Com o controle financeiro ligado, o gatilho da 360 confere operador e senha aqui.
    update public.tab_caixas set
      status = 'fechado', valor_fechamento = p_valor_contado, valor_esperado = v_esperado,
      diferenca = p_valor_contado - v_esperado, fechado_por = v_user.id, fechado_em = now(),
      operador_fechamento_id = p_operador_id, senha_operador = p_senha_operador,
      valores_informados = coalesce(nullif(p_informados, 'null'::jsonb), valores_informados),
      codigo_conferencia = 'FC-' || lpad(id::text, greatest(4, length(id::text)), '0') || '-01',
      tesouraria_status = 'pendente',
      fechamento_autorizado_por_id = v_aut_id, fechamento_autorizado_por_nome = v_aut_nome, fechamento_fonte = v_fonte
    where id = v_caixa.id
    returning * into v_caixa;
  exception when raise_exception then
    if sqlerrm not like 'operador\_%' then raise; end if;
    return jsonb_build_object('ok', false, 'code', 'OPERATOR', 'erro', sqlerrm);
  end;

  insert into public.tab_auditoria
    (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
  values
    (v_caixa.loja_id, v_user.id, coalesce(nullif(trim(v_user.nome), ''), v_email), v_email,
     'fechar_caixa', 'caixa', v_caixa.id,
     jsonb_build_object('contado', p_valor_contado, 'esperado', v_esperado, 'diferenca', v_caixa.diferenca,
       'operadorFechamentoId', p_operador_id, 'valoresInformados', v_caixa.valores_informados,
       'autorizadoPor', v_aut_nome, 'autorizadoPorId', v_aut_id, 'fonte', v_fonte),
     'alto', 'servidor');

  return jsonb_build_object('ok', true, 'caixa', to_jsonb(v_caixa) - 'senha_operador');
end;
$$;
revoke all on function public.app_caixa_fechar(bigint, numeric, jsonb, bigint, text, text) from public, anon;
grant execute on function public.app_caixa_fechar(bigint, numeric, jsonb, bigint, text, text) to authenticated, service_role;

-- ── Gravação direta pela API ──
-- Sem security definer: vale só para a chamada direta do app (current_user é o da
-- API). As funções do servidor e a manutenção no banco seguem livres.
create or replace function public.app_pp_caixa_gravacao_direta()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user not in ('anon', 'authenticated') then return new; end if;
  if tg_op = 'UPDATE' then
    -- Caixa fechado: a 379 só deixa passar a conferência da tesouraria.
    if old.status is distinct from 'fechado' then raise exception 'caixa_so_pela_funcao'; end if;
    return new;
  end if;
  if new.status is distinct from 'aberto' or not (coalesce(new.valor_abertura, 0) between 0 and 99999999.99)
     or new.valor_fechamento is not null or new.valor_esperado is not null or new.diferenca is not null
     or new.fechado_por is not null or new.fechado_em is not null then
    raise exception 'caixa_abertura_invalida';
  end if;
  new.aberto_por := public.app_usuario_id();
  return new;
end;
$$;
drop trigger if exists tg_caixa_a_gravacao_direta on public.tab_caixas;
create trigger tg_caixa_a_gravacao_direta before insert or update on public.tab_caixas
  for each row execute function public.app_pp_caixa_gravacao_direta();

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | false | true | false | 1
select
  has_function_privilege('authenticated', 'public.app_caixa_fechar(bigint, numeric, jsonb, bigint, text, text)', 'execute') as logado_fecha,
  has_function_privilege('anon', 'public.app_caixa_fechar(bigint, numeric, jsonb, bigint, text, text)', 'execute')          as anon_fecha,
  has_function_privilege('authenticated', 'public.app_caixa_movimentar(bigint, text, numeric, text, text, text)', 'execute') as logado_movimenta,
  has_function_privilege('authenticated', 'public.app_pp_caixa_dinheiro(bigint)', 'execute') as esperado_exposto,
  (select count(*) from pg_trigger where tgname = 'tg_caixa_a_gravacao_direta' and not tgisinternal) as gatilho;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop trigger if exists tg_caixa_a_gravacao_direta on public.tab_caixas;
-- drop function if exists public.app_pp_caixa_gravacao_direta();
-- drop function if exists public.app_caixa_fechar(bigint, numeric, jsonb, bigint, text, text);
-- drop function if exists public.app_caixa_movimentar(bigint, text, numeric, text, text, text);
-- create or replace function public.app_caixa_movimentar(
--   p_caixa_id  bigint,
--   p_tipo      text,
--   p_valor     numeric,
--   p_descricao text default null,
--   p_pin       text default null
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
-- begin
--   if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
--     perform public.app_assert_business_write_allowed(null, null);
--   end if;
--   if v_email = '' then
--     return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
--   end if;
--   if p_tipo is null or p_tipo not in ('sangria', 'suprimento') then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_TYPE');
--   end if;
--   if p_valor is null or p_valor <= 0 or p_valor > 99999999.99 or p_valor <> round(p_valor, 2) then
--     return jsonb_build_object('ok', false, 'code', 'INVALID_VALUE');
--   end if;
--   select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id;
--   if not found or v_caixa.loja_id is null
--      or not coalesce(public.app_pp_caixa_pode_gravar(v_caixa.loja_id), false) then
--     return jsonb_build_object('ok', false, 'code', 'CASH_NOT_FOUND');
--   end if;
--   select * into v_caixa from public.tab_caixas c where c.id = p_caixa_id for update;
--   if v_caixa.status is distinct from 'aberto' then
--     return jsonb_build_object('ok', false, 'code', 'CASH_CLOSED');
--   end if;
--   select * into v_user from public.tab_usuarios u where lower(trim(u.email)) = v_email limit 1;
--   v_aut_id := v_user.id;
--   v_aut_nome := coalesce(nullif(trim(v_user.nome), ''), v_email);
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
--     select coalesce(v_caixa.valor_abertura, 0) + coalesce(sum(
--              case
--                when m.tipo = 'suprimento' then m.valor
--                when m.tipo = 'sangria' then -m.valor
--                when m.tipo in ('venda', 'estorno')
--                     and split_part(regexp_replace(coalesce(m.descricao, ''), '^(Venda|Estorno)\s*', '', 'i'), ' · ', 1) ~* 'dinheiro'
--                  then case when m.tipo = 'venda' then m.valor else -m.valor end
--                else 0
--              end), 0)
--       into v_gaveta
--       from public.tab_caixa_mov m
--      where m.caixa_id = v_caixa.id;
--     if p_valor > v_gaveta then
--       return jsonb_build_object('ok', false, 'code', 'NOT_ENOUGH_CASH');
--     end if;
--   end if;
--   insert into public.tab_caixa_mov
--     (loja_id, caixa_id, tipo, valor, descricao, usuario_id, autorizado_por_id, autorizado_por_nome, autorizacao_fonte)
--   values
--     (v_caixa.loja_id, v_caixa.id, p_tipo, p_valor, v_desc, v_user.id, v_aut_id, v_aut_nome, v_fonte)
--   returning * into v_mov;
--   insert into public.tab_auditoria
--     (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
--   values
--     (v_caixa.loja_id, v_user.id, coalesce(nullif(trim(v_user.nome), ''), v_email), v_email,
--      p_tipo || '_caixa', 'caixa', v_caixa.id,
--      jsonb_build_object('movimentoId', v_mov.id, 'valor', p_valor, 'motivo', v_desc,
--        'autorizadoPor', v_aut_nome, 'autorizadoPorId', v_aut_id, 'fonte', v_fonte),
--      case when p_tipo = 'sangria' then 'alto' else 'medio' end, 'servidor');
--   return jsonb_build_object('ok', true, 'movimento', to_jsonb(v_mov));
-- end;
-- $$;
-- revoke all on function public.app_caixa_movimentar(bigint, text, numeric, text, text) from public, anon;
-- grant execute on function public.app_caixa_movimentar(bigint, text, numeric, text, text) to authenticated, service_role;
-- drop policy if exists pp_caixa_mov_direto_so_venda on public.tab_caixa_mov;
-- create policy pp_caixa_mov_direto_so_venda on public.tab_caixa_mov
--   as restrictive for insert to anon, authenticated
--   with check (tipo = 'venda' and valor >= 0 and valor <> 'NaN'::numeric
--               and autorizado_por_id is null and autorizado_por_nome is null and autorizacao_fonte is null);
-- drop function if exists public.app_pp_caixa_dinheiro(bigint);
-- drop index if exists public.uq_tab_caixa_mov_chave;
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
