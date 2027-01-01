-- ════════════════════════════════════════════════════════════
--  419 — Turnos do dia por empresa (Parâmetros › Análise de vendas)
--
--  Escopo-release: prod
--
--  A Análise Gerencial soma as vendas por turno. Cada empresa pode mudar os horários; vazio (null) = padrão
--  do sistema: almoço 11:00 às 15:00, tarde 15:00 às 18:00 e noite 18:00 às 23:00. Turno pode passar da
--  meia-noite (18:00 às 02:00); dois turnos não podem ocupar o mesmo minuto.
--  Só muda relatório: nenhuma venda, caixa ou nota usa este parâmetro.
--
--  Aditivo e idempotente. Requer a 218 (app_pp_quem_chama). Sem ela aplicada, a tela usa o padrão.
--  Rollback no final do arquivo.
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regprocedure('public.app_pp_quem_chama()') is null then
    raise exception 'precheck 419: falta a migration 218 (app_pp_quem_chama); nada foi alterado.';
  end if;
end $$;

alter table public.tab_lojas add column if not exists turnos_do_dia jsonb;
comment on column public.tab_lojas.turnos_do_dia is
  'Turnos da Análise Gerencial (419): [{"id":"almoco|tarde|noite","inicio":"HH:MM","fim":"HH:MM"}]; null = padrão do sistema.';

-- Lê os turnos (usuário ativo da empresa ou administrador geral). null = padrão.
create or replace function public.app_turnos_do_dia(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  if not coalesce(v_u.super_admin, false) and v_u.loja_id is distinct from p_loja_id then raise exception 'forbidden'; end if;
  return jsonb_build_object('turnos', (select l.turnos_do_dia from public.tab_lojas l where l.id = p_loja_id));
end;
$$;

-- Grava os três turnos (administrador ou gestor da empresa). p_turnos null volta ao padrão.
create or replace function public.app_salvar_turnos_do_dia(p_loja_id bigint, p_turnos jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_novo jsonb := nullif(p_turnos, 'null'::jsonb);
begin
  if not coalesce(v_u.super_admin, false) and (
       v_u.loja_id is distinct from p_loja_id
       or not (lower(coalesce(v_u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
               or 'admin' = any(coalesce(v_u.ids_acesso, '{}'::text[])))) then
    raise exception 'forbidden';
  end if;
  -- Onde existe a trava de manutenção, ela vale aqui também.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;

  if v_novo is not null then
    if jsonb_typeof(v_novo) <> 'array' or jsonb_array_length(v_novo) <> 3
       or (select count(distinct x ->> 'id') from jsonb_array_elements(v_novo) x where x ->> 'id' in ('almoco', 'tarde', 'noite')) <> 3
       or exists (select 1 from jsonb_array_elements(v_novo) x
                   where coalesce(x ->> 'inicio', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                      or coalesce(x ->> 'fim', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
                      or x ->> 'inicio' = x ->> 'fim') then
      raise exception 'turno_invalido';
    end if;
    if exists (
      select 1
        from generate_series(0, 1439) m
        join (select substr(x ->> 'inicio', 1, 2)::int * 60 + substr(x ->> 'inicio', 4, 2)::int as a,
                     substr(x ->> 'fim', 1, 2)::int * 60 + substr(x ->> 'fim', 4, 2)::int as b
                from jsonb_array_elements(v_novo) x) t
          on case when t.a < t.b then m >= t.a and m < t.b else m >= t.a or m < t.b end
       group by m having count(*) > 1
    ) then
      raise exception 'turnos_se_cruzam';
    end if;
    -- Guarda só os campos conhecidos.
    select jsonb_agg(jsonb_build_object('id', x ->> 'id', 'inicio', x ->> 'inicio', 'fim', x ->> 'fim'))
      into v_novo from jsonb_array_elements(v_novo) x;
  end if;

  update public.tab_lojas set turnos_do_dia = v_novo where id = p_loja_id;
  if not found then raise exception 'loja_nao_encontrada'; end if;
  return jsonb_build_object('turnos', v_novo);
end;
$$;

revoke all on function public.app_turnos_do_dia(bigint) from public, anon, authenticated;
revoke all on function public.app_salvar_turnos_do_dia(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.app_turnos_do_dia(bigint) to authenticated;
grant execute on function public.app_salvar_turnos_do_dia(bigint, jsonb) to authenticated;

-- Conferência
select
  to_regprocedure('public.app_turnos_do_dia(bigint)') is not null               as leitura,
  to_regprocedure('public.app_salvar_turnos_do_dia(bigint, jsonb)') is not null as gravacao;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.app_salvar_turnos_do_dia(bigint, jsonb);
-- drop function if exists public.app_turnos_do_dia(bigint);
-- alter table public.tab_lojas drop column if exists turnos_do_dia;
