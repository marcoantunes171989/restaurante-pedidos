-- ════════════════════════════════════════════════════════════
--  383 — Trava de manutenção: reconhece a pub_criar_pedido_v2 da 382.
--
--  Escopo-release: hml
--
--  A conferência de cobertura (app_db_release_write_coverage_probe, só HML)
--  compara o md5 do corpo de cada função que grava. A 382 trocou uma linha de
--  pub_criar_pedido_v2, então o md5 registrado passa a ser o novo:
--    7006fcddd1208c6a367269406296ccc7  corpo da 169
--    b270d0b4c296240ae8ba76b0aba75d39  corpo da 169 com a linha da 382
--  Nada mais muda na conferência. Requer a 382. Pode rodar mais de uma vez.
--
--  Para desfazer: desfaça a 382 e troque o md5 novo pelo antigo.
-- ════════════════════════════════════════════════════════════

do $mig$
declare
  v_probe  regprocedure := to_regprocedure('public.app_db_release_write_coverage_probe()');
  v_antigo constant text := '7006fcddd1208c6a367269406296ccc7';
  v_novo   constant text := 'b270d0b4c296240ae8ba76b0aba75d39';
  v_md5    text;
begin
  if v_probe is null then
    raise notice '383: ambiente sem a conferência de cobertura; nada a fazer';
    return;
  end if;
  select md5(replace(p.prosrc, E'\r', '')) into v_md5 from pg_proc p
   where p.oid = to_regprocedure('public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)');
  if v_md5 is distinct from v_novo then
    raise exception '383: pub_criar_pedido_v2 não é a da 169 com a 382 (md5 %); nada foi alterado', v_md5;
  end if;
  execute replace(pg_get_functiondef(v_probe), v_antigo, v_novo);
  if not exists (select 1 from pg_proc p where p.oid = v_probe and position(v_novo in p.prosrc) > 0) then
    raise exception '383: a conferência de cobertura não tem o registro esperado; nada foi alterado';
  end if;
end
$mig$;
