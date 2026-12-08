-- ════════════════════════════════════════════════════════════
--  306 — Entrega: localização do entregador em tempo real (GPS do celular)
--
--  Requer a 292 (aplicativo do entregador). Roda primeiro no HOMOLOGAÇÃO.
--  NÃO grava em tab_pedidos: só na tabela nova tab_entregador_localizacao.
--
--  • app_entregador_localizacao_registrar(lat, lng, precisão, velocidade, direção)
--      O celular do entregador logado manda a posição (GPS) enquanto ele tem
--      pedido NA RUA (despachado e ainda sem o código do cliente). Sem entrega
--      em rota, nada é gravado (privacidade do entregador). No máximo 1 ponto
--      a cada 4 segundos; pontos com mais de 30 dias são apagados aos poucos.
--  • app_entregas_mapa(loja)
--      Gestor da loja (super admin escolhe a loja): cada entregador com entrega
--      na rua, a posição atual, o caminho feito desde a saída e as entregas na
--      ordem em que saíram (entregues e pendentes). A posição só aparece do
--      despacho até a última entrega ser confirmada.
--  • pub_entrega_localizacao(loja, telefone, pedido)
--      Cliente (sem login, pelo telefone do pedido, igual ao acompanhamento):
--      a posição atual do entregador SÓ entre a saída do pedido dele e a
--      confirmação com o código. Nunca o caminho nem outras entregas.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- begin;
-- drop function if exists public.pub_entrega_localizacao(bigint, text, text);
-- drop function if exists public.app_entregas_mapa(bigint);
-- drop function if exists public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real);
-- drop table if exists public.tab_entregador_localizacao;
-- notify pgrst, 'reload schema';
-- commit;

begin;

do $pre$
begin
  if to_regprocedure('public.app_entrega_confirmar(text, text)') is null then
    raise exception 'precheck 306: falta a migration 292 (aplicativo do entregador); nada foi alterado';
  end if;
  if to_regprocedure('public.app_limite_publico(text, bigint, text, integer, integer)') is null then
    raise exception 'precheck 306: falta app_limite_publico (proteção 216); nada foi alterado';
  end if;
end;
$pre$;

-- ── 1) Pontos de GPS ──
create table if not exists public.tab_entregador_localizacao (
  id             bigserial primary key,
  loja_id        bigint not null references public.tab_lojas(id) on delete cascade,
  entregador_id  bigint not null references public.tab_entregadores(id) on delete cascade,
  lat            double precision not null check (lat between -90 and 90),
  lng            double precision not null check (lng between -180 and 180),
  precisao_m     real check (precisao_m is null or precisao_m >= 0),
  velocidade_ms  real,
  direcao_graus  real,
  registrado_em  timestamptz not null default now()
);
create index if not exists tab_entregador_localizacao_entregador_em on public.tab_entregador_localizacao (entregador_id, registrado_em desc);
create index if not exists tab_entregador_localizacao_loja_em on public.tab_entregador_localizacao (loja_id, registrado_em desc);
alter table public.tab_entregador_localizacao enable row level security;
-- Sem política: ninguém lê nem grava direto; só pelas funções abaixo.
revoke all on table public.tab_entregador_localizacao from public, anon, authenticated;
comment on table public.tab_entregador_localizacao is
  'Posições de GPS do entregador durante as entregas (migration 306). Só via funções security definer.';

