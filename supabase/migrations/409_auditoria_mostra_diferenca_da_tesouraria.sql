-- 409: a auditoria de recebimentos passa a mostrar quando a tesouraria não bateu.
--
-- Escopo-release: prod
--
-- O que muda para quem usa: no caixa em que a contagem da tesouraria (401) deu diferente do sistema, a tela mostra quanto faltou ou
-- sobrou e a justificativa. Os recebimentos desse caixa saem da validação sem observação. Como a diferença é do caixa, e não de
-- uma venda, os que só têm esse alerta podem ser validados juntos com uma observação, que fica gravada em cada um.
-- Os que têm outro alerta (desconto, estorno, forma corrigida) continuam um a um.
-- E ninguém valida o que não viu: se algo mudou depois que a tela foi aberta, o banco recusa e pede para conferir de novo.
--
-- Desfazer: bloco "Rollback" no fim, que devolve as quatro funções como estavam na 404.
-- Requer 401 e 404. O site novo funciona com ou sem ela; publique o site primeiro. Só troca funções: não altera nenhum registro.
-- NÃO executar em HML ou PROD sem a aprovação do Marco.

begin;

do $$ begin
  if to_regclass('public.tab_recebimento_auditoria') is null or to_regprocedure('public.app_auditoria_validar(bigint,text[],text)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_caixas' and column_name = 'tesouraria_resultado') then
    raise exception 'precheck 409: aplique antes as migrations 401 e 404. Nada foi alterado.';
  end if;
end $$;

-- O que a tesouraria achou, só das formas que não bateram. Conferida, mas sem contagem (antes da 401), ou que bateu: null.
create or replace function public.app_pp_auditoria_diferenca(p_caixa_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('diferenca', (c.tesouraria_resultado ->> 'diferenca')::numeric, 'justificativa', c.tesouraria_justificativa,
           'formas', (select coalesce(jsonb_agg(jsonb_build_object('forma', f.forma, 'diferenca', f.d) order by abs(f.d) desc, f.forma), '[]'::jsonb)
                        from (select x.forma, coalesce((c.tesouraria_resultado -> 'contado' ->> x.forma)::numeric, 0) - coalesce((c.tesouraria_resultado -> 'esperado' ->> x.forma)::numeric, 0) as d
                                from (select jsonb_object_keys(c.tesouraria_resultado -> 'contado') as forma union select jsonb_object_keys(c.tesouraria_resultado -> 'esperado')) x) f
                       where f.d <> 0))
    from public.tab_caixas c
   where c.id = p_caixa_id and c.status = 'fechado' and c.tesouraria_status = 'conferido' and c.tesouraria_resultado ->> 'bateu' = 'false';
$$;
revoke all on function public.app_pp_auditoria_diferenca(bigint) from public, anon, authenticated;

-- Igual à 404, com o alerta tesouraria_diferenca.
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
             case when t.conta_aberta then 'conta_aberta' end,
             case when k.status = 'fechado' and k.tesouraria_status = 'conferido' and k.tesouraria_resultado ->> 'bateu' = 'false' then 'tesouraria_diferenca' end], null) as alertas,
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

-- O que a pessoa viu na tela. Estorno, forma corrigida, outro alerta ou tesouraria conferida de novo mudam este código.
create or replace function public.app_pp_auditoria_visto(p_marca text, p_alertas text[], p_tesouraria_em timestamptz)
returns text language sql stable set search_path = public as $$
  select md5(concat_ws('~', p_marca, array_to_string(p_alertas, ','), extract(epoch from p_tesouraria_em)));
$$;
revoke all on function public.app_pp_auditoria_visto(text, text[], timestamptz) from public, anon, authenticated;

