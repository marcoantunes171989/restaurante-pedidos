-- ════════════════════════════════════════════════════════════════════════
--  353 — app_listar_clientes deixa de mandar o hash do PIN ao navegador
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita (docs/dev/RELEASE_CHECKLIST.md).
--
--  O QUE FAZ
--    A listagem devolve as mesmas colunas, com pin_convenio_hash sempre
--    vazio. Funciona também onde a coluna ainda não existe (sem a 283).
--    Nenhuma coluna é apagada.
--
--  FICA DE FORA (precisa de aprovação): a leitura direta de tab_clientes
--  (select *) ainda entrega a coluna ao usuário da própria loja. O passo
--  definitivo é mover o hash para uma tabela sem acesso pelo navegador e
--  apagar a coluna.
--
--  Depende de 097. Idempotente.
-- ════════════════════════════════════════════════════════════════════════
-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$ begin
  if to_regprocedure('public.app_listar_clientes()') is null then
    raise exception 'precheck 353: falta app_listar_clientes (097); nada foi alterado.';
  end if;
end $$;

create or replace function public.app_listar_clientes()
returns setof public.tab_clientes
language plpgsql security definer set search_path = public as $$
declare
  v_super boolean := public.app_is_super();
  v_loja  bigint  := public.app_loja_id();
begin
  if not coalesce(v_super, false) and v_loja is null then
    return;
  end if;
  return query
    select r.*
      from public.tab_clientes c
     cross join lateral jsonb_populate_record(null::public.tab_clientes, to_jsonb(c) - 'pin_convenio_hash') r
     where v_super or c.loja_id = v_loja
     order by c.criado_em desc nulls last;
end;
$$;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true
select (select p.prosrc like '%pin_convenio_hash%' from pg_proc p where p.oid = 'public.app_listar_clientes()'::regprocedure) as listagem_esconde_o_hash;

-- Rollback:
-- create or replace function public.app_listar_clientes() returns setof public.tab_clientes
-- language plpgsql security definer set search_path = public as $$
-- declare v_super boolean := public.app_is_super(); v_loja bigint := public.app_loja_id();
-- begin
--   if v_super then
--     return query select c.* from public.tab_clientes c order by c.criado_em desc nulls last;
--     return;
--   end if;
--   if v_loja is not null then
--     return query select c.* from public.tab_clientes c where c.loja_id = v_loja order by c.criado_em desc nulls last;
--   end if;
-- end; $$;
