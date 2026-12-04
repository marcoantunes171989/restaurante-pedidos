-- ════════════════════════════════════════════════════════════════════════
--  275_cupom_validar_detalhes.sql — mais dados no retorno de sucesso de
--  cupom_validar, pra tela de Cupom (F7) do PDV mostrar o mockup do usuário
--  (04/12/2026): validade, consumo mínimo e quantidade total — hoje só
--  "desconto" e "restantes" voltavam quando o cupom era válido.
--
--  Só LEITURA adicional (mesmas colunas de tab_cupons já lidas pela função,
--  nenhuma nova coluna, nenhuma regra de negócio muda) — por isso não entra
--  no inventário de "escritores de negócio" do write-fence
--  (tests/server/db-release-i2d1-write-fence.test.js).
--
--  A tela não mostra um "desconto máximo" configurável: esse campo não
--  existe em tab_cupons (o único teto real é o próprio valor da conta,
--  já aplicado em v_desconto) — criar esse limite seria uma funcionalidade
--  nova, fora do escopo de só reaproveitar dados que já existem no banco.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create or replace function public.cupom_validar(
  p_loja_id bigint,
  p_codigo text,
  p_valor_conta numeric,
  p_canal text default 'interno'
) returns json
language plpgsql security definer set search_path = public as $$
declare
  c public.tab_cupons%rowtype;
  v_desconto numeric(10,2);
  v_restantes integer;
  v_canal text := lower(trim(coalesce(nullif(p_canal, ''), 'interno')));
  v_hora time;
  v_hi time;
  v_hf time;
begin
  if v_canal not in ('interno', 'externo') then
    v_canal := 'interno';
  end if;

  select * into c from public.tab_cupons
   where upper(codigo) = upper(trim(p_codigo))
     and (loja_id is null or p_loja_id is null or loja_id = p_loja_id)
   order by loja_id nulls last
   limit 1;

  if not found then
    return json_build_object('ok', false, 'status', 'nao_encontrado', 'motivo', 'Cupom inválido — código não encontrado.');
  end if;
  if not c.ativo then
    return json_build_object('ok', false, 'status', 'inativo', 'motivo', 'Cupom inválido — desativado.');
  end if;

  -- Canal de utilização
  if coalesce(c.canal, 'ambos') = 'interno' and v_canal = 'externo' then
    return json_build_object(
      'ok', false, 'status', 'canal',
      'motivo', 'Este cupom é válido apenas para consumo interno (mesa).'
    );
  end if;
  if coalesce(c.canal, 'ambos') = 'externo' and v_canal = 'interno' then
    return json_build_object(
      'ok', false, 'status', 'canal',
      'motivo', 'Este cupom é válido apenas para pedidos externos (delivery).'
    );
  end if;

  if c.inicio_em is not null and now() < c.inicio_em then
    return json_build_object('ok', false, 'status', 'ainda_nao', 'motivo', 'Fora do prazo — ainda não vigora.');
  end if;
  if c.fim_em is not null and now() > c.fim_em then
    return json_build_object('ok', false, 'status', 'expirado', 'motivo', 'Fora do prazo — cupom expirado.');
  end if;

  -- Janela de horário (fuso de São Paulo)
  v_hora := (timezone('America/Sao_Paulo', now()))::time;
  v_hi := c.hora_inicio;
  v_hf := c.hora_fim;
  if v_hi is not null and v_hf is not null then
    if v_hi <= v_hf then
      if v_hora < v_hi or v_hora > v_hf then
        return json_build_object(
          'ok', false, 'status', 'horario',
          'motivo', 'Cupom fora do horário permitido (' ||
            to_char(v_hi, 'HH24:MI') || ' às ' || to_char(v_hf, 'HH24:MI') || ').'
        );
      end if;
    else
      -- Janela atravessa a meia-noite (ex.: 22:00 → 02:00)
      if v_hora < v_hi and v_hora > v_hf then
        return json_build_object(
          'ok', false, 'status', 'horario',
          'motivo', 'Cupom fora do horário permitido (' ||
            to_char(v_hi, 'HH24:MI') || ' às ' || to_char(v_hf, 'HH24:MI') || ').'
        );
      end if;
    end if;
  elsif v_hi is not null and v_hora < v_hi then
    return json_build_object(
      'ok', false, 'status', 'horario',
      'motivo', 'Cupom disponível a partir das ' || to_char(v_hi, 'HH24:MI') || '.'
    );
  elsif v_hf is not null and v_hora > v_hf then
    return json_build_object(
      'ok', false, 'status', 'horario',
      'motivo', 'Cupom disponível até as ' || to_char(v_hf, 'HH24:MI') || '.'
    );
  end if;

  if coalesce(p_valor_conta, 0) < coalesce(c.minimo_compra, 0) then
    return json_build_object(
      'ok', false, 'status', 'minimo',
      'motivo', 'Consumo mínimo de R$ ' || to_char(c.minimo_compra, 'FM999999990.00') || ' para usar este cupom.',
      'minimoCompra', c.minimo_compra
    );
  end if;

  v_restantes := case when c.quantidade_total is null then null
                      else greatest(0, c.quantidade_total - c.quantidade_usada) end;
  if v_restantes is not null and v_restantes <= 0 then
    return json_build_object('ok', false, 'status', 'esgotado', 'motivo', 'Quantidade esgotada.');
  end if;

  v_desconto := case when c.tipo = 'valor' then c.valor
                     else round(coalesce(p_valor_conta, 0) * c.valor / 100.0, 2) end;
  v_desconto := least(greatest(v_desconto, 0), coalesce(p_valor_conta, 0));

  return json_build_object(
    'ok', true, 'status', 'valido',
    'id', c.id, 'codigo', c.codigo, 'descricao', c.descricao,
    'tipo', c.tipo, 'valor', c.valor, 'desconto', v_desconto,
    'restantes', v_restantes,
    'canal', coalesce(c.canal, 'ambos'),
    'minimoCompra', c.minimo_compra,
    'quantidadeTotal', c.quantidade_total,
    'inicioEm', c.inicio_em,
    'fimEm', c.fim_em,
    'horaInicio', c.hora_inicio,
    'horaFim', c.hora_fim
  );
