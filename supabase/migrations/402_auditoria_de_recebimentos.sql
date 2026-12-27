-- ════════════════════════════════════════════════════════════
--  402 — Auditoria de recebimentos: a validação do financeiro, depois da tesouraria
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Aplicar só com autorização do Marco, primeiro em HML.
--
--  Antes: cada recebimento tinha referência (396), mas ninguém registrava que ele foi conferido
--  depois da tesouraria.
--
--  Agora:
--   * o financeiro valida ("Conferido") cada recebimento, parcial ou final. Fica gravado quem,
--     quando e a observação. O registro não é alterado nem apagado;
--   * recebimento que entrou em um caixa só pode ser validado depois que a tesouraria conferiu
--     esse caixa. Se a tesouraria for reaberta e conferida de novo, ele volta para "a validar";
--   * recebimento com alerta (sem caixa, estornado, desconto ou acréscimo autorizado, forma
--     corrigida ou conta aberta) é validado um por vez e com observação. Os outros podem ir juntos;
--   * estorno ou correção da forma depois da validação pede uma validação nova;
--   * quem recebeu, ou conferiu a tesouraria do caixa, não valida o próprio recebimento, a não ser
--     que a empresa permita (auditoria_mesma_pessoa, nasce em Não);
--   * só a gestão desfaz uma validação, com motivo. A anterior continua no histórico;
--   * a sequência das referências é conferida: número faltando aparece na tela.
--  Decisões do Marco em 27/12/2026.
--
--  Um parcial e o fechamento da mesma conta entram separados, cada um com o que foi recebido
--  naquele momento. Recebimento anterior à 396 não tem referência e fica de fora.
--
--  Acesso: painel administrativo, a mesma regra do Financeiro (390).
--  Requer 226, 278, 324, 390, 395 e 396; idempotente. Vale com ou sem a 401.
--  Ordem: esta migration e, em seguida, o app. App sem ela avisa que falta atualizar o banco.
--  Desfazer: bloco "Rollback" no fim (a tabela e a coluna ficam, com o que já foi gravado).
-- ════════════════════════════════════════════════════════════

begin;

do $pre$
begin
  if to_regprocedure('public.app_pp_financeiro_pode(bigint)') is null or to_regprocedure('public.app_pp_quem_chama()') is null
     or to_regprocedure('public.app_pp_sem_controle_de_caixa(bigint)') is null
     or to_regclass('public.tab_venda_estorno') is null or to_regclass('public.tab_conta_parciais') is null
     or to_regclass('public.tab_ajuste_autorizado') is null or to_regclass('public.tab_recebimento_numero') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_caixas' and column_name = 'tesouraria_conferido_em') then
    raise exception 'precheck 402: aplique antes as migrations 226, 278, 324, 390, 395 e 396. Nada foi alterado.';
  end if;
end;
$pre$;

alter table public.tab_lojas add column if not exists auditoria_mesma_pessoa boolean not null default false;
comment on column public.tab_lojas.auditoria_mesma_pessoa is 'Quem recebeu ou conferiu a tesouraria pode validar o próprio recebimento (402).';

create table if not exists public.tab_recebimento_auditoria (
  id           bigint generated always as identity primary key,
  loja_id      bigint not null references public.tab_lojas(id) on delete restrict,
  referencia   text not null,
  acao         text not null check (acao in ('validado', 'reaberto')),
  marca        text not null,                        -- situação do recebimento quando foi validado
  alertas      text[] not null default '{}'::text[],
  valor        numeric(14,2) not null,
  observacao   text,
  usuario_id   bigint,
  usuario_nome text,
  criado_em    timestamptz not null default now()
);
create index if not exists idx_recebimento_auditoria_ref on public.tab_recebimento_auditoria (loja_id, referencia, id desc);
create index if not exists idx_pagamentos_loja_criado on public.tab_pagamentos (loja_id, criado_em);
create index if not exists idx_conta_parciais_loja_criado on public.tab_conta_parciais (loja_id, criado_em);
create index if not exists idx_conta_parciais_pagamento on public.tab_conta_parciais (pagamento_id) where pagamento_id is not null;

