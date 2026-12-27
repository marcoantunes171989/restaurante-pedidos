-- ════════════════════════════════════════════════════════════
--  408 — Promoção oculta no cardápio não entra no preço do pedido.
--
--  Escopo-release: prod
--
--  Antes: com "Exibir no cardápio externo" desligado, o cardápio e o robô do
--  WhatsApp não recebiam a promoção (pub_promocoes_publico, 123), mas
--  pub_criar_pedido_v2 aplicava o desconto assim mesmo. O cliente via R$ 25,00
--  e o pedido era gravado a R$ 20,00.
--
--  Agora pub_criar_pedido_v2 usa o mesmo filtro da tela (mostrar_cardapio):
--    * desconto por produto, categoria ou geral oculto não muda o preço;
--    * combo oculto é recusado como combo inválido, igual ao combo encerrado.
--  Vale também para pub_criar_pedido_entrega (207), que chama essa função.
--  Tablet, garçom e caixa não passam por ela e não mudam. Pedidos já gravados
--  não são recalculados.
--
--  Só essas duas linhas são trocadas, a partir da definição que está no banco
--  (dono, permissões, security definer e search_path ficam como estão). O
--  corpo anterior é conferido inteiro, sem contar o CR de fim de linha:
--    87c72c22e01e0c28f6b24e778efbd619  166 com a linha da 382
--    a59943f5b5b8dc6bb67b6189ee1737be  162 (trava de manutenção) com a da 382: HML
--    b270d0b4c296240ae8ba76b0aba75d39  169 (trava de manutenção) com a da 382
--  Onde existe a conferência de cobertura da trava (HML), o md5 registrado
--  nela passa a ser o novo, como na 383.
--  Requer 039 e 382. Pode rodar mais de uma vez. Depois da 408 não rode a 383
--  de novo: ela para com erro, sem alterar nada. Para desfazer a 382, desfaça
--  antes a 408.
--
--  O desfazer devolve o corpo anterior byte a byte e confere o md5. O corpo
--  completo por extenso está em supabase/manual/408_desfazer_corpo_completo.sql.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- do $rb$
-- declare
--   v_oid regprocedure := 'public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)'::regprocedure;
--   v_probe regprocedure := to_regprocedure('public.app_db_release_write_coverage_probe()');
--   v_antes text;
--   v_depois text;
-- begin
--   select md5(replace(p.prosrc, E'\r', '')) into v_antes from pg_proc p where p.oid = v_oid;
--   if v_antes in ('87c72c22e01e0c28f6b24e778efbd619', 'b270d0b4c296240ae8ba76b0aba75d39', 'a59943f5b5b8dc6bb67b6189ee1737be') then return; end if;
--   execute replace(replace(pg_get_functiondef(v_oid),
--     $t$pr.mostrar_cardapio is true and coalesce(pr.tipo, '') is distinct from 'combo'$t$,
--     $t$coalesce(pr.tipo, '') is distinct from 'combo'$t$),
--     $t$or v_pr.ativo is not true or v_pr.mostrar_cardapio is not true$t$,
--     $t$or v_pr.ativo is not true$t$);
--   select md5(replace(p.prosrc, E'\r', '')) into v_depois from pg_proc p where p.oid = v_oid;
--   if v_depois not in ('87c72c22e01e0c28f6b24e778efbd619', 'b270d0b4c296240ae8ba76b0aba75d39', 'a59943f5b5b8dc6bb67b6189ee1737be') then
--     raise exception '408: o corpo anterior não foi recuperado (md5 %), nada foi alterado', v_depois;
--   end if;
--   if v_probe is not null then
--     execute replace(pg_get_functiondef(v_probe), v_antes, v_depois);
--   end if;
-- end
-- $rb$;
-- notify pgrst, 'reload schema';

do $mig$
declare
  v_oid    regprocedure := to_regprocedure('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)');
  v_probe  regprocedure := to_regprocedure('public.app_db_release_write_coverage_probe()');
  -- corpo anterior → corpo novo
  v_corpos constant jsonb := '{"87c72c22e01e0c28f6b24e778efbd619": "af46194c2c18f6d65327a4435d67b147",
                               "b270d0b4c296240ae8ba76b0aba75d39": "29a29511372b7892b4ac3376797c21f7",
                               "a59943f5b5b8dc6bb67b6189ee1737be": "6ac4ed2342f5fa5e05813ef696014a4c"}';
  v_antes  text;
  v_depois text;
begin
  if v_oid is null then raise exception '408: pub_criar_pedido_v2 ausente (requer a 166); nada foi alterado'; end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.tab_promocoes')
                   and a.attname = 'mostrar_cardapio' and not a.attisdropped) then
    raise exception '408: tab_promocoes.mostrar_cardapio ausente (requer a 039); nada foi alterado';
  end if;

  select md5(replace(p.prosrc, E'\r', '')) into v_antes from pg_proc p where p.oid = v_oid;
  if exists (select 1 from jsonb_each_text(v_corpos) c where c.value = v_antes) then
    raise notice '408: já aplicada; nada a fazer';
    return;
  end if;
  if not v_corpos ? v_antes then
    raise exception '408: pub_criar_pedido_v2 não está na versão esperada (md5 %); nada foi alterado', v_antes;
  end if;

  execute replace(replace(pg_get_functiondef(v_oid),
    $t$coalesce(pr.tipo, '') is distinct from 'combo'$t$,
    $t$pr.mostrar_cardapio is true and coalesce(pr.tipo, '') is distinct from 'combo'$t$),
    $t$or v_pr.ativo is not true$t$,
    $t$or v_pr.ativo is not true or v_pr.mostrar_cardapio is not true$t$);

  select md5(replace(p.prosrc, E'\r', '')) into v_depois from pg_proc p where p.oid = v_oid;
  if v_depois is distinct from v_corpos ->> v_antes then
    raise exception '408: o corpo novo não é o esperado (md5 %); nada foi alterado', v_depois;
  end if;

  if v_probe is not null then
    if exists (select 1 from pg_proc p where p.oid = v_probe and position(v_antes in p.prosrc) > 0) then
      execute replace(pg_get_functiondef(v_probe), v_antes, v_depois);
    else
      raise warning '408: a conferência de cobertura não tinha o registro de pub_criar_pedido_v2 (md5 %); ela não foi alterada', v_antes;
    end if;
  end if;
end
$mig$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | true | true
-- (o último só fica falso se a conferência de cobertura já estava desatualizada).
select md5(replace(p.prosrc, E'\r', '')) in ('af46194c2c18f6d65327a4435d67b147', '29a29511372b7892b4ac3376797c21f7', '6ac4ed2342f5fa5e05813ef696014a4c') as corpo_novo,
       p.prosecdef as security_definer,
       has_function_privilege('anon', p.oid, 'execute') as cardapio_continua_pedindo,
       coalesce((select position(md5(replace(p.prosrc, E'\r', '')) in s.prosrc) > 0 from pg_proc s
                  where s.oid = to_regprocedure('public.app_db_release_write_coverage_probe()')), true) as cobertura_em_dia
  from pg_proc p
 where p.oid = to_regprocedure('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)');