-- Igual à 404, com a diferença do caixa, o filtro dela e os que podem ir juntos com observação.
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
             when 'autorizado' then r.alertas && array['desconto_autorizado', 'acrescimo_autorizado'] when 'parcial' then r.tipo = 'parcial'
             when 'diferenca' then 'tesouraria_diferenca' = any(r.alertas)
             when 'um_a_um' then r.situacao = 'validar' and not r.alertas <@ array['tesouraria_diferenca'] and not r.proprio else false end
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
        'autorizado', count(*) filter (where r.alertas && array['desconto_autorizado', 'acrescimo_autorizado']), 'parcial', count(*) filter (where r.tipo = 'parcial'),
        'diferenca', count(*) filter (where 'tesouraria_diferenca' = any(r.alertas)),
        'um_a_um', count(*) filter (where r.situacao = 'validar' and not r.alertas <@ array['tesouraria_diferenca'] and not r.proprio)) from base r),
    'sequencia', (select jsonb_build_object('de', e.de, 'ate', e.ate, 'faltam', (select count(*) from faltando), 'faltando', coalesce((select jsonb_agg(f.n order by f.n) from (select n from faltando order by n limit 20) f), '[]'::jsonb)) from esperados e),
    -- Os caixas do período inteiro, sem a busca: é daqui que sai a opção de escolher um.
    'caixas', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'nome', public.app_pp_auditoria_nome_do_caixa(k.id), 'aberto', k.status is distinct from 'fechado', 'fechadoEm', k.fechado_em,
        'diferenca', k.diferenca, 'conferido', k.tesouraria_status = 'conferido', 'conferidoEm', k.tesouraria_conferido_em,
        'conferidoPor', (select u.nome from public.tab_usuarios u where u.id = k.tesouraria_conferido_por), 'validar', q.validar,
        'juntos', q.juntos, 'comDiferenca', q.com_diferenca, 'vistos', q.vistos, 'umAUm', q.um_a_um, 'tesouraria', public.app_pp_auditoria_diferenca(k.id)) order by q.validar = 0, k.fechado_em desc nulls last, k.id desc)
      from (select r.caixa_id, count(*) filter (where r.situacao = 'validar') as validar,
                   coalesce(jsonb_agg(r.referencia order by r.quando, r.referencia) filter (where r.situacao = 'validar' and cardinality(r.alertas) = 0 and not r.proprio), '[]'::jsonb) as juntos,
                   coalesce(jsonb_agg(r.referencia order by r.quando, r.referencia) filter (where r.situacao = 'validar' and r.alertas = array['tesouraria_diferenca'] and not r.proprio), '[]'::jsonb) as com_diferenca,
                   coalesce(jsonb_object_agg(r.referencia, public.app_pp_auditoria_visto(r.marca, r.alertas, r.tesouraria_em)) filter (where r.situacao = 'validar' and r.alertas <@ array['tesouraria_diferenca'] and not r.proprio), '{}'::jsonb) as vistos,
                   count(*) filter (where r.situacao = 'validar' and not r.alertas <@ array['tesouraria_diferenca'] and not r.proprio) as um_a_um
              from periodo r where r.caixa_id is not null group by 1) q join public.tab_caixas k on k.id = q.caixa_id), '[]'::jsonb),
    'temSemCaixa', exists (select 1 from periodo r where r.caixa_id is null),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object('referencia', r.referencia, 'tipo', r.tipo, 'quando', r.quando, 'mesa', r.mesa, 'cliente', r.cliente, 'valor', r.valor, 'formas', r.formas,
        'operador', r.operador, 'caixa', public.app_pp_auditoria_nome_do_caixa(r.caixa_id), 'estornadoEm', r.estornado_em, 'estornadoPor', r.estornado_por,
        'autorizacoes', coalesce(r.autorizacoes, '[]'::jsonb), 'fechadoEm', r.fechado_em_ref, 'parciais', to_jsonb(r.parciais_ref), 'alertas', to_jsonb(r.alertas), 'situacao', r.situacao,
        'validadoPor', r.validado_por, 'validadoEm', r.validado_em, 'mudou', r.mudou, 'proprio', r.proprio, 'visto', public.app_pp_auditoria_visto(r.marca, r.alertas, r.tesouraria_em),
        'tesourariaResultado', case when 'tesouraria_diferenca' = any(r.alertas) then public.app_pp_auditoria_diferenca(r.caixa_id) end) order by r.quando desc, r.referencia desc)
      from (select * from filtrada order by quando desc, referencia desc limit v_lim offset (v_pag - 1) * v_lim) r), '[]'::jsonb))
  into v_res;
  return v_res;
end;
$$;
revoke all on function public.app_auditoria_recebimentos(bigint, timestamptz, timestamptz, text, bigint, text, integer, integer) from public, anon;
grant execute on function public.app_auditoria_recebimentos(bigint, timestamptz, timestamptz, text, bigint, text, integer, integer) to authenticated;