alter table public.tab_recebimento_auditoria enable row level security;
revoke all on table public.tab_recebimento_auditoria from public, anon, authenticated;

create or replace function public.app_pp_auditoria_imutavel()
returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'auditoria_nao_se_altera';
end;
$$;
revoke all on function public.app_pp_auditoria_imutavel() from public, anon, authenticated;
drop trigger if exists trg_recebimento_auditoria_imutavel on public.tab_recebimento_auditoria;
create trigger trg_recebimento_auditoria_imutavel before update or delete on public.tab_recebimento_auditoria
  for each row execute function public.app_pp_auditoria_imutavel();

-- Gestão da empresa pelo perfil: quem só tem acesso ao painel valida, mas não desfaz nem muda o parâmetro.
create or replace function public.app_pp_auditoria_gestao(p_loja_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.app_is_super(), false) or exists (
    select 1 from public.tab_usuarios u
     where lower(trim(u.email)) = lower(trim(coalesce(public.app_caller_email(), ''))) and coalesce(u.ativo, false)
       and u.loja_id is not distinct from p_loja_id
       and lower(trim(coalesce(u.perfil, ''))) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente'));
$$;
revoke all on function public.app_pp_auditoria_gestao(bigint) from public, anon, authenticated;

-- Formas corrigidas pela tesouraria (401): {pagamento: quantas}. Banco sem a 401 devolve vazio.
create or replace function public.app_pp_auditoria_correcoes(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if to_regclass('public.tab_pagamento_correcao') is null then return '{}'::jsonb; end if;
  execute 'select coalesce(jsonb_object_agg(x.pagamento_id, x.n), ''{}''::jsonb) from (select k.pagamento_id, count(*) as n from public.tab_pagamento_correcao k where k.loja_id = $1 group by 1) x'
    into v using p_loja_id;
  return v;
end;
$$;
revoke all on function public.app_pp_auditoria_correcoes(bigint) from public, anon, authenticated;

-- Os recebimentos com a situação de cada um. Todas as funções da tela leem daqui, para a regra ser uma só.
--   aguarda: o caixa está aberto ou a tesouraria ainda não conferiu; validar: falta o financeiro; validado.
create or replace function public.app_pp_recebimentos(p_loja_id bigint, p_de timestamptz, p_ate timestamptz, p_referencias text[] default null)
returns table (referencia text, tipo text, origem_id bigint, pagamento_id bigint, venda_id bigint, quando timestamptz, mesa text, cliente text, valor numeric,
               formas jsonb, usuario_id bigint, operador text, caixa_id bigint, tesouraria_por bigint, tesouraria_em timestamptz,
               estornado_em timestamptz, estornado_por text, autorizacoes jsonb, fechado_em_ref text, parciais_ref text[],
               alertas text[], marca text, situacao text, validado_por text, validado_em timestamptz, mudou boolean)
language sql stable security definer set search_path = public as $$
  with cfg as materialized (
    select public.app_pp_auditoria_correcoes(p_loja_id) as correcoes, public.app_pp_sem_controle_de_caixa(p_loja_id) as sem_controle
  ), finais as (
    select g.referencia, 'venda'::text as tipo, g.id as origem_id, g.id as pagamento_id, v.id as venda_id, g.criado_em as quando,
           coalesce(nullif(btrim(g.mesa), ''), v.mesa) as mesa, v.cliente_nome as cliente,
           g.total - coalesce(p.valor, 0) as valor,
           -- As primeiras parcelas do pagamento são os parciais recebidos antes (324): cada um já tem a própria linha.
           coalesce((select jsonb_agg(jsonb_build_object('forma', d.x ->> 'forma', 'valor', public.app_pp_numero(d.x -> 'valor')) order by d.n)
                       from jsonb_array_elements(case when jsonb_typeof(g.detalhes) = 'array' then g.detalhes else '[]'::jsonb end) with ordinality d(x, n)
                      where d.n > coalesce(p.qtd, 0)), '[]'::jsonb) as formas,
           g.usuario_id, coalesce(u.nome, v.operador_nome) as operador, g.caixa_id, e.criado_em as estornado_em, e.usuario_nome as estornado_por,
           a.lista as autorizacoes, coalesce(a.tipos, '{}'::text[]) as tipos, null::text as fechado_em_ref, coalesce(p.refs, '{}'::text[]) as parciais_ref,
           coalesce((cfg.correcoes ->> g.id::text)::integer, 0) as correcoes, false as conta_aberta
      from public.tab_pagamentos g
      cross join cfg
      left join public.tab_venda v on v.pagamento_id = g.id and v.loja_id = g.loja_id
      left join public.tab_usuarios u on u.id = g.usuario_id
      left join public.tab_venda_estorno e on e.venda_id = v.id
      left join lateral (select sum(c.valor) as valor, count(*) as qtd, array_agg(c.referencia order by c.id) filter (where c.referencia is not null) as refs
                           from public.tab_conta_parciais c where c.pagamento_id = g.id and c.loja_id = g.loja_id and c.estornado_em is null) p on true
      left join lateral (select jsonb_agg(jsonb_build_object('tipo', x.tipo, 'valor', x.valor, 'por', x.autorizado_por_nome, 'pediu', x.solicitado_por_nome, 'motivo', x.motivo, 'quando', x.criado_em) order by x.id) as lista,
                                array_agg(distinct x.tipo || '_autorizado') as tipos
                           from public.tab_ajuste_autorizado x where x.pagamento_id = g.id and x.loja_id = g.loja_id) a on true
     where g.loja_id = p_loja_id and g.referencia is not null
       and (p_de is null or g.criado_em >= p_de) and (p_ate is null or g.criado_em <= p_ate)
       and (p_referencias is null or g.referencia = any(p_referencias))
  ), parciais as (
    select c.referencia, 'parcial'::text, c.id, c.pagamento_id, v.id, c.criado_em, c.mesa, c.pagador, c.valor,
           jsonb_build_array(jsonb_build_object('forma', c.forma, 'valor', c.valor)),
           c.usuario_id, c.usuario_nome, c.caixa_id, coalesce(c.estornado_em, e.criado_em), coalesce(c.estornado_por, e.usuario_nome),
           null::jsonb, '{}'::text[], g.referencia, '{}'::text[], 0, c.estornado_em is null and c.fechado_em is null
      from public.tab_conta_parciais c
      left join public.tab_pagamentos g on g.id = c.pagamento_id
      left join public.tab_venda v on v.pagamento_id = c.pagamento_id and v.loja_id = c.loja_id
      left join public.tab_venda_estorno e on e.venda_id = v.id
     where c.loja_id = p_loja_id and c.referencia is not null
       and (p_de is null or c.criado_em >= p_de) and (p_ate is null or c.criado_em <= p_ate)
       and (p_referencias is null or c.referencia = any(p_referencias))
  ), todos as (
    select * from finais union all select * from parciais
  ), com_alerta as (
    select t.*, k.tesouraria_conferido_por, k.tesouraria_conferido_em, k.status as caixa_status, k.tesouraria_status,
           array_remove(array[
             case when t.caixa_id is null and not cfg.sem_controle then 'sem_caixa' end,
             case when t.estornado_em is not null then 'estornado' end,
             case when 'desconto_autorizado' = any(t.tipos) then 'desconto_autorizado' end,
             case when 'acrescimo_autorizado' = any(t.tipos) then 'acrescimo_autorizado' end,
             case when t.correcoes > 0 then 'forma_corrigida' end,
             case when t.conta_aberta then 'conta_aberta' end], null) as alertas,
           concat_ws('|', case when t.estornado_em is not null then 'estornado' else 'valendo' end, t.correcoes, t.valor) as marca
      from todos t cross join cfg
      left join public.tab_caixas k on k.id = t.caixa_id and k.loja_id = p_loja_id
  )
  select t.referencia, t.tipo, t.origem_id, t.pagamento_id, t.venda_id, t.quando, t.mesa, t.cliente, t.valor, t.formas, t.usuario_id, t.operador, t.caixa_id,
         t.tesouraria_conferido_por, t.tesouraria_conferido_em, t.estornado_em, t.estornado_por, t.autorizacoes, t.fechado_em_ref, t.parciais_ref, t.alertas, t.marca,
         case when s.espera then 'aguarda' when s.vale then 'validado' else 'validar' end,
         case when s.vale and not s.espera then a.usuario_nome end, case when s.vale and not s.espera then a.criado_em end,
         coalesce(a.acao = 'validado' and not s.vale, false)
    from com_alerta t
    left join lateral (select x.* from public.tab_recebimento_auditoria x where x.loja_id = p_loja_id and x.referencia = t.referencia order by x.id desc limit 1) a on true
    cross join lateral (select t.caixa_id is not null and (t.caixa_status is distinct from 'fechado' or t.tesouraria_status is distinct from 'conferido') as espera,
                               coalesce(a.acao = 'validado' and a.marca = t.marca and (t.tesouraria_conferido_em is null or a.criado_em >= t.tesouraria_conferido_em), false) as vale) s;
$$;
revoke all on function public.app_pp_recebimentos(bigint, timestamptz, timestamptz, text[]) from public, anon, authenticated;

create or replace function public.app_pp_recebimento_proprio(p_loja_id bigint, p_usuario_id bigint, p_recebeu bigint, p_tesouraria bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_usuario_id in (p_recebeu, p_tesouraria), false)
         and not coalesce((select l.auditoria_mesma_pessoa from public.tab_lojas l where l.id = p_loja_id), false);
$$;
revoke all on function public.app_pp_recebimento_proprio(bigint, bigint, bigint, bigint) from public, anon, authenticated;

create or replace function public.app_pp_auditoria_nome_do_caixa(p_caixa_id bigint)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select coalesce('PDV ' || d.numero, d.codigo) || ' · ' || d.nome from public.tab_pdvs d where d.id = c.pdv_id), 'Caixa ' || c.id)
    from public.tab_caixas c where c.id = p_caixa_id;
