-- ════════════════════════════════════════════════════════════
--  382 — Horário do cardápio: a madrugada pertence ao turno do dia anterior.
--
--  Antes: com segunda fechada e terça das 18:00 às 02:00, um pedido na terça
--  às 00:30 era aceito, porque o turno de terça valia também para a madrugada
--  da própria terça.
--
--  Agora: no dia atual, turno que vira a meia-noite só vale a partir da hora
--  de abrir. A madrugada continua coberta pelo turno do dia anterior (a parte
--  de pub_criar_pedido_v2 que olha o dia de ontem não muda).
--
--  Só essa linha de pub_criar_pedido_v2 é trocada, a partir da definição que
--  está no banco: serve para o corpo da 166 (PROD) e o da 169 (HML); dono,
--  permissões, security definer e search_path ficam como estão.
--  Em HML, rode a 383 em seguida. Pode rodar mais de uma vez.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- do $rb$
-- begin
--   execute replace(
--     pg_get_functiondef('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)'::regprocedure),
--     'if v_min >= v_abre then v_aberto := true; exit; end if;',
--     'if v_min >= v_abre or v_min < v_fecha then v_aberto := true; exit; end if;');
-- end
-- $rb$;
-- notify pgrst, 'reload schema';

do $mig$
declare
  v_oid    regprocedure := to_regprocedure('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)');
  v_antigo constant text := 'if v_min >= v_abre or v_min < v_fecha then v_aberto := true; exit; end if;';
  v_novo   constant text := 'if v_min >= v_abre then v_aberto := true; exit; end if;';
  v_src    text;
begin
  if v_oid is null then raise exception '382: pub_criar_pedido_v2 ausente (requer a 166)'; end if;
  select p.prosrc into v_src from pg_proc p where p.oid = v_oid;
  if position(v_antigo in v_src) > 0 then
    execute replace(pg_get_functiondef(v_oid), v_antigo, v_novo);
    select p.prosrc into v_src from pg_proc p where p.oid = v_oid;
  end if;
  -- A regra nova só é segura junto com a do turno de ontem.
  if position(v_antigo in v_src) > 0 or position(v_novo in v_src) = 0
     or position('if v_fecha < v_abre and v_min < v_fecha then' in v_src) = 0 then
    raise exception '382: pub_criar_pedido_v2 não está na versão esperada; nada foi alterado';
  end if;
end
$mig$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select position('if v_min >= v_abre then v_aberto' in p.prosrc) > 0 as regra_nova,
       has_function_privilege('anon', p.oid, 'execute') as cardapio_continua_pedindo
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'pub_criar_pedido_v2';