-- Igual à 404, com a diferença do caixa.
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
    'visto', public.app_pp_auditoria_visto(r.marca, r.alertas, r.tesouraria_em),
    'tesourariaResultado', case when 'tesouraria_diferenca' = any(r.alertas) then public.app_pp_auditoria_diferenca(c.id) end,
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

-- Um recebimento, com ou sem alerta; ou vários de uma vez: os sem alerta e, com observação, os que só têm a diferença da tesouraria.
-- No lote, quem não pode ir é pulado e contado.
create or replace function public.app_auditoria_validar(p_loja_id bigint, p_referencias text[], p_observacao text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_refs   text[] := (select array_agg(distinct x) from unnest(p_referencias) x where x is not null);
  v_um     boolean;
  v_eu     bigint := public.app_usuario_id();
  v_feitos integer := 0;
  v_obs    boolean := length(regexp_replace(coalesce(p_observacao, ''), '[^[:alnum:]]', '', 'g')) >= 5;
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
      if cardinality(r.alertas) > 0 and not v_obs then raise exception 'auditoria_observacao_obrigatoria'; end if;
    elsif r.situacao <> 'validar' or not (cardinality(r.alertas) = 0 or (r.alertas = array['tesouraria_diferenca'] and v_obs)) or public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por) then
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

-- É esta que a tela chama. p_itens: [{"referencia", "visto"}]. O que mudou depois que a tela foi aberta não é validado:
-- um só, recusa e avisa; em lote, fica de fora e é contado. O resto da regra é o da função acima.
create or replace function public.app_auditoria_conferir(p_loja_id bigint, p_itens jsonb, p_observacao text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_total integer;
  v_iguais text[];
  v_eu bigint := public.app_usuario_id();
  v_obs boolean := length(regexp_replace(coalesce(p_observacao, ''), '[^[:alnum:]]', '', 'g')) >= 5;
  v_res jsonb;
begin
  if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 2000 then raise exception 'auditoria_escolha_invalida'; end if;
  -- A mesma trava de quem valida: entre conferir o que foi visto e gravar, outra validação não passa na frente.
  perform pg_advisory_xact_lock(hashtextextended('auditoria-recebimento:' || p_loja_id, 0));
  -- Segura também a conferência da tesouraria destes caixas até a gravação terminar.
  perform 1 from public.tab_caixas k where k.loja_id = p_loja_id and k.id in (
    select r.caixa_id from public.app_pp_recebimentos(p_loja_id, null, null, (select array_agg(i ->> 'referencia') from jsonb_array_elements(p_itens) i)) r) order by k.id for share;
  select count(distinct i ->> 'referencia') into v_total from jsonb_array_elements(p_itens) i;
  select array_agg(distinct r.referencia) into v_iguais
    from public.app_pp_recebimentos(p_loja_id, null, null, (select array_agg(i ->> 'referencia') from jsonb_array_elements(p_itens) i)) r
    join jsonb_array_elements(p_itens) i on i ->> 'referencia' = r.referencia and i ->> 'visto' = public.app_pp_auditoria_visto(r.marca, r.alertas, r.tesouraria_em)
   -- Lote continua lote mesmo que só sobre um: vale a regra dos que podem ir juntos.
   where v_total = 1 or (r.situacao = 'validar' and (r.alertas = '{}' or (r.alertas = array['tesouraria_diferenca'] and v_obs))
                         and not public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por));
  if v_iguais is null then
    if v_total <= 1 then raise exception 'auditoria_mudou'; end if;
    return jsonb_build_object('validados', 0, 'pulados', v_total);
  end if;
  v_res := public.app_auditoria_validar(p_loja_id, v_iguais, p_observacao);
  return v_res || jsonb_build_object('pulados', v_total - (v_res ->> 'validados')::integer);
end;
$$;
revoke all on function public.app_auditoria_conferir(bigint, jsonb, text) from public, anon;
grant execute on function public.app_auditoria_conferir(bigint, jsonb, text) to authenticated;

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | false | false
select
  has_function_privilege('authenticated', 'public.app_auditoria_validar(bigint,text[],text)', 'execute') as logado_valida,
  has_function_privilege('anon', 'public.app_auditoria_validar(bigint,text[],text)', 'execute')          as anon_valida,
  has_function_privilege('authenticated', 'public.app_pp_auditoria_diferenca(bigint)', 'execute')        as interna_exposta;