$$;
revoke all on function public.app_pp_auditoria_nome_do_caixa(bigint) from public, anon, authenticated;

-- ── Funções da tela ──

-- p_caixa: null = todos; 0 = só os recebidos sem caixa.
create or replace function public.app_auditoria_recebimentos(p_loja_id bigint, p_de timestamptz default null, p_ate timestamptz default null, p_busca text default null,
  p_caixa bigint default null, p_filtro text default null, p_pagina integer default 1, p_por_pagina integer default 20)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_lim   integer := least(greatest(coalesce(p_por_pagina, 20), 1), 500);
  v_pag   integer := greatest(coalesce(p_pagina, 1), 1);
  v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
  v_eu    bigint := public.app_usuario_id();
  v_res   jsonb;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if v_busca is not null then
    v_busca := '%' || replace(replace(replace(left(v_busca, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  with periodo as materialized (
    select r.*, public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por) as proprio
      from public.app_pp_recebimentos(p_loja_id, p_de, p_ate) r
  ), base as materialized (
    select * from periodo r
     where (p_caixa is null or r.caixa_id is not distinct from nullif(p_caixa, 0))
       and (v_busca is null or r.referencia ilike v_busca or r.mesa ilike v_busca or r.cliente ilike v_busca or r.operador ilike v_busca)
  ), filtrada as materialized (
    select * from base r
     where case coalesce(p_filtro, '')
             when '' then true when 'validar' then r.situacao = 'validar' when 'aguarda' then r.situacao = 'aguarda' when 'validado' then r.situacao = 'validado'
             when 'sem_caixa' then 'sem_caixa' = any(r.alertas) when 'estornado' then 'estornado' = any(r.alertas)
             when 'autorizado' then r.alertas && array['desconto_autorizado', 'acrescimo_autorizado'] when 'parcial' then r.tipo = 'parcial' else false end
  ), numeros as materialized (
    -- Só o formato do banco entra na conta; "nosso" é o intervalo do período.
    select substr(x.referencia, 5)::bigint as n from public.tab_pagamentos x where x.loja_id = p_loja_id and x.referencia ~ '^REC-[0-9]{1,15}$'
    union all select substr(x.referencia, 5)::bigint from public.tab_conta_parciais x where x.loja_id = p_loja_id and x.referencia ~ '^REC-[0-9]{1,15}$'
  ), limites as (
    select min(substr(r.referencia, 5)::bigint) as de, max(substr(r.referencia, 5)::bigint) as ate from periodo r where r.referencia ~ '^REC-[0-9]{1,15}$'
  ), esperados as (
    -- Se o período tem o primeiro ou o último recebimento da loja, confere também o começo e o fim da numeração.
    select case when l.de = (select min(n) from numeros) then 1 else l.de end as de,
           case when l.ate = (select max(n) from numeros) then greatest(l.ate, coalesce((select t.ultimo from public.tab_recebimento_numero t where t.loja_id = p_loja_id), 0)) else l.ate end as ate
      from limites l where l.de is not null
  ), faltando as (
    select s.n from esperados e cross join lateral generate_series(e.de, e.ate) s(n) where not exists (select 1 from numeros x where x.n = s.n)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtrada),
    'mesmaPessoa', (select l.auditoria_mesma_pessoa from public.tab_lojas l where l.id = p_loja_id),
    'gestao', public.app_pp_auditoria_gestao(p_loja_id),
    'resumo', (select jsonb_build_object(
        'recebido', coalesce(sum(r.valor) filter (where r.estornado_em is null), 0), 'estornado', coalesce(sum(r.valor) filter (where r.estornado_em is not null), 0),
        'validar', jsonb_build_object('qtd', count(*) filter (where r.situacao = 'validar'), 'valor', coalesce(sum(r.valor) filter (where r.situacao = 'validar'), 0)),
        'aguarda', jsonb_build_object('qtd', count(*) filter (where r.situacao = 'aguarda'), 'valor', coalesce(sum(r.valor) filter (where r.situacao = 'aguarda'), 0)),
        'validado', jsonb_build_object('qtd', count(*) filter (where r.situacao = 'validado'), 'valor', coalesce(sum(r.valor) filter (where r.situacao = 'validado'), 0))) from base r),
    'filtros', (select jsonb_build_object('todos', count(*), 'validar', count(*) filter (where r.situacao = 'validar'), 'aguarda', count(*) filter (where r.situacao = 'aguarda'),
        'validado', count(*) filter (where r.situacao = 'validado'), 'sem_caixa', count(*) filter (where 'sem_caixa' = any(r.alertas)), 'estornado', count(*) filter (where 'estornado' = any(r.alertas)),
        'autorizado', count(*) filter (where r.alertas && array['desconto_autorizado', 'acrescimo_autorizado']), 'parcial', count(*) filter (where r.tipo = 'parcial')) from base r),
    'sequencia', (select jsonb_build_object('de', e.de, 'ate', e.ate, 'faltam', (select count(*) from faltando), 'faltando', coalesce((select jsonb_agg(f.n order by f.n) from (select n from faltando order by n limit 20) f), '[]'::jsonb)) from esperados e),
    -- Os caixas do período inteiro, sem a busca: é daqui que sai a opção de escolher um.
    'caixas', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'nome', public.app_pp_auditoria_nome_do_caixa(k.id), 'aberto', k.status is distinct from 'fechado', 'fechadoEm', k.fechado_em,
        'diferenca', k.diferenca, 'conferido', k.tesouraria_status = 'conferido', 'conferidoEm', k.tesouraria_conferido_em,
        'conferidoPor', (select u.nome from public.tab_usuarios u where u.id = k.tesouraria_conferido_por), 'validar', q.validar,
        'juntos', q.juntos) order by q.validar = 0, k.fechado_em desc nulls last, k.id desc)
      from (select r.caixa_id, count(*) filter (where r.situacao = 'validar') as validar,
                   coalesce(jsonb_agg(r.referencia order by r.quando) filter (where r.situacao = 'validar' and cardinality(r.alertas) = 0 and not r.proprio), '[]'::jsonb) as juntos
              from periodo r where r.caixa_id is not null group by 1) q join public.tab_caixas k on k.id = q.caixa_id), '[]'::jsonb),
    'temSemCaixa', exists (select 1 from periodo r where r.caixa_id is null),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object('referencia', r.referencia, 'tipo', r.tipo, 'quando', r.quando, 'mesa', r.mesa, 'cliente', r.cliente, 'valor', r.valor, 'formas', r.formas,
        'operador', r.operador, 'caixa', public.app_pp_auditoria_nome_do_caixa(r.caixa_id), 'estornadoEm', r.estornado_em, 'estornadoPor', r.estornado_por,
        'autorizacoes', coalesce(r.autorizacoes, '[]'::jsonb), 'fechadoEm', r.fechado_em_ref, 'parciais', to_jsonb(r.parciais_ref), 'alertas', to_jsonb(r.alertas), 'situacao', r.situacao,
        'validadoPor', r.validado_por, 'validadoEm', r.validado_em, 'mudou', r.mudou, 'proprio', r.proprio) order by r.quando desc, r.referencia desc)
      from (select * from filtrada order by quando desc, referencia desc limit v_lim offset (v_pag - 1) * v_lim) r), '[]'::jsonb))
  into v_res;
  return v_res;