-- ── 2) Celular do entregador manda a posição ──
create or replace function public.app_entregador_localizacao_registrar(
  p_lat double precision, p_lng double precision,
  p_precisao real default null, p_velocidade real default null, p_direcao real default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email      text := public.app_caller_email();
  v_caller     public.tab_usuarios%rowtype;
  v_entregador public.tab_entregadores%rowtype;
  v_em_rota    integer;
  v_ultimo     timestamptz;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;
  select * into v_entregador from public.tab_entregadores e where e.usuario_id = v_caller.id and e.ativo limit 1;
  if not found then
    raise exception 'sem_cadastro_de_entregador';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180
     or (p_lat = 0 and p_lng = 0) then
    raise exception 'localizacao_invalida';
  end if;
  if p_precisao is not null and (p_precisao < 0 or p_precisao > 5000) then
    return jsonb_build_object('ok', false, 'codigo', 'precisao_baixa');
  end if;

  select count(*) into v_em_rota
    from public.tab_pedidos p
   where p.entregador_id = v_entregador.id
     and p.loja_id = v_entregador.loja_id
     and p.saiu_entrega_em > now() - interval '24 hours'
     and p.entregue_cliente_em is null
     and p.status not in ('cancelado', 'entregue');
  if v_em_rota = 0 then
    return jsonb_build_object('ok', false, 'codigo', 'sem_entrega_em_rota', 'emRota', 0);
  end if;

  select max(l.registrado_em) into v_ultimo from public.tab_entregador_localizacao l where l.entregador_id = v_entregador.id;
  if v_ultimo is not null and v_ultimo > now() - interval '4 seconds' then
    return jsonb_build_object('ok', true, 'codigo', 'ignorado_intervalo', 'emRota', v_em_rota);
  end if;

  insert into public.tab_entregador_localizacao (loja_id, entregador_id, lat, lng, precisao_m, velocidade_ms, direcao_graus)
  values (v_entregador.loja_id, v_entregador.id, p_lat, p_lng, p_precisao, p_velocidade, p_direcao);

  -- Limpeza aos poucos (≈1 a cada 200 pontos): histórico de 30 dias.
  if random() < 0.005 then
    delete from public.tab_entregador_localizacao where registrado_em < now() - interval '30 days';
  end if;

  return jsonb_build_object('ok', true, 'codigo', 'registrado', 'emRota', v_em_rota);
end;
$$;
revoke all on function public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real) from public, anon, authenticated;
grant execute on function public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real) to authenticated;
comment on function public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real) is
  'Entregador logado manda a posição de GPS enquanto tem entrega na rua (migration 306). Não grava em tab_pedidos.';

