-- ════════════════════════════════════════════════════════════
--  384 — Pedido do cliente encontrado com e sem o 9 do celular.
--
--  Antes: pedido feito com 31 99699-2216 não era encontrado quando o WhatsApp
--  entregava 31 9699-2216. O robô dizia que não havia pedido.
--
--  Agora pub_acompanhar_pedidos (316) e whatsapp_cliente_contexto (245) aceitam
--  as duas formas do MESMO celular. Só vale quando o número de 8 dígitos começa
--  com 6, 7, 8 ou 9: de 2 a 5 é telefone fixo e pode ser de outra pessoa.
--  DDD diferente nunca se mistura e a busca continua presa à loja.
--  Cancelar pedido, mapa do entregador, pontos e cadastro seguem exatos.
--
--  Só a comparação do telefone é trocada, a partir da definição que está no
--  banco (dono, permissões, limite de consultas e proteções ficam como estão).
--  Pode rodar mais de uma vez.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- do $rb$
-- declare
--   v_novo constant text := '= any ((select public.app_pp_formas_do_celular(v_tel))::text[])';
-- begin
--   execute replace(pg_get_functiondef('public.pub_acompanhar_pedidos(bigint, text, text)'::regprocedure), v_novo, '= v_tel');
--   execute replace(pg_get_functiondef('public.whatsapp_cliente_contexto(bigint, text)'::regprocedure), v_novo, '= v_tel');
-- end
-- $rb$;
-- drop function if exists public.app_pp_formas_do_celular(text);
-- notify pgrst, 'reload schema';

-- p_tel: só dígitos, DDD + número. Devolve o próprio número e, se for celular, a outra forma.
create or replace function public.app_pp_formas_do_celular(p_tel text)
returns text[] language sql immutable set search_path = public as $$
  select case
    when p_tel ~ '^[0-9]{2}9[6-9][0-9]{7}$' then array[p_tel, left(p_tel, 2) || right(p_tel, 8)]
    when p_tel ~ '^[0-9]{2}[6-9][0-9]{7}$'  then array[p_tel, left(p_tel, 2) || '9' || right(p_tel, 8)]
    else array[p_tel]
  end
$$;
revoke all on function public.app_pp_formas_do_celular(text) from public, anon, authenticated;

do $mig$
declare
  v_novo constant text := '= any ((select public.app_pp_formas_do_celular(v_tel))::text[])';
  v_acomp regprocedure := to_regprocedure('public.pub_acompanhar_pedidos(bigint, text, text)');
  v_ctx   regprocedure := to_regprocedure('public.whatsapp_cliente_contexto(bigint, text)');
  v_src   text;
begin
  if v_acomp is null or v_ctx is null then raise exception '384: faltam as migrations 245 ou 316; nada foi alterado'; end if;

  execute replace(pg_get_functiondef(v_acomp), 'p.cliente_telefone = v_tel', 'p.cliente_telefone ' || v_novo);
  execute replace(pg_get_functiondef(v_ctx), $t$, '\D', '', 'g') = v_tel$t$, $t$, '\D', '', 'g') $t$ || v_novo);

  select p.prosrc into v_src from pg_proc p where p.oid = v_acomp;
  if position('v_por_telefone and p.cliente_telefone ' || v_novo in v_src) = 0 then
    raise exception '384: pub_acompanhar_pedidos não está na versão esperada; nada foi alterado';
  end if;
  select p.prosrc into v_src from pg_proc p where p.oid = v_ctx;
  if (length(v_src) - length(replace(v_src, v_novo, ''))) / length(v_novo) <> 3 then
    raise exception '384: whatsapp_cliente_contexto não está na versão esperada; nada foi alterado';
  end if;
end
$mig$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: {31996992216,3196992216} | {1134567890} | true | false | false
select public.app_pp_formas_do_celular('31996992216') as celular,
       public.app_pp_formas_do_celular('1134567890') as fixo,
       has_function_privilege('anon', 'public.pub_acompanhar_pedidos(bigint, text, text)', 'execute') as cliente_consulta,
       has_function_privilege('anon', 'public.whatsapp_cliente_contexto(bigint, text)', 'execute') as contexto_aberto,
       has_function_privilege('anon', 'public.app_pp_formas_do_celular(text)', 'execute') as ajudante_aberto;
