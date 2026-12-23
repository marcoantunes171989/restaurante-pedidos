-- ════════════════════════════════════════════════════════════
--  367 — Meta de faturamento por empresa e por mês (Parâmetros › Meta de faturamento)
--
--  Alimenta o cartão "Meta do período" do Dashboard: o valor do mês é dividido igualmente pelos
--  dias e a tela soma os dias do período escolhido. Mês sem meta não tem linha.
--
--  A tabela não é acessível direto (RLS sem política): só pelas duas funções abaixo, que conferem
--  a empresa e a permissão no servidor. Leitura: usuário ativo da empresa. Gravação: administrador
--  ou gestor da empresa (ou administrador geral).
--
--  Aditivo e idempotente. Requer a 218 (app_pp_quem_chama). Rodar ANTES de publicar a tela nova.
--  Rollback no final do arquivo.
-- ════════════════════════════════════════════════════════════

do $$ begin
  if to_regprocedure('public.app_pp_quem_chama()') is null then
    raise exception 'precheck 367: falta a migration 218 (app_pp_quem_chama); nada foi alterado.';
  end if;
end $$;

create table if not exists public.tab_metas_faturamento (
  loja_id        bigint        not null references public.tab_lojas(id) on delete cascade,
  mes            date          not null check (extract(day from mes) = 1),
  valor          numeric(14,2) not null check (valor > 0),
  atualizado_em  timestamptz   not null default now(),
  atualizado_por text,
  primary key (loja_id, mes)
);
alter table public.tab_metas_faturamento enable row level security;
revoke all on table public.tab_metas_faturamento from public, anon, authenticated;

comment on table public.tab_metas_faturamento is 'Meta de faturamento por empresa e mês (367).';

create or replace function public.app_metas_faturamento(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  if not coalesce(v_u.super_admin, false) and v_u.loja_id is distinct from p_loja_id then raise exception 'forbidden'; end if;
  return jsonb_build_object('metas', coalesce((
    select jsonb_agg(jsonb_build_object('mes', to_char(m.mes, 'YYYY-MM'), 'valor', m.valor) order by m.mes)
      from public.tab_metas_faturamento m
     where m.loja_id = p_loja_id
  ), '[]'::jsonb));
end;
$$;

-- p_metas: [{"mes":"2026-12","valor":50000}], valor null apaga a meta do mês. Meses não enviados ficam como estão.
create or replace function public.app_salvar_metas_faturamento(p_loja_id bigint, p_metas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_item jsonb;
  v_mes date;
  v_valor numeric;
begin
  if not coalesce(v_u.super_admin, false) and (
       v_u.loja_id is distinct from p_loja_id
       or not (lower(coalesce(v_u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
               or 'admin' = any(coalesce(v_u.ids_acesso, '{}'::text[])))) then
    raise exception 'forbidden';
  end if;
  if not exists (select 1 from public.tab_lojas l where l.id = p_loja_id) then raise exception 'loja_nao_encontrada'; end if;
  if p_metas is null or jsonb_typeof(p_metas) <> 'array' or jsonb_array_length(p_metas) > 120 then
    raise exception 'parametro_invalido' using detail = 'metas';
  end if;
  -- Onde existe a trava de manutenção, ela vale aqui também.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;

  for v_item in select * from jsonb_array_elements(p_metas) loop
    if coalesce(v_item ->> 'mes', '') !~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' then
      raise exception 'parametro_invalido' using detail = 'mês';
    end if;
    v_mes := ((v_item ->> 'mes') || '-01')::date;
    if coalesce(jsonb_typeof(v_item -> 'valor'), 'null') = 'null' then
      delete from public.tab_metas_faturamento where loja_id = p_loja_id and mes = v_mes;
    else
      if jsonb_typeof(v_item -> 'valor') <> 'number' then raise exception 'parametro_invalido' using detail = 'valor'; end if;
      v_valor := round((v_item ->> 'valor')::numeric, 2);
      if v_valor <= 0 or v_valor > 999999999.99 then raise exception 'parametro_invalido' using detail = 'valor'; end if;
      insert into public.tab_metas_faturamento as m (loja_id, mes, valor, atualizado_por)
      values (p_loja_id, v_mes, v_valor, v_u.email)
      on conflict (loja_id, mes) do update
        set valor = excluded.valor, atualizado_em = now(), atualizado_por = excluded.atualizado_por
        where m.valor is distinct from excluded.valor;
    end if;
  end loop;

  return public.app_metas_faturamento(p_loja_id);
end;
$$;

revoke all on function public.app_metas_faturamento(bigint) from public, anon, authenticated;
revoke all on function public.app_salvar_metas_faturamento(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.app_metas_faturamento(bigint) to authenticated;
grant execute on function public.app_salvar_metas_faturamento(bigint, jsonb) to authenticated;

-- Conferência
select
  to_regclass('public.tab_metas_faturamento') is not null                           as tabela,
  to_regprocedure('public.app_metas_faturamento(bigint)') is not null               as leitura,
  to_regprocedure('public.app_salvar_metas_faturamento(bigint, jsonb)') is not null as gravacao;

-- Rollback:
-- drop function if exists public.app_salvar_metas_faturamento(bigint, jsonb);
-- drop function if exists public.app_metas_faturamento(bigint);
-- drop table if exists public.tab_metas_faturamento;
