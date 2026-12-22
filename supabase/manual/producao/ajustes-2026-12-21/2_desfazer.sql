-- ════════════════════════════════════════════════════════════════════════
--  SÓ PRODUÇÃO — desfaz o ajuste 2
--  Volta o texto exato que estava na produção em 21/12/2026.
-- ════════════════════════════════════════════════════════════════════════
begin;
set local lock_timeout = '5s';

do $pre$
declare v text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure('public.cupom_validar(bigint, text, numeric, text)');
  if v is null or v not in ('14142b7a728edff7555f5c16a03092d2', '80c32025089fcb5089a012f3a711917a') then
    raise exception 'A função public.cupom_validar mudou desde a conferência (%). Nada foi alterado.', coalesce(v, 'ausente');
  end if;
end $pre$;

CREATE OR REPLACE FUNCTION public.cupom_validar(p_loja_id bigint, p_codigo text, p_valor_conta numeric, p_canal text DEFAULT 'interno'::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
return json_build_object('ok', false, 'status', 'nao_encontrado', 'motivo', 'Cupom invalido - codigo nao encontrado.');
end if;
if not c.ativo then
return json_build_object('ok', false, 'status', 'inativo', 'motivo', 'Cupom invalido - desativado.');
end if;
if coalesce(c.canal, 'ambos') = 'interno' and v_canal = 'externo' then
return json_build_object('ok', false, 'status', 'canal', 'motivo', 'Este cupom e valido apenas para consumo interno (mesa).');
end if;
if coalesce(c.canal, 'ambos') = 'externo' and v_canal = 'interno' then
return json_build_object('ok', false, 'status', 'canal', 'motivo', 'Este cupom e valido apenas para pedidos externos (delivery).');
end if;
if c.inicio_em is not null and now() < c.inicio_em then
return json_build_object('ok', false, 'status', 'ainda_nao', 'motivo', 'Fora do prazo - ainda nao vigora.');
end if;
if c.fim_em is not null and now() > c.fim_em then
return json_build_object('ok', false, 'status', 'expirado', 'motivo', 'Fora do prazo - cupom expirado.');
end if;
v_hora := (timezone('America/Sao_Paulo', now()))::time;
v_hi := c.hora_inicio;
v_hf := c.hora_fim;
if v_hi is not null and v_hf is not null then
if v_hi <= v_hf then
if v_hora < v_hi or v_hora > v_hf then
return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom fora do horario permitido (' || to_char(v_hi, 'HH24:MI') || ' as ' || to_char(v_hf, 'HH24:MI') || ').');
end if;
else
if v_hora < v_hi and v_hora > v_hf then
return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom fora do horario permitido (' || to_char(v_hi, 'HH24:MI') || ' as ' || to_char(v_hf, 'HH24:MI') || ').');
end if;
end if;
elsif v_hi is not null and v_hora < v_hi then
return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom disponivel a partir das ' || to_char(v_hi, 'HH24:MI') || '.');
elsif v_hf is not null and v_hora > v_hf then
return json_build_object('ok', false, 'status', 'horario', 'motivo', 'Cupom disponivel ate as ' || to_char(v_hf, 'HH24:MI') || '.');
end if;
if coalesce(p_valor_conta, 0) < coalesce(c.minimo_compra, 0) then
return json_build_object('ok', false, 'status', 'minimo', 'motivo', 'Consumo minimo de R$ ' || to_char(c.minimo_compra, 'FM999999990.00') || ' para usar este cupom.', 'minimoCompra', c.minimo_compra);
end if;
v_restantes := case when c.quantidade_total is null then null else greatest(0, c.quantidade_total - c.quantidade_usada) end;
if v_restantes is not null and v_restantes <= 0 then
return json_build_object('ok', false, 'status', 'esgotado', 'motivo', 'Quantidade esgotada.');
end if;
v_desconto := case when c.tipo = 'valor' then c.valor else round(coalesce(p_valor_conta, 0) * c.valor / 100.0, 2) end;
v_desconto := least(greatest(v_desconto, 0), coalesce(p_valor_conta, 0));
return json_build_object('ok', true, 'status', 'valido', 'id', c.id, 'codigo', c.codigo, 'descricao', c.descricao, 'tipo', c.tipo, 'valor', c.valor, 'desconto', v_desconto, 'restantes', v_restantes, 'canal', coalesce(c.canal, 'ambos'));
end; $function$;
revoke all on function public.cupom_validar(bigint, text, numeric, text) from public;
grant execute on function public.cupom_validar(bigint, text, numeric, text) to anon, authenticated;

notify pgrst, 'reload schema';
commit;

-- Conferência. Esperado: false | true
select pg_get_functiondef('public.cupom_validar(bigint, text, numeric, text)'::regprocedure) like '%quantidadeTotal%' as tem_detalhes,
       has_function_privilege('anon', 'public.cupom_validar(bigint, text, numeric, text)', 'execute') as anonimo_valida;