-- Rollback:
-- create or replace function public.app_pp_recebimentos(p_loja_id bigint, p_de timestamptz, p_ate timestamptz, p_referencias text[] default null)
-- returns table (referencia text, tipo text, origem_id bigint, pagamento_id bigint, venda_id bigint, quando timestamptz, mesa text, cliente text, valor numeric,
--                formas jsonb, usuario_id bigint, operador text, caixa_id bigint, tesouraria_por bigint, tesouraria_em timestamptz,
--                estornado_em timestamptz, estornado_por text, autorizacoes jsonb, fechado_em_ref text, parciais_ref text[],
--                alertas text[], marca text, situacao text, validado_por text, validado_em timestamptz, mudou boolean)
-- language sql stable security definer set search_path = public as $$
--   with cfg as materialized (
--     select public.app_pp_auditoria_correcoes(p_loja_id) as correcoes, public.app_pp_sem_controle_de_caixa(p_loja_id) as sem_controle
--   ), finais as (
--     select g.referencia, 'venda'::text as tipo, g.id as origem_id, g.id as pagamento_id, v.id as venda_id, g.criado_em as quando,
--            coalesce(nullif(btrim(g.mesa), ''), v.mesa) as mesa, v.cliente_nome as cliente,
--            g.total - coalesce(p.valor, 0) as valor,
--            coalesce((select jsonb_agg(jsonb_build_object('forma', d.x ->> 'forma', 'valor', public.app_pp_numero(d.x -> 'valor')) order by d.n)
--                        from jsonb_array_elements(case when jsonb_typeof(g.detalhes) = 'array' then g.detalhes else '[]'::jsonb end) with ordinality d(x, n)
--                       where d.n > coalesce(p.qtd, 0)), '[]'::jsonb) as formas,
--            g.usuario_id, coalesce(u.nome, v.operador_nome) as operador, g.caixa_id, e.criado_em as estornado_em, e.usuario_nome as estornado_por,
--            a.lista as autorizacoes, coalesce(a.tipos, '{}'::text[]) as tipos, null::text as fechado_em_ref, coalesce(p.refs, '{}'::text[]) as parciais_ref,
--            coalesce((cfg.correcoes ->> g.id::text)::integer, 0) as correcoes, false as conta_aberta
--       from public.tab_pagamentos g
--       cross join cfg
--       left join public.tab_venda v on v.pagamento_id = g.id and v.loja_id = g.loja_id
--       left join public.tab_usuarios u on u.id = g.usuario_id
--       left join public.tab_venda_estorno e on e.venda_id = v.id
--       left join lateral (select sum(c.valor) as valor, count(*) as qtd, array_agg(c.referencia order by c.id) filter (where c.referencia is not null) as refs
--                            from public.tab_conta_parciais c where c.pagamento_id = g.id and c.loja_id = g.loja_id and c.estornado_em is null) p on true
--       left join lateral (select jsonb_agg(jsonb_build_object('tipo', x.tipo, 'valor', x.valor, 'por', x.autorizado_por_nome, 'pediu', x.solicitado_por_nome, 'motivo', x.motivo, 'quando', x.criado_em) order by x.id) as lista,
--                                 array_agg(distinct x.tipo || '_autorizado') as tipos
--                            from public.tab_ajuste_autorizado x where x.pagamento_id = g.id and x.loja_id = g.loja_id) a on true
--      where g.loja_id = p_loja_id and g.referencia is not null
--        and (p_de is null or g.criado_em >= p_de) and (p_ate is null or g.criado_em <= p_ate)
--        and (p_referencias is null or g.referencia = any(p_referencias))
--   ), parciais as (
--     select c.referencia, 'parcial'::text, c.id, c.pagamento_id, v.id, c.criado_em, c.mesa, c.pagador, c.valor,
--            jsonb_build_array(jsonb_build_object('forma', c.forma, 'valor', c.valor)),
--            c.usuario_id, c.usuario_nome, c.caixa_id, coalesce(c.estornado_em, e.criado_em), coalesce(c.estornado_por, e.usuario_nome),
--            null::jsonb, '{}'::text[], g.referencia, '{}'::text[], 0, c.estornado_em is null and c.fechado_em is null
--       from public.tab_conta_parciais c
--       left join public.tab_pagamentos g on g.id = c.pagamento_id
--       left join public.tab_venda v on v.pagamento_id = c.pagamento_id and v.loja_id = c.loja_id
--       left join public.tab_venda_estorno e on e.venda_id = v.id
--      where c.loja_id = p_loja_id and c.referencia is not null
--        and (p_de is null or c.criado_em >= p_de) and (p_ate is null or c.criado_em <= p_ate)
--        and (p_referencias is null or c.referencia = any(p_referencias))
--   ), todos as (
--     select * from finais union all select * from parciais
--   ), com_alerta as (
--     select t.*, k.tesouraria_conferido_por, k.tesouraria_conferido_em, k.status as caixa_status, k.tesouraria_status,
--            array_remove(array[
--              case when t.caixa_id is null and not cfg.sem_controle then 'sem_caixa' end,
--              case when t.estornado_em is not null then 'estornado' end,
--              case when 'desconto_autorizado' = any(t.tipos) then 'desconto_autorizado' end,
--              case when 'acrescimo_autorizado' = any(t.tipos) then 'acrescimo_autorizado' end,
--              case when t.correcoes > 0 then 'forma_corrigida' end,
--              case when t.conta_aberta then 'conta_aberta' end], null) as alertas,
--            concat_ws('|', case when t.estornado_em is not null then 'estornado' else 'valendo' end, t.correcoes, t.valor) as marca
--       from todos t cross join cfg
--       left join public.tab_caixas k on k.id = t.caixa_id and k.loja_id = p_loja_id
--   )
--   select t.referencia, t.tipo, t.origem_id, t.pagamento_id, t.venda_id, t.quando, t.mesa, t.cliente, t.valor, t.formas, t.usuario_id, t.operador, t.caixa_id,
--          t.tesouraria_conferido_por, t.tesouraria_conferido_em, t.estornado_em, t.estornado_por, t.autorizacoes, t.fechado_em_ref, t.parciais_ref, t.alertas, t.marca,
--          case when s.espera then 'aguarda' when s.vale then 'validado' else 'validar' end,
--          case when s.vale and not s.espera then a.usuario_nome end, case when s.vale and not s.espera then a.criado_em end,
--          coalesce(a.acao = 'validado' and not s.vale, false)
--     from com_alerta t
--     left join lateral (select x.* from public.tab_recebimento_auditoria x where x.loja_id = p_loja_id and x.referencia = t.referencia order by x.id desc limit 1) a on true
--     cross join lateral (select t.caixa_id is not null and (t.caixa_status is distinct from 'fechado' or t.tesouraria_status is distinct from 'conferido') as espera,
--                                coalesce(a.acao = 'validado' and a.marca = t.marca and (t.tesouraria_conferido_em is null or a.criado_em >= t.tesouraria_conferido_em), false) as vale) s;
-- $$;
-- revoke all on function public.app_pp_recebimentos(bigint, timestamptz, timestamptz, text[]) from public, anon, authenticated;
-- create or replace function public.app_auditoria_recebimentos(p_loja_id bigint, p_de timestamptz default null, p_ate timestamptz default null, p_busca text default null,
--   p_caixa bigint default null, p_filtro text default null, p_pagina integer default 1, p_por_pagina integer default 20)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare
--   v_lim   integer := least(greatest(coalesce(p_por_pagina, 20), 1), 500);
--   v_pag   integer := greatest(coalesce(p_pagina, 1), 1);
--   v_busca text := nullif(btrim(coalesce(p_busca, '')), '');
--   v_eu    bigint := public.app_usuario_id();
--   v_res   jsonb;
-- begin
--   if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
--   if v_busca is not null then
--     v_busca := '%' || replace(replace(replace(left(v_busca, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
--   end if;
--   with periodo as materialized (
--     select r.*, public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por) as proprio
--       from public.app_pp_recebimentos(p_loja_id, p_de, p_ate) r
--   ), base as materialized (
--     select * from periodo r
--      where (p_caixa is null or r.caixa_id is not distinct from nullif(p_caixa, 0))
--        and (v_busca is null or r.referencia ilike v_busca or r.mesa ilike v_busca or r.cliente ilike v_busca or r.operador ilike v_busca)
--   ), filtrada as materialized (
--     select * from base r
--      where case coalesce(p_filtro, '')
--              when '' then true when 'validar' then r.situacao = 'validar' when 'aguarda' then r.situacao = 'aguarda' when 'validado' then r.situacao = 'validado'
--              when 'sem_caixa' then 'sem_caixa' = any(r.alertas) when 'estornado' then 'estornado' = any(r.alertas)
--              when 'autorizado' then r.alertas && array['desconto_autorizado', 'acrescimo_autorizado'] when 'parcial' then r.tipo = 'parcial' else false end
--   ), numeros as materialized (
--     select substr(x.referencia, 5)::bigint as n from public.tab_pagamentos x where x.loja_id = p_loja_id and x.referencia ~ '^REC-[0-9]{1,15}$'
--     union all select substr(x.referencia, 5)::bigint from public.tab_conta_parciais x where x.loja_id = p_loja_id and x.referencia ~ '^REC-[0-9]{1,15}$'
--   ), limites as (
--     select min(substr(r.referencia, 5)::bigint) as de, max(substr(r.referencia, 5)::bigint) as ate from periodo r where r.referencia ~ '^REC-[0-9]{1,15}$'
--   ), esperados as (
--     select case when l.de = (select min(n) from numeros) then 1 else l.de end as de,
--            case when l.ate = (select max(n) from numeros) then greatest(l.ate, coalesce((select t.ultimo from public.tab_recebimento_numero t where t.loja_id = p_loja_id), 0)) else l.ate end as ate
--       from limites l where l.de is not null
--   ), faltando as (
--     select s.n from esperados e cross join lateral generate_series(e.de, e.ate) s(n) where not exists (select 1 from numeros x where x.n = s.n)
--   )
--   select jsonb_build_object(
--     'total', (select count(*) from filtrada),
--     'mesmaPessoa', (select l.auditoria_mesma_pessoa from public.tab_lojas l where l.id = p_loja_id),
--     'gestao', public.app_pp_auditoria_gestao(p_loja_id),
--     'resumo', (select jsonb_build_object(
--         'recebido', coalesce(sum(r.valor) filter (where r.estornado_em is null), 0), 'estornado', coalesce(sum(r.valor) filter (where r.estornado_em is not null), 0),
--         'validar', jsonb_build_object('qtd', count(*) filter (where r.situacao = 'validar'), 'valor', coalesce(sum(r.valor) filter (where r.situacao = 'validar'), 0)),
--         'aguarda', jsonb_build_object('qtd', count(*) filter (where r.situacao = 'aguarda'), 'valor', coalesce(sum(r.valor) filter (where r.situacao = 'aguarda'), 0)),
--         'validado', jsonb_build_object('qtd', count(*) filter (where r.situacao = 'validado'), 'valor', coalesce(sum(r.valor) filter (where r.situacao = 'validado'), 0))) from base r),
--     'filtros', (select jsonb_build_object('todos', count(*), 'validar', count(*) filter (where r.situacao = 'validar'), 'aguarda', count(*) filter (where r.situacao = 'aguarda'),
--         'validado', count(*) filter (where r.situacao = 'validado'), 'sem_caixa', count(*) filter (where 'sem_caixa' = any(r.alertas)), 'estornado', count(*) filter (where 'estornado' = any(r.alertas)),
--         'autorizado', count(*) filter (where r.alertas && array['desconto_autorizado', 'acrescimo_autorizado']), 'parcial', count(*) filter (where r.tipo = 'parcial')) from base r),
--     'sequencia', (select jsonb_build_object('de', e.de, 'ate', e.ate, 'faltam', (select count(*) from faltando), 'faltando', coalesce((select jsonb_agg(f.n order by f.n) from (select n from faltando order by n limit 20) f), '[]'::jsonb)) from esperados e),
--     'caixas', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'nome', public.app_pp_auditoria_nome_do_caixa(k.id), 'aberto', k.status is distinct from 'fechado', 'fechadoEm', k.fechado_em,
--         'diferenca', k.diferenca, 'conferido', k.tesouraria_status = 'conferido', 'conferidoEm', k.tesouraria_conferido_em,
--         'conferidoPor', (select u.nome from public.tab_usuarios u where u.id = k.tesouraria_conferido_por), 'validar', q.validar,
--         'juntos', q.juntos) order by q.validar = 0, k.fechado_em desc nulls last, k.id desc)
--       from (select r.caixa_id, count(*) filter (where r.situacao = 'validar') as validar,
--                    coalesce(jsonb_agg(r.referencia order by r.quando) filter (where r.situacao = 'validar' and cardinality(r.alertas) = 0 and not r.proprio), '[]'::jsonb) as juntos
--               from periodo r where r.caixa_id is not null group by 1) q join public.tab_caixas k on k.id = q.caixa_id), '[]'::jsonb),
--     'temSemCaixa', exists (select 1 from periodo r where r.caixa_id is null),
--     'linhas', coalesce((select jsonb_agg(jsonb_build_object('referencia', r.referencia, 'tipo', r.tipo, 'quando', r.quando, 'mesa', r.mesa, 'cliente', r.cliente, 'valor', r.valor, 'formas', r.formas,
--         'operador', r.operador, 'caixa', public.app_pp_auditoria_nome_do_caixa(r.caixa_id), 'estornadoEm', r.estornado_em, 'estornadoPor', r.estornado_por,
--         'autorizacoes', coalesce(r.autorizacoes, '[]'::jsonb), 'fechadoEm', r.fechado_em_ref, 'parciais', to_jsonb(r.parciais_ref), 'alertas', to_jsonb(r.alertas), 'situacao', r.situacao,
--         'validadoPor', r.validado_por, 'validadoEm', r.validado_em, 'mudou', r.mudou, 'proprio', r.proprio) order by r.quando desc, r.referencia desc)
--       from (select * from filtrada order by quando desc, referencia desc limit v_lim offset (v_pag - 1) * v_lim) r), '[]'::jsonb))
--   into v_res;
--   return v_res;
-- end;
-- $$;
-- revoke all on function public.app_auditoria_recebimentos(bigint, timestamptz, timestamptz, text, bigint, text, integer, integer) from public, anon;
-- grant execute on function public.app_auditoria_recebimentos(bigint, timestamptz, timestamptz, text, bigint, text, integer, integer) to authenticated;
-- create or replace function public.app_auditoria_recebimento(p_loja_id bigint, p_referencia text)
-- returns jsonb language plpgsql stable security definer set search_path = public as $$
-- declare
--   r record;
--   c public.tab_caixas%rowtype;
--   v_correcoes jsonb := '[]'::jsonb;
-- begin
--   if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
--   select * into r from public.app_pp_recebimentos(p_loja_id, null, null, array[p_referencia]);
--   if not found then raise exception 'auditoria_recebimento_nao_encontrado'; end if;
--   select * into c from public.tab_caixas k where k.id = r.caixa_id and k.loja_id = p_loja_id;
--   if to_regclass('public.tab_pagamento_correcao') is not null and r.tipo = 'venda' then
--     execute 'select coalesce(jsonb_agg(jsonb_build_object(''de'', k.forma_anterior, ''para'', k.forma_nova, ''motivo'', k.motivo, ''por'', k.usuario_nome, ''quando'', k.criado_em) order by k.id), ''[]''::jsonb) from public.tab_pagamento_correcao k where k.loja_id = $1 and k.pagamento_id = $2'
--       into v_correcoes using p_loja_id, r.origem_id;
--   end if;
--   return jsonb_build_object(
--     'referencia', r.referencia, 'tipo', r.tipo, 'quando', r.quando, 'mesa', r.mesa, 'cliente', r.cliente, 'valor', r.valor, 'formas', r.formas, 'operador', r.operador,
--     'caixa', public.app_pp_auditoria_nome_do_caixa(r.caixa_id), 'alertas', to_jsonb(r.alertas), 'situacao', r.situacao, 'mudou', r.mudou, 'validadoPor', r.validado_por, 'validadoEm', r.validado_em,
--     'proprio', public.app_pp_recebimento_proprio(p_loja_id, public.app_usuario_id(), r.usuario_id, r.tesouraria_por), 'gestao', public.app_pp_auditoria_gestao(p_loja_id),
--     'autorizacoes', coalesce(r.autorizacoes, '[]'::jsonb), 'fechadoEm', r.fechado_em_ref, 'parciais', to_jsonb(r.parciais_ref), 'vendaId', r.venda_id,
--     'estorno', case when r.estornado_em is not null then jsonb_build_object('quando', r.estornado_em, 'por', r.estornado_por,
--                  'motivo', (select e.motivo from public.tab_venda_estorno e where e.venda_id = r.venda_id)) end,
--     'correcoes', v_correcoes,
--     'tesouraria', case when c.id is not null then jsonb_build_object('aberto', c.status is distinct from 'fechado', 'fechadoEm', c.fechado_em, 'diferenca', c.diferenca,
--                     'conferido', c.tesouraria_status = 'conferido', 'conferidoEm', c.tesouraria_conferido_em, 'conferidoPor', (select u.nome from public.tab_usuarios u where u.id = c.tesouraria_conferido_por)) end,
--     'historico', coalesce((select jsonb_agg(jsonb_build_object('acao', a.acao, 'por', a.usuario_nome, 'quando', a.criado_em, 'observacao', a.observacao) order by a.id)
--                              from public.tab_recebimento_auditoria a where a.loja_id = p_loja_id and a.referencia = r.referencia), '[]'::jsonb),
--     'itens', case when r.tipo = 'venda' then coalesce((select jsonb_agg(jsonb_build_object('nome', i.produto_nome, 'quantidade', i.quantidade, 'total', i.total) order by i.id)
--                                                          from public.tab_venda_item i where i.venda_id = r.venda_id and i.loja_id = p_loja_id), '[]'::jsonb) else '[]'::jsonb end,
--     'venda', (select jsonb_build_object('subtotal', v.subtotal, 'desconto', coalesce(v.desconto_manual, 0) + coalesce(v.desconto_cupom, 0), 'acrescimo', v.acrescimo, 'taxa', v.taxa_servico, 'total', v.total)
--                 from public.tab_venda v where v.id = r.venda_id and r.tipo = 'venda'));
-- end;
-- $$;
-- revoke all on function public.app_auditoria_recebimento(bigint, text) from public, anon;
-- grant execute on function public.app_auditoria_recebimento(bigint, text) to authenticated;
-- create or replace function public.app_auditoria_validar(p_loja_id bigint, p_referencias text[], p_observacao text default null)
-- returns jsonb language plpgsql security definer set search_path = public as $$
-- declare
--   v_refs   text[] := (select array_agg(distinct x) from unnest(p_referencias) x where x is not null);
--   v_um     boolean;
--   v_eu     bigint := public.app_usuario_id();
--   v_feitos integer := 0;
--   r record;
-- begin
--   if p_loja_id is null or not coalesce(public.app_pp_financeiro_pode(p_loja_id), false) then raise exception 'forbidden'; end if;
--   if v_refs is null or cardinality(v_refs) > 2000 then raise exception 'auditoria_escolha_invalida'; end if;
--   v_um := cardinality(v_refs) = 1;
--   perform pg_advisory_xact_lock(hashtextextended('auditoria-recebimento:' || p_loja_id, 0));
--   for r in select x.* from public.app_pp_recebimentos(p_loja_id, null, null, v_refs) x order by x.quando loop
--     if v_um then
--       if r.situacao = 'aguarda' then raise exception 'auditoria_aguarda_tesouraria'; end if;
--       if r.situacao = 'validado' then raise exception 'auditoria_ja_validado'; end if;
--       if public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por) then raise exception 'auditoria_propria'; end if;
--       if cardinality(r.alertas) > 0 and length(regexp_replace(coalesce(p_observacao, ''), '[^[:alnum:]]', '', 'g')) < 5 then raise exception 'auditoria_observacao_obrigatoria'; end if;
--     elsif r.situacao <> 'validar' or cardinality(r.alertas) > 0 or public.app_pp_recebimento_proprio(p_loja_id, v_eu, r.usuario_id, r.tesouraria_por) then
--       continue;
--     end if;
--     perform public.app_pp_auditoria_gravar(p_loja_id, r.referencia, 'validado', r.marca, r.alertas, r.valor, p_observacao);
--     v_feitos := v_feitos + 1;
--   end loop;
--   if v_um and v_feitos = 0 then raise exception 'auditoria_recebimento_nao_encontrado'; end if;
--   return jsonb_build_object('validados', v_feitos, 'pulados', cardinality(v_refs) - v_feitos);
-- end;
-- $$;
-- revoke all on function public.app_auditoria_validar(bigint, text[], text) from public, anon;
-- grant execute on function public.app_auditoria_validar(bigint, text[], text) to authenticated;
-- drop function if exists public.app_auditoria_conferir(bigint, jsonb, text);
-- drop function if exists public.app_pp_auditoria_visto(text, text[], timestamptz);
-- drop function if exists public.app_pp_auditoria_diferenca(bigint);
-- notify pgrst, 'reload schema';
