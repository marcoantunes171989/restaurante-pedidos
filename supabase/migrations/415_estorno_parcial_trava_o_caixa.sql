-- 415: o estorno de pagamento parcial trava o caixa enquanto decide como estornar
--
-- Sem a trava, um fechamento em andamento podia somar o recebimento e o estorno apagar
-- o lançamento em seguida, deixando o caixa fechado com um valor sem movimento.
-- Com "for share", o estorno espera o fechamento terminar e passa a sair do caixa atual.
--
-- Aplicar depois da 396. Pode rodar de novo sem efeito.
--
-- Rollback:
--   do $r$ begin execute replace(pg_get_functiondef('public.app_conta_estornar_parcial(bigint,text,bigint)'::regprocedure),
--     'c.status = ''aberto'' for share) then /* 415 */', 'c.status = ''aberto'') then'); end $r$;

begin;

do $m$
declare
  v_def  text := replace(pg_get_functiondef('public.app_conta_estornar_parcial(bigint,text,bigint)'::regprocedure), chr(13), '');
  v_alvo text := 'elsif exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = ''aberto'') then';
  v_novo text := 'elsif exists (select 1 from public.tab_caixas c where c.id = v_reg.caixa_id and c.status = ''aberto'' for share) then /* 415 */';
begin
  if position('/* 415 */' in v_def) > 0 then return; end if;
  if position(v_alvo in v_def) = 0 then
    raise exception 'precheck 415: app_conta_estornar_parcial diferente do esperado (aplique antes a 396)';
  end if;
  execute replace(v_def, v_alvo, v_novo);
end;
$m$;

commit;

-- Conferência (não altera nada). Esperado: true | false
select position('for share) then /* 415 */' in pg_get_functiondef('public.app_conta_estornar_parcial(bigint,text,bigint)'::regprocedure)) > 0 as travado,
       has_function_privilege('anon', 'public.app_conta_estornar_parcial(bigint,text,bigint)', 'execute') as anonimo;
