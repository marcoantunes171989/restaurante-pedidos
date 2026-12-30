-- ════════════════════════════════════════════════════════════
--  380 — Sangria e suprimento conferidos no servidor
--
--  Escopo-release: prod
--
--  Antes: o app inseria direto em tab_caixa_mov. O banco aceitava qualquer tipo
--  e valor (inclusive negativo), sem PIN e sem auditoria. Quem pode lançar, só
--  em caixa aberto e caixa fechado imutável já são da 379, que esta completa.
--
--  Agora:
--   * sangria e suprimento só por app_caixa_movimentar: quem chama segue a regra
--     de acesso ao caixa da 379; caixa aberto; valor maior que zero, com até 2 casas;
--   * sangria também exige poder receber pagamento (conferência do PIN) e segue a regra de PIN da empresa (357/358/378) e não passa do
--     dinheiro que há na gaveta; suprimento não pede PIN;
--   * o movimento guarda quem autorizou e vai para a auditoria;
--   * o insert direto passa a aceitar só venda (caminho sem a 218), sem valor
--     negativo e sem os campos de autorização.
--
--  Recusa: a função responde {"ok": false, "code": ...} sem levantar erro, para
--  não desfazer a contagem de PIN errado da 378.
--
--  Ordem: publicar o app antes (ele usa a função quando ela existe) e aplicar a
--  migration em seguida. App antigo com a migration não registra sangria nem
--  suprimento. Requer 358 e 379; idempotente.
--
--  Desfazer: bloco "Rollback" no fim do arquivo (as colunas ficam, com o que já foi gravado).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_caixa_conferir_supervisor(bigint,text)') is null
     or to_regprocedure('public.fn_loja_tem_supervisor_pin(bigint)') is null
     or to_regprocedure('public.app_pp_caixa_pode_gravar(bigint)') is null then
    raise exception 'precheck 380: aplique antes as migrations 357/358 e 379.';
  end if;
end;
$pre$;

-- O id é de tab_usuarios (supervisor / sem_pin) ou de tab_autorizadores_caixa
-- (fiscal_caixa): autorizacao_fonte diz qual. Sem chave estrangeira de propósito.
alter table public.tab_caixa_mov add column if not exists autorizado_por_id   bigint;
alter table public.tab_caixa_mov add column if not exists autorizado_por_nome text;
alter table public.tab_caixa_mov add column if not exists autorizacao_fonte   text;

create or replace function public.app_caixa_movimentar(
  p_caixa_id  bigint,
  p_tipo      text,
  p_valor     numeric,
  p_descricao text default null,
  p_pin       text default null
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
    select coalesce(v_caixa.valor_abertura, 0) + coalesce(sum(
             case
               when m.tipo = 'suprimento' then m.valor
               when m.tipo = 'sangria' then -m.valor
               when m.tipo in ('venda', 'estorno')
                    and split_part(regexp_replace(coalesce(m.descricao, ''), '^(Venda|Estorno)\s*', '', 'i'), ' · ', 1) ~* 'dinheiro'
                 then case when m.tipo = 'venda' then m.valor else -m.valor end
               else 0
             end), 0)
      into v_gaveta
      from public.tab_caixa_mov m
     where m.caixa_id = v_caixa.id;
    if p_valor > v_gaveta then
      return jsonb_build_object('ok', false, 'code', 'NOT_ENOUGH_CASH');
    end if;
  end if;

  insert into public.tab_caixa_mov
    (loja_id, caixa_id, tipo, valor, descricao, usuario_id, autorizado_por_id, autorizado_por_nome, autorizacao_fonte)
  values
    (v_caixa.loja_id, v_caixa.id, p_tipo, p_valor, v_desc, v_user.id, v_aut_id, v_aut_nome, v_fonte)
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

revoke all on function public.app_caixa_movimentar(bigint, text, numeric, text, text) from public, anon;
grant execute on function public.app_caixa_movimentar(bigint, text, numeric, text, text) to authenticated, service_role;

-- Restritiva: soma-se à política por empresa. Funções do servidor não passam por ela.
alter table public.tab_caixa_mov enable row level security;
drop policy if exists pp_caixa_mov_direto_so_venda on public.tab_caixa_mov;
create policy pp_caixa_mov_direto_so_venda on public.tab_caixa_mov
  as restrictive for insert to anon, authenticated
  with check (tipo = 'venda' and valor >= 0 and valor <> 'NaN'::numeric
              and autorizado_por_id is null and autorizado_por_nome is null and autorizacao_fonte is null);
revoke insert on public.tab_caixa_mov from anon;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | false | true | false
select
  has_function_privilege('authenticated', 'public.app_caixa_movimentar(bigint,text,numeric,text,text)', 'execute') as logado_chama,
  has_function_privilege('anon', 'public.app_caixa_movimentar(bigint,text,numeric,text,text)', 'execute')          as anon_chama,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tab_caixa_mov'
           and policyname = 'pp_caixa_mov_direto_so_venda' and permissive = 'RESTRICTIVE')                          as trava_direta,
  has_table_privilege('anon', 'public.tab_caixa_mov', 'insert')                                                     as anon_insere;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop policy if exists pp_caixa_mov_direto_so_venda on public.tab_caixa_mov;
-- grant insert on public.tab_caixa_mov to anon;
-- drop function if exists public.app_caixa_movimentar(bigint, text, numeric, text, text);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
