-- ════════════════════════════════════════════════════════════
--  286 — Cardápio do cliente: cancelar o próprio pedido e etiquetas
--        na avaliação
--
--  Requer a 216 (app_limite_publico e pub_pesquisa_satisfacao protegida).
--  Roda no HOMOLOGAÇÃO e na PRODUÇÃO; rode primeiro no HOMOLOGAÇÃO.
--
--  1) pub_cancelar_pedido(p_loja_id, p_pedido_id, p_telefone)
--     O cliente cancela o PRÓPRIO pedido feito pelo link (entrega,
--     retirada ou consumo no local), e só enquanto a loja ainda não
--     começou: status "recebido" e pagamento não confirmado.
--       • o pedido precisa ser da loja e do mesmo telefone informado
--         (pedido de outro cliente responde igual a "não encontrado")
--       • pedido de mesa (QR) não entra: ali quem cancela é a equipe
--       • no máximo 10 tentativas a cada 10 min por visitante e loja
--       • grava status "cancelado" e o motivo "Cancelado pelo cliente"
--     Devolve jsonb { ok, codigo }. Não mexe em pagamento, estoque,
--     impressão nem em nenhum outro pedido — o mesmo efeito do
--     cancelamento feito pela equipe (app_pedido_atualizar_status).
--     Fora do escopo do write fence PDB-I2D1, como pub_criar_pedido_entrega
--     (207): classificada em excludedWriters pela migration 287.
--
--  2) Etiquetas da avaliação
--     Coluna nova tab_pesquisa_satisfacao.etiquetas (text[]). A função
--     pub_pesquisa_satisfacao continua com a MESMA assinatura e lê as
--     etiquetas de p_notas -> 'etiquetas' (só as 5 conhecidas). Todo o
--     resto do corpo é o da 216.
--
--  Não altera permissões de funções existentes nem dados das lojas.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- drop function if exists public.pub_cancelar_pedido(bigint, text, text);
-- create or replace function public.pub_pesquisa_satisfacao(
--   p_pedido_id text, p_loja_id bigint, p_telefone text, p_mesa text, p_origem text,
--   p_notas jsonb, p_comentario text
-- ) returns void
-- language plpgsql security definer set search_path = public as $$
-- -- [protecao 216]
-- declare
--   v_telefone text;
-- begin
--   select p.cliente_telefone into v_telefone
--     from public.tab_pedidos p
--    where p.id = p_pedido_id and p.loja_id = p_loja_id
--      and p.status = 'entregue' and p.status_pagamento = 'pago';
--   if not found then return; end if;
--   insert into public.tab_pesquisa_satisfacao
--     (pedido_id, loja_id, cliente_telefone, mesa, origem,
--      exp_geral, facilidade, tempo, qualidade, cardapio, atendimento, status_pedido, recomendacao, comentario)
--   values
--     (p_pedido_id, p_loja_id, v_telefone, nullif(left(p_mesa, 60), ''), nullif(left(p_origem, 20), ''),
--      nullif(p_notas->>'exp_geral','')::smallint,
--      nullif(p_notas->>'facilidade','')::smallint,
--      nullif(p_notas->>'tempo','')::smallint,
--      nullif(p_notas->>'qualidade','')::smallint,
--      nullif(p_notas->>'cardapio','')::smallint,
--      nullif(p_notas->>'atendimento','')::smallint,
--      nullif(p_notas->>'status_pedido','')::smallint,
--      nullif(p_notas->>'recomendacao','')::smallint,
--      nullif(left(p_comentario, 1000), ''))
--   on conflict (pedido_id) do nothing;
-- end;
-- $$;
-- alter table public.tab_pesquisa_satisfacao drop column if exists etiquetas;
-- notify pgrst, 'reload schema';

begin;

-- ── 0) Conferência: só prossegue com a base esperada ──
do $pre$
begin
  if to_regprocedure('public.app_limite_publico(text, bigint, text, integer, integer)') is null then
    raise exception 'migration 286: app_limite_publico ausente — aplique a 216 antes';
  end if;
  if to_regprocedure('public.pub_pesquisa_satisfacao(text, bigint, text, text, text, jsonb, text)') is null then
    raise exception 'migration 286: pub_pesquisa_satisfacao(text, bigint, text, text, text, jsonb, text) ausente — aplique a 216 antes';
  end if;
  if not exists (
    select 1 from pg_proc p
     where p.oid = 'public.pub_pesquisa_satisfacao(text, bigint, text, text, text, jsonb, text)'::regprocedure
       and position('[protecao 216]' in p.prosrc) > 0
  ) then
    raise exception 'migration 286: pub_pesquisa_satisfacao não é a versão protegida da 216 — fail-closed';
  end if;
end;
$pre$;

-- ── 1) Etiquetas da avaliação ──
alter table public.tab_pesquisa_satisfacao add column if not exists etiquetas text[];

comment on column public.tab_pesquisa_satisfacao.etiquetas is
  'O que o cliente mais gostou (migration 286): sabor, tempo, embalagem, atendimento, preco. Nulo = não marcou nada.';