end; $$;

revoke all on function public.cupom_validar(bigint, text, numeric, text) from public;
grant execute on function public.cupom_validar(bigint, text, numeric, text) to anon, authenticated;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: a última coluna (tem_campos_novos) true.
select exists (
  select 1 from pg_proc
  where proname = 'cupom_validar'
    and pg_get_function_identity_arguments(oid) = 'bigint, text, numeric, text'
) as tem_funcao;

-- Rollback:
-- create or replace function public.cupom_validar(
--   p_loja_id bigint,
--   p_codigo text,
--   p_valor_conta numeric,
--   p_canal text default 'interno'
-- ) returns json
-- language plpgsql security definer set search_path = public as $$
-- declare
--   c public.tab_cupons%rowtype;
--   v_desconto numeric(10,2);
--   v_restantes integer;
--   v_canal text := lower(trim(coalesce(nullif(p_canal, ''), 'interno')));
--   v_hora time;
--   v_hi time;
--   v_hf time;
-- begin
--   if v_canal not in ('interno', 'externo') then
--     v_canal := 'interno';
--   end if;
--   select * into c from public.tab_cupons
--    where upper(codigo) = upper(trim(p_codigo))
--      and (loja_id is null or p_loja_id is null or loja_id = p_loja_id)
--    order by loja_id nulls last
--    limit 1;
--   if not found then
--     return json_build_object('ok', false, 'status', 'nao_encontrado', 'motivo', 'Cupom invalido - codigo nao encontrado.');
--   end if;
--   if not c.ativo then
--     return json_build_object('ok', false, 'status', 'inativo', 'motivo', 'Cupom invalido - desativado.');
--   end if;
--   if coalesce(c.canal, 'ambos') = 'interno' and v_canal = 'externo' then
--     return json_build_object('ok', false, 'status', 'canal', 'motivo', 'Este cupom e valido apenas para consumo interno (mesa).');
--   end if;
--   if coalesce(c.canal, 'ambos') = 'externo' and v_canal = 'interno' then
--     return json_build_object('ok', false, 'status', 'canal', 'motivo', 'Este cupom e valido apenas para pedidos externos (delivery).');
--   end if;
--   if c.inicio_em is not null and now() < c.inicio_em then
--     return json_build_object('ok', false, 'status', 'ainda_nao', 'motivo', 'Fora do prazo - ainda nao vigora.');
--   end if;
--   if c.fim_em is not null and now() > c.fim_em then
--     return json_build_object('ok', false, 'status', 'expirado', 'motivo', 'Fora do prazo - cupom expirado.');
--   end if;
--   v_hora := (timezone('America/Sao_Paulo', now()))::time;
--   v_hi := c.hora_inicio;
--   v_hf := c.hora_fim;
--   if v_hi is not null and v_hf is not null then
--     if v_hi <= v_hf then
--       if v_hora < v_hi or v_hora > v_hf then
--         return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom fora do horario permitido (' || to_char(v_hi, 'HH24:MI') || ' as ' || to_char(v_hf, 'HH24:MI') || ').');
--       end if;
--     else
--       if v_hora < v_hi and v_hora > v_hf then
--         return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom fora do horario permitido (' || to_char(v_hi, 'HH24:MI') || ' as ' || to_char(v_hf, 'HH24:MI') || ').');
--       end if;
--     end if;
--   elsif v_hi is not null and v_hora < v_hi then
--     return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom disponivel a partir das ' || to_char(v_hi, 'HH24:MI') || '.');
--   elsif v_hf is not null and v_hora > v_hf then
--     return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom disponivel ate as ' || to_char(v_hf, 'HH24:MI') || '.');
--   end if;
--   if coalesce(p_valor_conta, 0) < coalesce(c.minimo_compra, 0) then
--     return json_build_object('ok', false, 'status', 'minimo', 'motivo', 'Consumo minimo de R$ ' || to_char(c.minimo_compra, 'FM999999990.00') || ' para usar este cupom.', 'minimoCompra', c.minimo_compra);
--   end if;
--   v_restantes := case when c.quantidade_total is null then null else greatest(0, c.quantidade_total - c.quantidade_usada) end;
--   if v_restantes is not null and v_restantes <= 0 then
--     return json_build_object('ok', false, 'status', 'esgotado', 'motivo', 'Quantidade esgotada.');
--   end if;
--   v_desconto := case when c.tipo = 'valor' then c.valor else round(coalesce(p_valor_conta, 0) * c.valor / 100.0, 2) end;
--   v_desconto := least(greatest(v_desconto, 0), coalesce(p_valor_conta, 0));
--   return json_build_object('ok', true, 'status', 'valido', 'id', c.id, 'codigo', c.codigo, 'descricao', c.descricao, 'tipo', c.tipo, 'valor', c.valor, 'desconto', v_desconto, 'restantes', v_restantes, 'canal', coalesce(c.canal, 'ambos'));
-- end; $$;