-- ── 3) Mapa do estabelecimento ──
create or replace function public.app_entregas_mapa(p_loja_id bigint default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email  text := public.app_caller_email();
  v_caller public.tab_usuarios%rowtype;
  v_loja   bigint;
begin
  if v_email is null or trim(v_email) = '' then
    raise exception 'not_authenticated';
  end if;
  select * into v_caller from public.tab_usuarios u where lower(trim(u.email)) = lower(trim(v_email)) limit 1;
  if not found or coalesce(v_caller.ativo, false) is not true then
    raise exception 'forbidden';
  end if;
  if not (coalesce(v_caller.super_admin, false)
          or lower(coalesce(v_caller.perfil, '')) in ('admin', 'administrador', 'admin geral', 'administrador geral', 'gestor', 'gerente')
          or 'admin' = any(coalesce(v_caller.ids_acesso, '{}'::text[]))) then
    raise exception 'forbidden';
  end if;
  v_loja := case when coalesce(v_caller.super_admin, false) then p_loja_id else v_caller.loja_id end;
  if v_loja is null then
    raise exception 'loja_obrigatoria';
  end if;

  return coalesce((
    with pendentes as (
      select p.entregador_id, min(p.saiu_entrega_em) as desde
        from public.tab_pedidos p
       where p.loja_id = v_loja
         and p.entregador_id is not null
         and p.saiu_entrega_em > now() - interval '24 hours'
         and p.entregue_cliente_em is null
         and p.status not in ('cancelado', 'entregue')
       group by p.entregador_id
    )
    select jsonb_agg(jsonb_build_object(
             'entregadorId', e.id, 'nome', e.nome, 'telefone', e.telefone, 'desde', pe.desde,
             'posicao', (select jsonb_build_object('lat', l.lat, 'lng', l.lng, 'precisao', l.precisao_m,
                                                   'velocidade', l.velocidade_ms, 'direcao', l.direcao_graus, 'em', l.registrado_em)
                           from public.tab_entregador_localizacao l
                          where l.entregador_id = e.id and l.registrado_em >= pe.desde
                          order by l.registrado_em desc limit 1),
             'rastro', coalesce((select jsonb_agg(jsonb_build_array(r.lat, r.lng) order by r.registrado_em)
                                   from (select l.lat, l.lng, l.registrado_em
                                           from public.tab_entregador_localizacao l
                                          where l.entregador_id = e.id and l.registrado_em >= pe.desde
                                          order by l.registrado_em desc limit 400) r), '[]'::jsonb),
             'entregas', coalesce((select jsonb_agg(jsonb_build_object(
                                     'id', p.id, 'numero', to_jsonb(p)->'numero', 'cliente', p.cliente,
                                     'endereco', (select en.endereco from public.tab_pedido_endereco en where en.pedido_id = p.id),
                                     'saiuEm', p.saiu_entrega_em, 'entregueEm', p.entregue_cliente_em, 'status', p.status)
                                     order by p.saiu_entrega_em, p.criado_em)
                                     from public.tab_pedidos p
                                    where p.loja_id = v_loja and p.entregador_id = e.id
                                      and p.saiu_entrega_em >= pe.desde
                                      and p.status <> 'cancelado'), '[]'::jsonb))
           order by e.nome)
      from pendentes pe
      join public.tab_entregadores e on e.id = pe.entregador_id and e.loja_id = v_loja
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.app_entregas_mapa(bigint) from public, anon, authenticated;
grant execute on function public.app_entregas_mapa(bigint) to authenticated;
comment on function public.app_entregas_mapa(bigint) is
  'Mapa das entregas na rua: posição atual, caminho desde a saída e ordem das entregas de cada entregador (migration 306). Só leitura.';

-- ── 4) Cliente acompanha o entregador ──
create or replace function public.pub_entrega_localizacao(p_loja_id bigint, p_telefone text, p_pedido_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_tel    text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_pedido public.tab_pedidos%rowtype;
  v_pos    record;
begin
  if p_loja_id is null or length(v_tel) < 10 or nullif(btrim(coalesce(p_pedido_id, '')), '') is null then
    return jsonb_build_object('ativo', false, 'motivo', 'dados_invalidos');
  end if;
  if not public.app_limite_publico('rastrear_entrega', p_loja_id, v_tel, 240, 10) then
    raise exception 'Muitas tentativas. Aguarde alguns minutos.' using errcode = 'PT429';
  end if;

  select * into v_pedido from public.tab_pedidos p
   where p.id = p_pedido_id and p.loja_id = p_loja_id and p.cliente_telefone = v_tel;
  if not found then
    return jsonb_build_object('ativo', false, 'motivo', 'pedido_nao_encontrado');
  end if;
  if v_pedido.saiu_entrega_em is null then
    return jsonb_build_object('ativo', false, 'motivo', 'ainda_nao_saiu');
  end if;
  if v_pedido.entregue_cliente_em is not null or v_pedido.status in ('cancelado', 'entregue')
     or v_pedido.saiu_entrega_em < now() - interval '24 hours' then
    return jsonb_build_object('ativo', false, 'motivo', 'entrega_encerrada');
  end if;

  select l.lat, l.lng, l.precisao_m, l.registrado_em into v_pos
    from public.tab_entregador_localizacao l
   where l.entregador_id = v_pedido.entregador_id and l.registrado_em >= v_pedido.saiu_entrega_em
   order by l.registrado_em desc limit 1;

  return jsonb_build_object(
    'ativo', true,
    'entregadorNome', v_pedido.entregador_nome,
    'saiuEm', v_pedido.saiu_entrega_em,
    'posicao', case when v_pos.lat is null then null
                    else jsonb_build_object('lat', v_pos.lat, 'lng', v_pos.lng, 'precisao', v_pos.precisao_m, 'em', v_pos.registrado_em) end);
end;
$$;
revoke all on function public.pub_entrega_localizacao(bigint, text, text) from public;
grant execute on function public.pub_entrega_localizacao(bigint, text, text) to anon, authenticated;
comment on function public.pub_entrega_localizacao(bigint, text, text) is
  'Cliente vê onde está o entregador, só entre a saída do pedido e a confirmação com o código (migration 306).';

notify pgrst, 'reload schema';

commit;

-- Conferência (não altera nada). Esperado: true | true | false | false | true
select
  to_regclass('public.tab_entregador_localizacao') is not null as tabela_criada,
  has_function_privilege('authenticated', 'public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real)', 'execute') as entregador_pode_registrar,
  has_function_privilege('anon', 'public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real)', 'execute') as anonimo_pode_registrar,
  has_function_privilege('anon', 'public.app_entregas_mapa(bigint)', 'execute') as anonimo_ve_mapa,
  has_function_privilege('anon', 'public.pub_entrega_localizacao(bigint, text, text)', 'execute') as cliente_ve_posicao;
