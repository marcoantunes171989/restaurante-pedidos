-- ════════════════════════════════════════════════════════════
--  331 — CRM: funil de vendas (quadro de oportunidades)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    Tabelas, sempre separadas por loja:
--      tab_crm_funil        — funis da loja
--      tab_crm_etapa        — etapas (cor, chance de ganho, alerta de parado)
--      tab_crm_oportunidade — negócio em andamento, com valor e situação
--      tab_crm_motivo_perda — por que o negócio foi perdido
--    Funções app_crm_funil_* / app_crm_oportunidade_* / app_crm_motivo_salvar.
--
--  SEGURANÇA
--    • O navegador não lê nem grava nas tabelas: tudo passa pelas funções,
--      que só aceitam o gestor da loja (app_pp_gestor_da_loja).
--    • Funil, etapa e motivo informados são conferidos contra a mesma loja.
--    • Trava de manutenção (aaa_maintenance_guard_*) nas quatro tabelas, o que
--      também as cobre no write fence sem alterar o manifesto.
--
--  Depende da 222 (app_pp_gestor_da_loja). A trava de manutenção (144) é usada
--  onde existir.
--  Idempotente.
--
--  Rollback:
--    drop function if exists public.app_crm_funil_quadro(bigint, bigint);
--    drop function if exists public.app_crm_funil_iniciar(bigint);
--    drop function if exists public.app_crm_funil_salvar(bigint, jsonb);
--    drop function if exists public.app_crm_funil_excluir(bigint, bigint);
--    drop function if exists public.app_crm_oportunidade_salvar(bigint, jsonb);
--    drop function if exists public.app_crm_oportunidade_mover(bigint, bigint, bigint);
--    drop function if exists public.app_crm_oportunidade_fechar(bigint, bigint, text, bigint, text);
--    drop function if exists public.app_crm_oportunidade_excluir(bigint, bigint);
--    drop function if exists public.app_crm_motivo_salvar(bigint, bigint, text, boolean);
--    drop function if exists public.app_crm_exigir_gestor(bigint);
--    drop table if exists public.tab_crm_oportunidade;
--    drop table if exists public.tab_crm_motivo_perda;
--    drop table if exists public.tab_crm_etapa;
--    drop table if exists public.tab_crm_funil;
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 331: rode a migration 222 antes (app_pp_gestor_da_loja).';
  end if;
end $$;

-- ── 1) tabelas ───────────────────────────────────────────────
create table if not exists public.tab_crm_funil (
  id         bigint generated always as identity primary key,
  loja_id    bigint      not null references public.tab_lojas(id) on delete cascade,
  nome       text        not null check (length(btrim(nome)) between 1 and 60),
  criado_em  timestamptz not null default now()
);
create index if not exists idx_crm_funil_loja on public.tab_crm_funil (loja_id);

create table if not exists public.tab_crm_etapa (
  id            bigint generated always as identity primary key,
  loja_id       bigint not null references public.tab_lojas(id) on delete cascade,
  funil_id      bigint not null references public.tab_crm_funil(id) on delete cascade,
  nome          text   not null check (length(btrim(nome)) between 1 and 60),
  cor           text   not null default '#012E46' check (cor ~ '^#[0-9A-Fa-f]{6}$'),
  probabilidade int    not null default 0 check (probabilidade between 0 and 100),
  dias_alerta   int    not null default 0 check (dias_alerta between 0 and 365),
  ordem         int    not null default 0
);
create index if not exists idx_crm_etapa_funil on public.tab_crm_etapa (funil_id, ordem);

create table if not exists public.tab_crm_motivo_perda (
  id      bigint generated always as identity primary key,
  loja_id bigint  not null references public.tab_lojas(id) on delete cascade,
  nome    text    not null check (length(btrim(nome)) between 1 and 80),
  ativo   boolean not null default true
);
create index if not exists idx_crm_motivo_loja on public.tab_crm_motivo_perda (loja_id);