end;
$$;
revoke all on function public.app_auditoria_recebimentos(bigint, timestamptz, timestamptz, text, bigint, text, integer, integer) from public, anon;
grant execute on function public.app_auditoria_recebimentos(bigint, timestamptz, timestamptz, text, bigint, text, integer, integer) to authenticated;

create or replace function public.app_auditoria_recebimento(p_loja_id bigint, p_referencia text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r record;
  c public.tab_caixas%rowtype;
  v_correcoes jsonb := '[]'::jsonb;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  select * into r from public.app_pp_recebimentos(p_loja_id, null, null, array[p_referencia]);
  if not found then raise exception 'auditoria_recebimento_nao_encontrado'; end if;
  select * into c from public.tab_caixas k where k.id = r.caixa_id and k.loja_id = p_loja_id;
  if to_regclass('public.tab_pagamento_correcao') is not null and r.tipo = 'venda' then
    execute 'select coalesce(jsonb_agg(jsonb_build_object(''de'', k.forma_anterior, ''para'', k.forma_nova, ''motivo'', k.motivo, ''por'', k.usuario_nome, ''quando'', k.criado_em) order by k.id), ''[]''::jsonb) from public.tab_pagamento_correcao k where k.loja_id = $1 and k.pagamento_id = $2'
      into v_correcoes using p_loja_id, r.origem_id;
  end if;
  return jsonb_build_object(
    'referencia', r.referencia, 'tipo', r.tipo, 'quando', r.quando, 'mesa', r.mesa, 'cliente', r.cliente, 'valor', r.valor, 'formas', r.formas, 'operador', r.operador,
    'caixa', public.app_pp_auditoria_nome_do_caixa(r.caixa_id), 'alertas', to_jsonb(r.alertas), 'situacao', r.situacao, 'mudou', r.mudou, 'validadoPor', r.validado_por, 'validadoEm', r.validado_em,
    'proprio', public.app_pp_recebimento_proprio(p_loja_id, public.app_usuario_id(), r.usuario_id, r.tesouraria_por), 'gestao', public.app_pp_auditoria_gestao(p_loja_id),
    'autorizacoes', coalesce(r.autorizacoes, '[]'::jsonb), 'fechadoEm', r.fechado_em_ref, 'parciais', to_jsonb(r.parciais_ref), 'vendaId', r.venda_id,
    'estorno', case when r.estornado_em is not null then jsonb_build_object('quando', r.estornado_em, 'por', r.estornado_por,
                 'motivo', (select e.motivo from public.tab_venda_estorno e where e.venda_id = r.venda_id)) end,
    'correcoes', v_correcoes,
    'tesouraria', case when c.id is not null then jsonb_build_object('aberto', c.status is distinct from 'fechado', 'fechadoEm', c.fechado_em, 'diferenca', c.diferenca,
                    'conferido', c.tesouraria_status = 'conferido', 'conferidoEm', c.tesouraria_conferido_em, 'conferidoPor', (select u.nome from public.tab_usuarios u where u.id = c.tesouraria_conferido_por)) end,
    'historico', coalesce((select jsonb_agg(jsonb_build_object('acao', a.acao, 'por', a.usuario_nome, 'quando', a.criado_em, 'observacao', a.observacao) order by a.id)
                             from public.tab_recebimento_auditoria a where a.loja_id = p_loja_id and a.referencia = r.referencia), '[]'::jsonb),
    'itens', case when r.tipo = 'venda' then coalesce((select jsonb_agg(jsonb_build_object('nome', i.produto_nome, 'quantidade', i.quantidade, 'total', i.total) order by i.id)
                                                         from public.tab_venda_item i where i.venda_id = r.venda_id and i.loja_id = p_loja_id), '[]'::jsonb) else '[]'::jsonb end,
    'venda', (select jsonb_build_object('subtotal', v.subtotal, 'desconto', coalesce(v.desconto_manual, 0) + coalesce(v.desconto_cupom, 0), 'acrescimo', v.acrescimo, 'taxa', v.taxa_servico, 'total', v.total)
                from public.tab_venda v where v.id = r.venda_id and r.tipo = 'venda'));
end;
$$;
revoke all on function public.app_auditoria_recebimento(bigint, text) from public, anon;
grant execute on function public.app_auditoria_recebimento(bigint, text) to authenticated;

create or replace function public.app_pp_auditoria_gravar(p_loja_id bigint, p_referencia text, p_acao text, p_marca text, p_alertas text[], p_valor numeric, p_observacao text)
returns void language plpgsql security definer set search_path = public as $$
declare v_u public.tab_usuarios%rowtype := public.app_pp_quem_chama();
begin
  -- Na manutenção do banco, nada é gravado.
  if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
    execute 'select public.app_assert_business_write_allowed(null, null)';
  end if;
  insert into public.tab_recebimento_auditoria (loja_id, referencia, acao, marca, alertas, valor, observacao, usuario_id, usuario_nome, criado_em)
  values (p_loja_id, p_referencia, p_acao, p_marca, p_alertas, p_valor, nullif(left(btrim(coalesce(p_observacao, '')), 500), ''), v_u.id, v_u.nome, clock_timestamp());
end;
$$;
revoke all on function public.app_pp_auditoria_gravar(bigint, text, text, text, text[], numeric, text) from public, anon, authenticated;

-- Um recebimento, com ou sem alerta; ou vários de uma vez, todos sem alerta. No lote, quem não pode ir é pulado e contado.
create or replace function public.app_auditoria_validar(p_loja_id bigint, p_referencias text[], p_observacao text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_refs   text[] := (select array_agg(distinct x) from unnest(p_referencias) x where x is not null);
  v_um     boolean;
  v_eu     bigint := public.app_usuario_id();
  v_feitos integer := 0;
  r record;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if v_refs is null or cardinality(v_refs) > 2000 then raise exception 'auditoria_escolha_invalida'; end if;
  v_um := cardinality(v_refs) = 1;
  -- Duas pessoas validando ao mesmo tempo: a segunda espera e vê o que a primeira gravou.
  perform pg_advisory_xact_lock(hashtextextended('auditoria-recebimento:' || p_loja_id, 0));
  for r in select x.* from public.app_pp_recebimentos(p_loja_id, null, null, v_refs) x order by x.quando loop
    if v_um then
      if r.situacao = 'aguarda' then raise exception 'auditoria_aguarda_tesouraria'; end if;
      if r.situacao = 'validado' then raise exception 'auditoria_ja_validado'; end if;
      if public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por) then raise exception 'auditoria_propria'; end if;
      if cardinality(r.alertas) > 0 and length(regexp_replace(coalesce(p_observacao, ''), '[^[:alnum:]]', '', 'g')) < 5 then raise exception 'auditoria_observacao_obrigatoria'; end if;
    elsif r.situacao <> 'validar' or cardinality(r.alertas) > 0 or public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por) then
      continue;
    end if;
    perform public.app_pp_auditoria_gravar(p_loja_id, r.referencia, 'validado', r.marca, r.alertas, r.valor, p_observacao);
    v_feitos := v_feitos + 1;
  end loop;
  if v_um and v_feitos = 0 then raise exception 'auditoria_recebimento_nao_encontrado'; end if;
  return jsonb_build_object('validados', v_feitos, 'pulados', cardinality(v_refs) - v_feitos);
