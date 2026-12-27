-- ════════════════════════════════════════════════════════════
--  398 — Financeiro: taxa e prazo por forma de pagamento
--
--  Escopo-release: prod
--
--  Antes: venda no cartão entrava no caixa no dia da venda e pelo valor cheio. Pagamento com
--  pontos também contava como entrada, sem dinheiro nenhum.
--
--  Agora (decisões do Marco, 26/12/2026):
--   * tab_forma_recebimento guarda a taxa (%) e o prazo (dias) de cada forma, valendo a partir de
--     uma data. Mudar a taxa cria uma nova vigência: a venda antiga fica com a taxa dela;
--   * o dinheiro entra no dia em que cai, já sem a taxa. O prazo é em dias corridos; se cair em
--     sábado ou domingo, vai para segunda. Feriado não é considerado;
--   * sem taxa nem prazo cadastrados, nada muda: a venda segue entrando no dia, cheia;
--   * a parte paga com pontos é informada à parte, para não contar como entrada;
--   * parcelado e antecipação ficam para depois.
--
--  app_valores_cobrados ganha 'pontos' e 'recebimentos'; o resto da resposta não muda. A venda, o
--  caixa e o fechamento não são tocados: a conta é feita só na leitura.
--  Lê e grava quem tem o painel administrativo (390), sempre pelas funções; toda mudança vai para
--  a auditoria. Renomear a forma leva a taxa vigente para o nome novo.
--  Limite: conta paga em partes (324) usa o dia do fechamento da conta, não o de cada parte.
--
--  Ordem: antes ou depois do app. Requer 006, 011, 053, 218, 390 e 391; idempotente.
--  Desfazer: bloco "Rollback" no fim (a tabela fica, com as taxas já cadastradas).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regclass('public.tab_formas_pagamento') is null
     or to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null
     or to_regprocedure('public.app_pp_numero(jsonb)') is null
     or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_valores_cobrados(bigint)') and position('''convenio''' in p.prosrc) > 0) then
    raise exception 'precheck 398: aplique antes as migrations 218, 390 e 391. Nada foi alterado.';
  end if;
end;
$pre$;

create table if not exists public.tab_forma_recebimento (
  id              bigint generated always as identity primary key,
  loja_id         bigint not null references public.tab_lojas(id) on delete cascade,
  forma_nome      text not null check (btrim(forma_nome) <> ''),
  taxa_percentual numeric(5,2) not null default 0 check (taxa_percentual >= 0 and taxa_percentual < 100),
  prazo_dias      integer not null default 0 check (prazo_dias between 0 and 365),
  desde           date not null,
  criado_em       timestamptz not null default now(),
  criado_por      bigint
);
create unique index if not exists uq_forma_recebimento on public.tab_forma_recebimento (loja_id, lower(btrim(forma_nome)), desde);
alter table public.tab_forma_recebimento enable row level security;
revoke all on table public.tab_forma_recebimento from public, anon, authenticated;

create or replace function public.app_pp_dia_do_recebimento(p_dia date, p_prazo integer)
returns date language sql immutable as $$  -- sem "set": não usa tabela, e assim o banco embute a conta na consulta
  select case when coalesce(p_prazo, 0) <= 0 then p_dia
              else d + case extract(isodow from d)::int when 6 then 2 when 7 then 1 else 0 end end
    from (select p_dia + coalesce(p_prazo, 0) as d) x
$$;
revoke all on function public.app_pp_dia_do_recebimento(date, integer) from public, anon, authenticated;

-- A vigência atual de cada forma da empresa.
create or replace function public.app_formas_recebimento(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('forma', t.forma_nome, 'taxa', t.taxa_percentual, 'prazo', t.prazo_dias, 'desde', t.desde))
      from (select distinct on (lower(btrim(r.forma_nome))) r.* from public.tab_forma_recebimento r
             where r.loja_id = p_loja_id and r.desde <= (now() at time zone 'America/Sao_Paulo')::date
             order by lower(btrim(r.forma_nome)), r.desde desc) t), '[]'::jsonb);
end;
$$;
revoke all on function public.app_formas_recebimento(bigint) from public, anon;
grant execute on function public.app_formas_recebimento(bigint) to authenticated;

-- Vale para as vendas de p_desde em diante: vigências posteriores a essa data são substituídas. Taxa e prazo zero = sem desconto.
create or replace function public.app_forma_recebimento_salvar(p_loja_id bigint, p_forma_id bigint, p_taxa numeric, p_prazo integer, p_desde date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_forma public.tab_formas_pagamento%rowtype;
  v_email text := nullif(lower(btrim(coalesce(public.app_caller_email(), ''))), '');
  v_user  public.tab_usuarios%rowtype;
  v_antes jsonb;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  select * into v_forma from public.tab_formas_pagamento f where f.id = p_forma_id and f.loja_id = p_loja_id;
  if not found then raise exception 'recebimento_forma_nao_encontrada'; end if;
  if v_forma.tipo in ('dinheiro', 'convenio') or v_forma.nome ~* 'pontos' then raise exception 'recebimento_forma_sem_taxa'; end if;
  if p_taxa is null or p_taxa = 'NaN'::numeric or p_taxa < 0 or p_taxa >= 100 then raise exception 'recebimento_taxa_invalida'; end if;
  if p_prazo is null or p_prazo < 0 or p_prazo > 365 then raise exception 'recebimento_prazo_invalido'; end if;
  if p_desde is null or p_desde > v_hoje or p_desde < v_hoje - 400 then raise exception 'recebimento_data_invalida'; end if;

  select jsonb_agg(jsonb_build_object('taxa', r.taxa_percentual, 'prazo', r.prazo_dias, 'desde', r.desde) order by r.desde) into v_antes
    from public.tab_forma_recebimento r
   where r.loja_id = p_loja_id and lower(btrim(r.forma_nome)) = lower(btrim(v_forma.nome));
  if v_email is not null then
    select * into v_user from public.tab_usuarios u where lower(btrim(u.email)) = v_email limit 1;
  end if;

  delete from public.tab_forma_recebimento r
   where r.loja_id = p_loja_id and lower(btrim(r.forma_nome)) = lower(btrim(v_forma.nome)) and r.desde >= p_desde;
  insert into public.tab_forma_recebimento (loja_id, forma_nome, taxa_percentual, prazo_dias, desde, criado_por)
  values (p_loja_id, btrim(v_forma.nome), round(p_taxa, 2), p_prazo, p_desde, v_user.id);

  insert into public.tab_auditoria
    (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, dados_anteriores, dados_novos, nivel_risco, origem)
  values (p_loja_id, v_user.id, coalesce(nullif(btrim(v_user.nome), ''), v_email, 'Banco de dados'), v_email, 'editar', 'forma_pagamento', v_forma.id,
          jsonb_build_object('descricao', 'Taxa e prazo de ' || v_forma.nome), jsonb_build_object('vigencias', v_antes),
          jsonb_build_object('taxa', round(p_taxa, 2), 'prazo', p_prazo, 'desde', p_desde), 'alto', 'servidor');
end;
$$;
revoke all on function public.app_forma_recebimento_salvar(bigint, bigint, numeric, integer, date) from public, anon;
grant execute on function public.app_forma_recebimento_salvar(bigint, bigint, numeric, integer, date) to authenticated;

-- A venda guarda o nome da forma, então a taxa também vai pelo nome. Ao renomear, a vigência atual segue para o nome novo, a partir
-- de hoje. Nome que deixou de existir (forma renomeada ou excluída) para de ter taxa amanhã, e forma que vira dinheiro ou convênio,
-- hoje. Forma criada começa sem taxa. Venda antiga não muda.
create or replace function public.app_pp_forma_mudou()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_loja  bigint := case when tg_op = 'INSERT' then new.loja_id else old.loja_id end;
  v_velho text := case when tg_op <> 'INSERT' then lower(btrim(old.nome)) end;
  v_novo  text := case when tg_op <> 'DELETE' then lower(btrim(new.nome)) end;
  v_atual public.tab_forma_recebimento%rowtype;
begin
  if v_loja is null then return null; end if;
  if tg_op <> 'INSERT' then
    select * into v_atual from public.tab_forma_recebimento r
     where r.loja_id = v_loja and lower(btrim(r.forma_nome)) = v_velho and r.desde <= v_hoje
     order by r.desde desc limit 1;
  end if;
  -- O nome que passa a existir: com a taxa que veio junto, ou sem nenhuma.
  if tg_op <> 'DELETE' and v_novo <> '' and (v_atual.id is not null or exists (
       select 1 from public.tab_forma_recebimento r where r.loja_id = v_loja and lower(btrim(r.forma_nome)) = v_novo))
     and not exists (select 1 from public.tab_formas_pagamento f where f.loja_id = v_loja and f.id <> new.id and lower(btrim(f.nome)) = v_novo) then
    if v_atual.id is null or new.tipo in ('dinheiro', 'convenio') then
      v_atual.taxa_percentual := 0;
      v_atual.prazo_dias := 0;
    end if;
    delete from public.tab_forma_recebimento r where r.loja_id = v_loja and lower(btrim(r.forma_nome)) = v_novo and r.desde >= v_hoje;
    insert into public.tab_forma_recebimento (loja_id, forma_nome, taxa_percentual, prazo_dias, desde, criado_por)
    values (v_loja, btrim(new.nome), v_atual.taxa_percentual, v_atual.prazo_dias, v_hoje, v_atual.criado_por);
  end if;
  -- O nome que deixou de existir.
  if v_atual.id is not null and v_velho is distinct from v_novo
     and not exists (select 1 from public.tab_formas_pagamento f where f.loja_id = v_loja and lower(btrim(f.nome)) = v_velho) then
    delete from public.tab_forma_recebimento r where r.loja_id = v_loja and lower(btrim(r.forma_nome)) = v_velho and r.desde > v_hoje;
    insert into public.tab_forma_recebimento (loja_id, forma_nome, desde, criado_por) values (v_loja, btrim(old.nome), v_hoje + 1, v_atual.criado_por);
  end if;
  return null;
end;
$$;
revoke all on function public.app_pp_forma_mudou() from public, anon, authenticated;
drop trigger if exists tg_forma_mudou on public.tab_formas_pagamento;
create trigger tg_forma_mudou after insert or delete on public.tab_formas_pagamento
  for each row execute function public.app_pp_forma_mudou();
drop trigger if exists tg_forma_mudou_nome on public.tab_formas_pagamento;
create trigger tg_forma_mudou_nome after update of nome, tipo on public.tab_formas_pagamento
  for each row when (lower(btrim(old.nome)) is distinct from lower(btrim(new.nome))
                     or (old.tipo is distinct from new.tipo and new.tipo in ('dinheiro', 'convenio')))
  execute function public.app_pp_forma_mudou();

create or replace function public.app_valores_cobrados(p_loja_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public
  set enable_nestloop = off set jit = off  -- junta listas grandes: sem isto o banco escolhe um plano lento
as $$
declare
  v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  -- Quem só opera o caixa continua recebendo os valores cobrados, sem as taxas da empresa.
  v_taxas boolean := coalesce(v_u.super_admin, false) or coalesce(public.app_pp_financeiro_pode(p_loja_id), false);
begin
  if not coalesce(v_u.super_admin, false) and (
       p_loja_id is null or v_u.loja_id is distinct from p_loja_id
       or not (lower(coalesce(v_u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
               or coalesce(v_u.ids_acesso, '{}'::text[]) && array['admin', 'cashier'])) then
    raise exception 'forbidden';
  end if;
  return coalesce((
    with pagos as materialized (
      select g.id, g.loja_id, g.composicao, g.detalhes, (g.criado_em at time zone 'America/Sao_Paulo')::date as dia
        from public.tab_pagamentos g
       where g.composicao is not null and (p_loja_id is null or g.loja_id = p_loja_id)
         and g.criado_em > now() - interval '400 days'
         and not exists (select 1 from public.tab_venda_estorno e where e.pagamento_id = g.id)
       order by g.id desc
       limit 20000
    ), convenio as (
      select l.pagamento_id, sum(l.valor) as valor
        from public.tab_lancamentos l
       where l.pagamento_id is not null and l.empresa_convenio_id is not null and l.status <> 'cancelado'
         and (p_loja_id is null or l.loja_id = p_loja_id)
       group by l.pagamento_id
    ), vigencias as (
      select t.loja_id, lower(btrim(t.forma_nome)) as forma, t.taxa_percentual, t.prazo_dias, t.desde,
             lead(t.desde) over (partition by t.loja_id, lower(btrim(t.forma_nome)) order by t.desde) as ate
        from public.tab_forma_recebimento t
       where v_taxas and (p_loja_id is null or t.loja_id = p_loja_id)
    ), partes as (
      select p.id, p.loja_id, p.dia, btrim(e ->> 'forma') as forma,
             case when e ->> 'forma' ~* 'pontos' then null else lower(btrim(e ->> 'forma')) end as chave,  -- nula: pontos
             coalesce(public.app_pp_numero(e -> 'valor'), 0) as valor
        from pagos p
        cross join lateral jsonb_array_elements(case when jsonb_typeof(p.detalhes) = 'array' then p.detalhes else '[]'::jsonb end) e
       where e ->> 'forma' ~* 'pontos'  -- a mesma regra do fechamento (app_fechar_conta)
          or lower(btrim(e ->> 'forma')) in (select v.forma from vigencias v)
    ), depois as (  -- partes que não entram no caixa no dia pelo valor cheio
      select d.id, sum(d.valor) filter (where d.chave is null) as pontos,
             jsonb_agg(jsonb_build_object('forma', d.forma, 'valor', d.valor, 'taxa', round(d.valor * v.taxa_percentual / 100, 2),
                                          'dia', public.app_pp_dia_do_recebimento(d.dia, v.prazo_dias))) filter (where v.forma is not null) as recebimentos
        from partes d
        left join vigencias v on v.loja_id = d.loja_id and v.forma = d.chave
                             and d.dia >= v.desde and (v.ate is null or d.dia < v.ate) and (v.taxa_percentual > 0 or v.prazo_dias > 0)
       where d.valor > 0
       group by d.id
    )
    select jsonb_agg(jsonb_build_object('id', p.id, 'pedidos', p.composicao -> 'pedidos', 'taxaServico', p.composicao -> 'taxaServico',
                                        'taxaEntrega', coalesce(p.composicao -> 'taxaEntrega', '0'::jsonb),
                                        'total', p.composicao -> 'total',
                                        'convenio', coalesce(c.valor, 0))
                     || jsonb_strip_nulls(jsonb_build_object('pontos', r.pontos, 'recebimentos', r.recebimentos))  -- só quando há
                     order by p.id desc)
      from pagos p
      left join convenio c on c.pagamento_id = p.id
      left join depois r on r.id = p.id), '[]'::jsonb);
end;
$$;
revoke all on function public.app_valores_cobrados(bigint) from public, anon;
grant execute on function public.app_valores_cobrados(bigint) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | true | false | false
select
  (select position('recebimentos' in p.prosrc) > 0 from pg_proc p where p.oid = to_regprocedure('public.app_valores_cobrados(bigint)')) as informa_recebimentos,
  (select count(*) from pg_trigger where tgname in ('tg_forma_mudou', 'tg_forma_mudou_nome')) = 2                                      as gatilhos_da_forma,
  has_table_privilege('authenticated', 'public.tab_forma_recebimento', 'select')                                                        as logado_le_direto,
  has_function_privilege('anon', 'public.app_forma_recebimento_salvar(bigint, bigint, numeric, integer, date)', 'execute')              as visitante_grava;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- create or replace function public.app_valores_cobrados(p_loja_id bigint default null)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare
--   v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
-- begin
--   if not coalesce(v_u.super_admin, false) and (
--        p_loja_id is null or v_u.loja_id is distinct from p_loja_id
--        or not (lower(coalesce(v_u.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
--                or coalesce(v_u.ids_acesso, '{}'::text[]) && array['admin', 'cashier'])) then
--     raise exception 'forbidden';
--   end if;
--   return coalesce((
--     select jsonb_agg(t.valor order by t.id desc)
--       from (select g.id, jsonb_build_object('id', g.id, 'pedidos', g.composicao -> 'pedidos', 'taxaServico', g.composicao -> 'taxaServico',
--                                             'taxaEntrega', coalesce(g.composicao -> 'taxaEntrega', '0'::jsonb),
--                                             'total', g.composicao -> 'total',
--                                             'convenio', coalesce(c.valor, 0)) as valor
--               from public.tab_pagamentos g
--               left join (select l.pagamento_id, sum(l.valor) as valor
--                            from public.tab_lancamentos l
--                           where l.pagamento_id is not null and l.empresa_convenio_id is not null and l.status <> 'cancelado'
--                             and (p_loja_id is null or l.loja_id = p_loja_id)
--                           group by l.pagamento_id) c on c.pagamento_id = g.id
--              where g.composicao is not null and (p_loja_id is null or g.loja_id = p_loja_id)
--                and g.criado_em > now() - interval '400 days'
--                and not exists (select 1 from public.tab_venda_estorno e where e.pagamento_id = g.id)
--              order by g.id desc
--              limit 20000) t), '[]'::jsonb);
-- end;
-- $$;
-- drop trigger if exists tg_forma_mudou on public.tab_formas_pagamento;
-- drop trigger if exists tg_forma_mudou_nome on public.tab_formas_pagamento;
-- drop function if exists public.app_pp_forma_mudou();
-- drop function if exists public.app_forma_recebimento_salvar(bigint, bigint, numeric, integer, date);
-- drop function if exists public.app_formas_recebimento(bigint);
-- drop function if exists public.app_pp_dia_do_recebimento(date, integer);
-- notify pgrst, 'reload schema';
-- ════════════════════════════════════════════════════════════