create table if not exists public.tab_crm_oportunidade (
  id              bigint generated always as identity primary key,
  loja_id         bigint        not null references public.tab_lojas(id) on delete cascade,
  funil_id        bigint        not null references public.tab_crm_funil(id),
  etapa_id        bigint        not null references public.tab_crm_etapa(id),
  titulo          text          not null check (length(btrim(titulo)) between 1 and 120),
  contato_nome    text,
  telefone        text,
  valor           numeric(12,2) not null default 0 check (valor >= 0),
  origem          text,
  responsavel     text,
  observacao      text,
  previsao_em     date,
  status          text          not null default 'aberta' check (status in ('aberta', 'ganha', 'perdida')),
  motivo_perda_id bigint        references public.tab_crm_motivo_perda(id) on delete set null,
  motivo_detalhe  text,
  etapa_desde     timestamptz   not null default now(),
  fechado_em      timestamptz,
  criado_em       timestamptz   not null default now(),
  atualizado_em   timestamptz   not null default now()
);
create index if not exists idx_crm_oportunidade_funil on public.tab_crm_oportunidade (loja_id, funil_id, status);
create index if not exists idx_crm_oportunidade_etapa on public.tab_crm_oportunidade (etapa_id);

do $$
declare t text;
begin
  foreach t in array array['tab_crm_funil', 'tab_crm_etapa', 'tab_crm_motivo_perda', 'tab_crm_oportunidade'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Escritas uma a uma: o teste do write fence lê o texto do script.
do $trava$
begin
  -- A produção não tem a trava de manutenção (cadeia 139-171, só HML).
  if to_regprocedure('public.app_maintenance_business_write_trigger()') is not null then
    drop trigger if exists aaa_maintenance_guard_tab_crm_funil on public.tab_crm_funil;
    create trigger aaa_maintenance_guard_tab_crm_funil
      before insert or update or delete on public.tab_crm_funil
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_crm_etapa on public.tab_crm_etapa;
    create trigger aaa_maintenance_guard_tab_crm_etapa
      before insert or update or delete on public.tab_crm_etapa
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_crm_motivo_perda on public.tab_crm_motivo_perda;
    create trigger aaa_maintenance_guard_tab_crm_motivo_perda
      before insert or update or delete on public.tab_crm_motivo_perda
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_crm_oportunidade on public.tab_crm_oportunidade;
    create trigger aaa_maintenance_guard_tab_crm_oportunidade
      before insert or update or delete on public.tab_crm_oportunidade
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $trava$;

-- ── 2) funções ───────────────────────────────────────────────
create or replace function public.app_crm_exigir_gestor(p_loja_id bigint)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_loja_id is null or not public.app_pp_gestor_da_loja(p_loja_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

-- Leitura do quadro: funis, motivos e as oportunidades do funil escolhido
-- (abertas + fechadas nos últimos 90 dias).
create or replace function public.app_crm_funil_quadro(p_loja_id bigint, p_funil_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_funil bigint;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  select id into v_funil from public.tab_crm_funil
   where loja_id = p_loja_id and (p_funil_id is null or id = p_funil_id)
   order by id limit 1;
  if v_funil is null then
    select id into v_funil from public.tab_crm_funil where loja_id = p_loja_id order by id limit 1;
  end if;

  return jsonb_build_object(
    'funil_id', v_funil,
    'funis', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', f.id, 'nome', f.nome,
                  'etapas', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'cor', e.cor,
                                        'probabilidade', e.probabilidade, 'dias_alerta', e.dias_alerta) order by e.ordem, e.id)
                                        from public.tab_crm_etapa e where e.funil_id = f.id and e.loja_id = p_loja_id), '[]'::jsonb)
                ) order by f.id) from public.tab_crm_funil f where f.loja_id = p_loja_id), '[]'::jsonb),
    'motivos', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'ativo', m.ativo) order by m.id)
                           from public.tab_crm_motivo_perda m where m.loja_id = p_loja_id), '[]'::jsonb),
    'oportunidades', coalesce((select jsonb_agg(to_jsonb(o) order by o.etapa_desde)
                           from (select * from public.tab_crm_oportunidade x
                                  where x.loja_id = p_loja_id and x.funil_id = v_funil
                                    and (x.status = 'aberta' or x.fechado_em > now() - interval '90 days')
                                  order by (x.status = 'aberta') desc, x.atualizado_em desc limit 1000) o), '[]'::jsonb));
end $$;