create or replace function public.pub_pesquisa_satisfacao(
  p_pedido_id text, p_loja_id bigint, p_telefone text, p_mesa text, p_origem text,
  p_notas jsonb, p_comentario text
) returns void
language plpgsql security definer set search_path = public as $$
-- [protecao 216] [etiquetas 286]
declare
  v_telefone  text;
  v_etiquetas text[];
begin
  select p.cliente_telefone into v_telefone
    from public.tab_pedidos p
   where p.id = p_pedido_id and p.loja_id = p_loja_id
     and p.status = 'entregue' and p.status_pagamento = 'pago';
  if not found then return; end if;

  -- Só as etiquetas conhecidas, sem repetição; qualquer outra coisa é ignorada.
  if jsonb_typeof(p_notas -> 'etiquetas') = 'array' then
    select array_agg(distinct e.valor order by e.valor) into v_etiquetas
      from jsonb_array_elements_text(p_notas -> 'etiquetas') as e(valor)
     where e.valor in ('sabor', 'tempo', 'embalagem', 'atendimento', 'preco');
  end if;

  insert into public.tab_pesquisa_satisfacao
    (pedido_id, loja_id, cliente_telefone, mesa, origem,
     exp_geral, facilidade, tempo, qualidade, cardapio, atendimento, status_pedido, recomendacao, comentario, etiquetas)
  values
    (p_pedido_id, p_loja_id, v_telefone, nullif(left(p_mesa, 60), ''), nullif(left(p_origem, 20), ''),
     nullif(p_notas->>'exp_geral','')::smallint,
     nullif(p_notas->>'facilidade','')::smallint,
     nullif(p_notas->>'tempo','')::smallint,
     nullif(p_notas->>'qualidade','')::smallint,
     nullif(p_notas->>'cardapio','')::smallint,
     nullif(p_notas->>'atendimento','')::smallint,
     nullif(p_notas->>'status_pedido','')::smallint,
     nullif(p_notas->>'recomendacao','')::smallint,
     nullif(left(p_comentario, 1000), ''),
     v_etiquetas)
  on conflict (pedido_id) do nothing;
end;
$$;

-- ── 2) Cancelamento pelo cliente ──
create or replace function public.pub_cancelar_pedido(
  p_loja_id bigint, p_pedido_id text, p_telefone text
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
-- [cancelamento 286] só o próprio pedido do link, enquanto "recebido" e não pago.
declare
  v_tel    text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_pedido public.tab_pedidos%rowtype;
begin
  if p_loja_id is null or nullif(btrim(coalesce(p_pedido_id, '')), '') is null or length(v_tel) < 10
     or not exists (select 1 from public.tab_lojas l where l.id = p_loja_id and l.ativo is not false) then
    return jsonb_build_object('ok', false, 'codigo', 'nao_encontrado');
  end if;

  if not public.app_limite_publico('cancelar_pedido', p_loja_id, v_tel, 10, 10) then
    raise exception 'Muitas tentativas. Aguarde alguns minutos.' using errcode = 'PT429';
  end if;

  select * into v_pedido
    from public.tab_pedidos p
   where p.id = p_pedido_id and p.loja_id = p_loja_id
   for update;

  -- Pedido de outra pessoa responde igual a pedido inexistente (não revela nada).
  if not found
     or v_pedido.cliente_telefone is distinct from v_tel
     or coalesce(v_pedido.mesa, '') !~* '^\s*Externo' then
    return jsonb_build_object('ok', false, 'codigo', 'nao_encontrado');
  end if;

  if v_pedido.status = 'cancelado' then
    return jsonb_build_object('ok', true, 'codigo', 'ja_cancelado');
  end if;
  if v_pedido.status_pagamento = 'pago' then
    return jsonb_build_object('ok', false, 'codigo', 'ja_pago');
  end if;
  if v_pedido.status <> 'recebido' then
    return jsonb_build_object('ok', false, 'codigo', 'ja_em_preparo');
  end if;

  update public.tab_pedidos
     set status = 'cancelado',
         motivo_cancelamento = 'Cancelado pelo cliente'
   where id = v_pedido.id;

  return jsonb_build_object('ok', true, 'codigo', 'cancelado');
end;
$$;

revoke all on function public.pub_cancelar_pedido(bigint, text, text) from public;
revoke all on function public.pub_cancelar_pedido(bigint, text, text) from anon, authenticated;
grant execute on function public.pub_cancelar_pedido(bigint, text, text) to anon, authenticated;

comment on function public.pub_cancelar_pedido(bigint, text, text) is
  'Cardápio do cliente: cancela o próprio pedido do link (mesma loja e mesmo telefone), só enquanto '
  'está "recebido" e não pago. Motivo gravado: "Cancelado pelo cliente". Limite de 10 tentativas a cada 10 min.';

commit;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true | false
select
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_pesquisa_satisfacao' and column_name = 'etiquetas') as tem_coluna_etiquetas,
  position('[etiquetas 286]' in (select p.prosrc from pg_proc p where p.oid = 'public.pub_pesquisa_satisfacao(text, bigint, text, text, text, jsonb, text)'::regprocedure)) > 0 as pesquisa_grava_etiquetas,
  has_function_privilege('anon', 'public.pub_cancelar_pedido(bigint, text, text)', 'execute') as cardapio_pode_cancelar,
  has_table_privilege('anon', 'public.tab_pedidos', 'update') as navegador_altera_pedidos_direto;