end;
$$;
revoke all on function public.app_auditoria_validar(bigint, text[], text) from public, anon;
grant execute on function public.app_auditoria_validar(bigint, text[], text) to authenticated;

create or replace function public.app_auditoria_reabrir(p_loja_id bigint, p_referencia text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if not public.app_pp_auditoria_gestao(p_loja_id) then raise exception 'auditoria_so_gestao'; end if;
  if length(regexp_replace(coalesce(p_motivo, ''), '[^[:alnum:]]', '', 'g')) < 5 then raise exception 'auditoria_motivo_obrigatorio'; end if;
  perform pg_advisory_xact_lock(hashtextextended('auditoria-recebimento:' || p_loja_id, 0));
  select * into r from public.app_pp_recebimentos(p_loja_id, null, null, array[p_referencia]);
  if not found then raise exception 'auditoria_recebimento_nao_encontrado'; end if;
  if r.situacao <> 'validado' then raise exception 'auditoria_nao_validado'; end if;
  perform public.app_pp_auditoria_gravar(p_loja_id, r.referencia, 'reaberto', r.marca, r.alertas, r.valor, p_motivo);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.app_auditoria_reabrir(bigint, text, text) from public, anon;
grant execute on function public.app_auditoria_reabrir(bigint, text, text) to authenticated;

-- Sem p_permitir, só consulta. A mudança fica na Auditoria do sistema.
create or replace function public.app_auditoria_mesma_pessoa(p_loja_id bigint, p_permitir boolean default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_u     public.tab_usuarios%rowtype := public.app_pp_quem_chama();
  v_antes boolean;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  select l.auditoria_mesma_pessoa into v_antes from public.tab_lojas l where l.id = p_loja_id;
  if p_permitir is not null and p_permitir is distinct from v_antes then
    if not public.app_pp_auditoria_gestao(p_loja_id) then raise exception 'auditoria_so_gestao'; end if;
    if to_regprocedure('public.app_assert_business_write_allowed(uuid, text)') is not null then
      execute 'select public.app_assert_business_write_allowed(null, null)';
    end if;
    update public.tab_lojas set auditoria_mesma_pessoa = p_permitir where id = p_loja_id;
    insert into public.tab_auditoria (loja_id, usuario_id, usuario_nome, usuario_email, acao, entidade, entidade_id, dados, nivel_risco, origem)
    values (p_loja_id, v_u.id, v_u.nome, v_u.email, 'auditoria_mesma_pessoa', 'loja', p_loja_id, jsonb_build_object('de', v_antes, 'para', p_permitir), 'alto', 'servidor');
  end if;
  return jsonb_build_object('permitir', coalesce(p_permitir, v_antes), 'gestao', public.app_pp_auditoria_gestao(p_loja_id));
end;
$$;
revoke all on function public.app_auditoria_mesma_pessoa(bigint, boolean) from public, anon;
grant execute on function public.app_auditoria_mesma_pessoa(bigint, boolean) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | false | false
select
  has_function_privilege('authenticated', 'public.app_auditoria_validar(bigint,text[],text)', 'execute')            as logado_valida,
  has_function_privilege('anon', 'public.app_auditoria_validar(bigint,text[],text)', 'execute')                     as anon_valida,
  has_table_privilege('authenticated', 'public.tab_recebimento_auditoria', 'select')                                as tabela_exposta;

-- Rollback:
-- drop function if exists public.app_auditoria_mesma_pessoa(bigint, boolean);
-- drop function if exists public.app_auditoria_reabrir(bigint, text, text);
-- drop function if exists public.app_auditoria_validar(bigint, text[], text);
-- drop function if exists public.app_pp_auditoria_gravar(bigint, text, text, text, text[], numeric, text);
-- drop function if exists public.app_auditoria_recebimento(bigint, text);
-- drop function if exists public.app_auditoria_recebimentos(bigint, timestamptz, timestamptz, text, bigint, text, integer, integer);
-- drop function if exists public.app_pp_auditoria_nome_do_caixa(bigint);
-- drop function if exists public.app_pp_recebimento_proprio(bigint, bigint, bigint, bigint);
-- drop function if exists public.app_pp_recebimentos(bigint, timestamptz, timestamptz, text[]);
-- drop function if exists public.app_pp_auditoria_correcoes(bigint);
-- drop function if exists public.app_pp_auditoria_gestao(bigint);
-- notify pgrst, 'reload schema';