-- Primeiro acesso: cria o funil "Vendas" e os motivos de perda mais comuns.
create or replace function public.app_crm_funil_iniciar(p_loja_id bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_funil bigint;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  perform pg_advisory_xact_lock(hashtext('crm_funil_iniciar'), p_loja_id::int);
  select id into v_funil from public.tab_crm_funil where loja_id = p_loja_id order by id limit 1;
  if v_funil is not null then return v_funil; end if;

  insert into public.tab_crm_funil (loja_id, nome) values (p_loja_id, 'Vendas') returning id into v_funil;
  insert into public.tab_crm_etapa (loja_id, funil_id, nome, cor, probabilidade, dias_alerta, ordem) values
    (p_loja_id, v_funil, 'Novo contato',     '#012E46', 10, 1, 1),
    (p_loja_id, v_funil, 'Em conversa',      '#3B5B7A', 30, 3, 2),
    (p_loja_id, v_funil, 'Orçamento enviado','#F38525', 50, 3, 3),
    (p_loja_id, v_funil, 'Negociação',       '#7A3B69', 75, 5, 4),
    (p_loja_id, v_funil, 'Fechamento',       '#5E8C31', 90, 5, 5);
  if not exists (select 1 from public.tab_crm_motivo_perda where loja_id = p_loja_id) then
    insert into public.tab_crm_motivo_perda (loja_id, nome)
    select p_loja_id, m from unnest(array['Preço', 'Prazo de entrega', 'Fechou com outro', 'Desistiu', 'Não respondeu', 'Só queria informação']) m;
  end if;
  return v_funil;
end $$;

-- Cria ou altera um funil e suas etapas, na ordem enviada.
-- Etapa com oportunidade (mesmo fechada) não pode ser removida.
create or replace function public.app_crm_funil_salvar(p_loja_id bigint, p_funil jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_funil bigint := nullif(p_funil->>'id', '')::bigint;
  v_nome  text   := btrim(coalesce(p_funil->>'nome', ''));
  v_etapa jsonb;
  v_id    bigint;
  v_ids   bigint[] := '{}';
  v_ordem int := 0;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if length(v_nome) not between 1 and 60 then raise exception 'Informe o nome do funil (até 60 letras).'; end if;
  if jsonb_typeof(p_funil->'etapas') is distinct from 'array' or jsonb_array_length(p_funil->'etapas') not between 1 and 12 then
    raise exception 'O funil precisa ter de 1 a 12 etapas.';
  end if;

  if v_funil is null then
    if (select count(*) from public.tab_crm_funil where loja_id = p_loja_id) >= 10 then
      raise exception 'Limite de 10 funis por loja.';
    end if;
    insert into public.tab_crm_funil (loja_id, nome) values (p_loja_id, v_nome) returning id into v_funil;
  else
    update public.tab_crm_funil set nome = v_nome where id = v_funil and loja_id = p_loja_id;
    if not found then raise exception 'Funil não encontrado.'; end if;
  end if;

  for v_etapa in select value from jsonb_array_elements(p_funil->'etapas') loop
    v_ordem := v_ordem + 1;
    v_id := nullif(v_etapa->>'id', '')::bigint;
    if length(btrim(coalesce(v_etapa->>'nome', ''))) not between 1 and 60 then raise exception 'Toda etapa precisa de um nome.'; end if;
    if v_id is null then
      insert into public.tab_crm_etapa (loja_id, funil_id, nome, cor, probabilidade, dias_alerta, ordem)
      values (p_loja_id, v_funil, btrim(v_etapa->>'nome'), coalesce(v_etapa->>'cor', '#012E46'),
              least(greatest(coalesce((v_etapa->>'probabilidade')::int, 0), 0), 100),
              least(greatest(coalesce((v_etapa->>'dias_alerta')::int, 0), 0), 365), v_ordem)
      returning id into v_id;
    else
      update public.tab_crm_etapa
         set nome = btrim(v_etapa->>'nome'), cor = coalesce(v_etapa->>'cor', '#012E46'),
             probabilidade = least(greatest(coalesce((v_etapa->>'probabilidade')::int, 0), 0), 100),
             dias_alerta = least(greatest(coalesce((v_etapa->>'dias_alerta')::int, 0), 0), 365), ordem = v_ordem
       where id = v_id and funil_id = v_funil and loja_id = p_loja_id;
      if not found then raise exception 'Etapa não encontrada.'; end if;
    end if;
    v_ids := v_ids || v_id;
  end loop;

  if exists (select 1 from public.tab_crm_oportunidade o
              where o.loja_id = p_loja_id and o.funil_id = v_funil and not (o.etapa_id = any (v_ids))) then
    raise exception 'Há oportunidades em uma etapa removida. Mova-as antes de excluir a etapa.';
  end if;
  delete from public.tab_crm_etapa where funil_id = v_funil and loja_id = p_loja_id and not (id = any (v_ids));
  return v_funil;
end $$;

create or replace function public.app_crm_funil_excluir(p_loja_id bigint, p_funil_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if exists (select 1 from public.tab_crm_oportunidade where loja_id = p_loja_id and funil_id = p_funil_id) then
    raise exception 'Este funil tem oportunidades e não pode ser excluído.';
  end if;
  if (select count(*) from public.tab_crm_funil where loja_id = p_loja_id) <= 1 then
    raise exception 'A loja precisa de pelo menos um funil.';
  end if;
  delete from public.tab_crm_funil where id = p_funil_id and loja_id = p_loja_id;
  if not found then raise exception 'Funil não encontrado.'; end if;
end $$;

create or replace function public.app_crm_oportunidade_salvar(p_loja_id bigint, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id    bigint := nullif(p_dados->>'id', '')::bigint;
  v_etapa bigint := nullif(p_dados->>'etapa_id', '')::bigint;
  v_funil bigint;
  v_tit   text := btrim(coalesce(p_dados->>'titulo', ''));
  v_res   public.tab_crm_oportunidade%rowtype;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if length(v_tit) not between 1 and 120 then raise exception 'Informe o título (até 120 letras).'; end if;
  select funil_id into v_funil from public.tab_crm_etapa where id = v_etapa and loja_id = p_loja_id;
  if v_funil is null then raise exception 'Etapa não encontrada.'; end if;

  if v_id is null then
    insert into public.tab_crm_oportunidade (loja_id, funil_id, etapa_id, titulo, contato_nome, telefone, valor, origem, responsavel, observacao, previsao_em)
    values (p_loja_id, v_funil, v_etapa, v_tit,
            nullif(left(btrim(coalesce(p_dados->>'contato_nome', '')), 120), ''),
            nullif(left(regexp_replace(coalesce(p_dados->>'telefone', ''), '\D', '', 'g'), 13), ''),
            coalesce(nullif(p_dados->>'valor', '')::numeric, 0),
            nullif(left(p_dados->>'origem', 40), ''),
            nullif(left(btrim(coalesce(p_dados->>'responsavel', '')), 80), ''),
            nullif(left(btrim(coalesce(p_dados->>'observacao', '')), 2000), ''),
            nullif(p_dados->>'previsao_em', '')::date)
    returning * into v_res;
  else
    update public.tab_crm_oportunidade o
       set funil_id = v_funil, etapa_id = v_etapa, titulo = v_tit,
           contato_nome = nullif(left(btrim(coalesce(p_dados->>'contato_nome', '')), 120), ''),
           telefone = nullif(left(regexp_replace(coalesce(p_dados->>'telefone', ''), '\D', '', 'g'), 13), ''),
           valor = coalesce(nullif(p_dados->>'valor', '')::numeric, 0),
           origem = nullif(left(p_dados->>'origem', 40), ''),
           responsavel = nullif(left(btrim(coalesce(p_dados->>'responsavel', '')), 80), ''),
           observacao = nullif(left(btrim(coalesce(p_dados->>'observacao', '')), 2000), ''),
           previsao_em = nullif(p_dados->>'previsao_em', '')::date,
           etapa_desde = case when o.etapa_id = v_etapa then o.etapa_desde else now() end,
           atualizado_em = now()
     where o.id = v_id and o.loja_id = p_loja_id
    returning * into v_res;
    if v_res.id is null then raise exception 'Oportunidade não encontrada.'; end if;
  end if;
  return to_jsonb(v_res);
end $$;

create or replace function public.app_crm_oportunidade_mover(p_loja_id bigint, p_id bigint, p_etapa_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res public.tab_crm_oportunidade%rowtype; v_funil bigint;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  select funil_id into v_funil from public.tab_crm_etapa where id = p_etapa_id and loja_id = p_loja_id;
  if v_funil is null then raise exception 'Etapa não encontrada.'; end if;
  update public.tab_crm_oportunidade
     set etapa_id = p_etapa_id, funil_id = v_funil, etapa_desde = now(), atualizado_em = now()
   where id = p_id and loja_id = p_loja_id and status = 'aberta' and etapa_id <> p_etapa_id
  returning * into v_res;
  if v_res.id is null then
    select * into v_res from public.tab_crm_oportunidade where id = p_id and loja_id = p_loja_id;
    if v_res.id is null then raise exception 'Oportunidade não encontrada.'; end if;
    if v_res.status <> 'aberta' then raise exception 'Reabra a oportunidade antes de mover.'; end if;
  end if;
  return to_jsonb(v_res);
end $$;

-- Ganhar, perder (com motivo) ou reabrir.
create or replace function public.app_crm_oportunidade_fechar(p_loja_id bigint, p_id bigint, p_status text, p_motivo_id bigint default null, p_detalhe text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res public.tab_crm_oportunidade%rowtype;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if p_status is null or p_status not in ('aberta', 'ganha', 'perdida') then raise exception 'Situação inválida.'; end if;
  if p_status = 'perdida' and not exists (select 1 from public.tab_crm_motivo_perda where id = p_motivo_id and loja_id = p_loja_id) then
    raise exception 'Escolha o motivo da perda.';
  end if;
  update public.tab_crm_oportunidade
     set status = p_status,
         motivo_perda_id = case when p_status = 'perdida' then p_motivo_id end,
         motivo_detalhe = case when p_status = 'perdida' then nullif(left(btrim(coalesce(p_detalhe, '')), 500), '') end,
         fechado_em = case when p_status = 'aberta' then null else now() end,
         etapa_desde = case when p_status = 'aberta' then now() else etapa_desde end,
         atualizado_em = now()
   where id = p_id and loja_id = p_loja_id
  returning * into v_res;
  if v_res.id is null then raise exception 'Oportunidade não encontrada.'; end if;
  return to_jsonb(v_res);
end $$;

create or replace function public.app_crm_oportunidade_excluir(p_loja_id bigint, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  delete from public.tab_crm_oportunidade where id = p_id and loja_id = p_loja_id;
  if not found then raise exception 'Oportunidade não encontrada.'; end if;
end $$;

-- Motivo de perda: cria (p_id nulo), renomeia ou desativa.
create or replace function public.app_crm_motivo_salvar(p_loja_id bigint, p_id bigint, p_nome text, p_ativo boolean default true)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint := p_id; v_nome text := btrim(coalesce(p_nome, ''));
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if length(v_nome) not between 1 and 80 then raise exception 'Informe o motivo (até 80 letras).'; end if;
  if v_id is null then
    insert into public.tab_crm_motivo_perda (loja_id, nome, ativo) values (p_loja_id, v_nome, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.tab_crm_motivo_perda set nome = v_nome, ativo = coalesce(p_ativo, true) where id = v_id and loja_id = p_loja_id;
    if not found then raise exception 'Motivo não encontrado.'; end if;
  end if;
  return v_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'app_crm_exigir_gestor(bigint)', 'app_crm_funil_quadro(bigint, bigint)', 'app_crm_funil_iniciar(bigint)',
    'app_crm_funil_salvar(bigint, jsonb)', 'app_crm_funil_excluir(bigint, bigint)', 'app_crm_oportunidade_salvar(bigint, jsonb)',
    'app_crm_oportunidade_mover(bigint, bigint, bigint)', 'app_crm_oportunidade_fechar(bigint, bigint, text, bigint, text)',
    'app_crm_oportunidade_excluir(bigint, bigint)', 'app_crm_motivo_salvar(bigint, bigint, text, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  if has_table_privilege('authenticated', 'public.tab_crm_oportunidade', 'select') then
    raise exception 'validação 331: authenticated NÃO deveria acessar tab_crm_oportunidade direto.';
  end if;
end $$;

notify pgrst, 'reload schema';
