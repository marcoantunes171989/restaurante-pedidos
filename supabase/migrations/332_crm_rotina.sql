-- ════════════════════════════════════════════════════════════
--  332 — CRM: rotina do funil (tarefas, histórico e tarefas automáticas)
--
--  Escopo-release: prod
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--      tab_crm_atividade — tarefa de retorno de uma oportunidade, com data
--      tab_crm_historico — o que aconteceu (criada, mudou de etapa, ganha,
--                          perdida, reaberta, anotação, tarefa concluída)
--      tab_crm_automacao — por etapa: "ao entrar aqui, criar esta tarefa"
--    O histórico e a tarefa automática são feitos por trigger na
--    oportunidade, então valem para qualquer caminho que a altere.
--    Nada é enviado ao cliente: a automação só cria tarefa para a equipe.
--
--  SEGURANÇA
--    Igual à 331: sem acesso direto do navegador; só o gestor da loja, pelas
--    funções; trava de manutenção nas três tabelas.
--
--  Depende da 331. Idempotente.
--
--  Rollback:
--    drop trigger if exists trg_crm_rotina on public.tab_crm_oportunidade;
--    drop function if exists public.app_crm_rotina_trigger();
--    drop function if exists public.app_crm_rotina(bigint, bigint);
--    drop function if exists public.app_crm_pendencias(bigint);
--    drop function if exists public.app_crm_historico(bigint, bigint, text);
--    drop function if exists public.app_crm_nota_salvar(bigint, bigint, text);
--    drop function if exists public.app_crm_atividade_salvar(bigint, jsonb);
--    drop function if exists public.app_crm_atividade_concluir(bigint, bigint, boolean);
--    drop function if exists public.app_crm_atividade_excluir(bigint, bigint);
--    drop function if exists public.app_crm_automacao_salvar(bigint, bigint, text, text, integer);
--    drop table if exists public.tab_crm_automacao;
--    drop table if exists public.tab_crm_historico;
--    drop table if exists public.tab_crm_atividade;
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_crm_oportunidade') is null then
    raise exception 'precheck 332: rode a migration 331 antes.';
  end if;
  if to_regprocedure('public.app_caller_email()') is null then
    raise exception 'precheck 332: falta app_caller_email().';
  end if;
end $$;

-- ── 1) tabelas ───────────────────────────────────────────────
create table if not exists public.tab_crm_atividade (
  id              bigint generated always as identity primary key,
  loja_id         bigint      not null references public.tab_lojas(id) on delete cascade,
  oportunidade_id bigint      not null references public.tab_crm_oportunidade(id) on delete cascade,
  tipo            text        not null default 'lembrete' check (tipo in ('ligacao', 'whatsapp', 'reuniao', 'lembrete', 'interna')),
  titulo          text        not null check (length(btrim(titulo)) between 1 and 120),
  para            date        not null,
  responsavel     text,
  automatica      boolean     not null default false,
  feita_em        timestamptz,
  criado_em       timestamptz not null default now()
);
create index if not exists idx_crm_atividade_pendente on public.tab_crm_atividade (loja_id, para) where feita_em is null;
create index if not exists idx_crm_atividade_oportunidade on public.tab_crm_atividade (oportunidade_id);

create table if not exists public.tab_crm_historico (
  id              bigint generated always as identity primary key,
  loja_id         bigint      not null references public.tab_lojas(id) on delete cascade,
  oportunidade_id bigint      not null references public.tab_crm_oportunidade(id) on delete cascade,
  tipo            text        not null check (tipo in ('criada', 'etapa', 'ganha', 'perdida', 'reaberta', 'nota', 'tarefa')),
  texto           text        not null,
  autor           text,
  criado_em       timestamptz not null default now()
);
create index if not exists idx_crm_historico_oportunidade on public.tab_crm_historico (loja_id, oportunidade_id, criado_em desc);

create table if not exists public.tab_crm_automacao (
  etapa_id bigint primary key references public.tab_crm_etapa(id) on delete cascade,
  loja_id  bigint not null references public.tab_lojas(id) on delete cascade,
  tipo     text   not null default 'lembrete' check (tipo in ('ligacao', 'whatsapp', 'reuniao', 'lembrete', 'interna')),
  titulo   text   not null check (length(btrim(titulo)) between 1 and 120),
  dias     int    not null default 0 check (dias between 0 and 365)
);

do $$
declare t text;
begin
  foreach t in array array['tab_crm_atividade', 'tab_crm_historico', 'tab_crm_automacao'] loop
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
    drop trigger if exists aaa_maintenance_guard_tab_crm_atividade on public.tab_crm_atividade;
    create trigger aaa_maintenance_guard_tab_crm_atividade
      before insert or update or delete on public.tab_crm_atividade
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_crm_historico on public.tab_crm_historico;
    create trigger aaa_maintenance_guard_tab_crm_historico
      before insert or update or delete on public.tab_crm_historico
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_crm_automacao on public.tab_crm_automacao;
    create trigger aaa_maintenance_guard_tab_crm_automacao
      before insert or update or delete on public.tab_crm_automacao
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $trava$;

-- ── 2) histórico e tarefa automática ─────────────────────────
create or replace function public.app_crm_rotina_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_autor  text := public.app_caller_email();
  v_etapa  text;
  v_antes  text;
  v_motivo text;
  v_entrou boolean := tg_op = 'INSERT';
  a        public.tab_crm_automacao%rowtype;
begin
  select nome into v_etapa from public.tab_crm_etapa where id = new.etapa_id;
  if tg_op = 'INSERT' then
    insert into public.tab_crm_historico (loja_id, oportunidade_id, tipo, texto, autor)
    values (new.loja_id, new.id, 'criada', 'Criada em "' || v_etapa || '"', v_autor);
  else
    if new.etapa_id is distinct from old.etapa_id then
      v_entrou := true;
      select nome into v_antes from public.tab_crm_etapa where id = old.etapa_id;
      insert into public.tab_crm_historico (loja_id, oportunidade_id, tipo, texto, autor)
      values (new.loja_id, new.id, 'etapa', 'De "' || coalesce(v_antes, '—') || '" para "' || v_etapa || '"', v_autor);
    end if;
    if new.status is distinct from old.status then
      select nome into v_motivo from public.tab_crm_motivo_perda where id = new.motivo_perda_id;
      insert into public.tab_crm_historico (loja_id, oportunidade_id, tipo, texto, autor)
      values (new.loja_id, new.id,
              case new.status when 'ganha' then 'ganha' when 'perdida' then 'perdida' else 'reaberta' end,
              case new.status
                when 'ganha' then 'Marcada como ganha'
                when 'perdida' then 'Perdida: ' || coalesce(v_motivo, 'sem motivo') || coalesce(' — ' || new.motivo_detalhe, '')
                else 'Reaberta' end,
              v_autor);
    end if;
  end if;

  if v_entrou and new.status = 'aberta' then
    select * into a from public.tab_crm_automacao where etapa_id = new.etapa_id and loja_id = new.loja_id;
    if found and not exists (select 1 from public.tab_crm_atividade x
                              where x.oportunidade_id = new.id and x.feita_em is null and x.titulo = a.titulo) then
      insert into public.tab_crm_atividade (loja_id, oportunidade_id, tipo, titulo, para, responsavel, automatica)
      values (new.loja_id, new.id, a.tipo, a.titulo, (now() at time zone 'America/Sao_Paulo')::date + a.dias, new.responsavel, true);
    end if;
  end if;
  return null;
end $$;

revoke all on function public.app_crm_rotina_trigger() from public, anon, authenticated;

drop trigger if exists trg_crm_rotina on public.tab_crm_oportunidade;
create trigger trg_crm_rotina
  after insert or update of etapa_id, status on public.tab_crm_oportunidade
  for each row execute function public.app_crm_rotina_trigger();

-- ── 3) funções ───────────────────────────────────────────────
-- Tarefas do funil (pendentes + feitas nos últimos 30 dias) e as automações.
create or replace function public.app_crm_rotina(p_loja_id bigint, p_funil_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  return jsonb_build_object(
    'atividades', coalesce((select jsonb_agg(to_jsonb(x) order by x.para, x.id) from (
        select a.id, a.oportunidade_id, a.tipo, a.titulo, a.para, a.responsavel, a.automatica, a.feita_em
          from public.tab_crm_atividade a
          join public.tab_crm_oportunidade o on o.id = a.oportunidade_id and o.loja_id = p_loja_id
         where a.loja_id = p_loja_id and o.funil_id = p_funil_id
           and (a.feita_em is null or a.feita_em > now() - interval '30 days')
         order by (a.feita_em is null) desc, a.para limit 1000) x), '[]'::jsonb),
    'automacoes', coalesce((select jsonb_agg(jsonb_build_object('etapa_id', m.etapa_id, 'tipo', m.tipo, 'titulo', m.titulo, 'dias', m.dias))
                              from public.tab_crm_automacao m where m.loja_id = p_loja_id), '[]'::jsonb));
end $$;

-- Aviso: tarefas vencidas ou para hoje, só de oportunidades em aberto.
create or replace function public.app_crm_pendencias(p_loja_id bigint)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  return (select count(*)::int from public.tab_crm_atividade a
            join public.tab_crm_oportunidade o on o.id = a.oportunidade_id and o.loja_id = p_loja_id and o.status = 'aberta'
           where a.loja_id = p_loja_id and a.feita_em is null and a.para <= (now() at time zone 'America/Sao_Paulo')::date);
end $$;

-- Histórico de uma oportunidade, ou de todas as de um telefone (ficha do contato).
create or replace function public.app_crm_historico(p_loja_id bigint, p_oportunidade_id bigint default null, p_telefone text default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_tel text := right(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), 11);
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.criado_em desc, x.id desc) from (
      select h.id, h.tipo, h.texto, h.autor, h.criado_em, o.titulo as oportunidade
        from public.tab_crm_historico h
        join public.tab_crm_oportunidade o on o.id = h.oportunidade_id and o.loja_id = p_loja_id
       where h.loja_id = p_loja_id
         and ((p_oportunidade_id is not null and o.id = p_oportunidade_id)
           or (p_oportunidade_id is null and length(v_tel) >= 10 and right(o.telefone, 11) = v_tel))
       order by h.criado_em desc, h.id desc limit 100) x), '[]'::jsonb);
end $$;

create or replace function public.app_crm_nota_salvar(p_loja_id bigint, p_oportunidade_id bigint, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
declare v_texto text := left(btrim(coalesce(p_texto, '')), 1000);
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if v_texto = '' then raise exception 'Escreva a anotação.'; end if;
  if not exists (select 1 from public.tab_crm_oportunidade where id = p_oportunidade_id and loja_id = p_loja_id) then
    raise exception 'Oportunidade não encontrada.';
  end if;
  insert into public.tab_crm_historico (loja_id, oportunidade_id, tipo, texto, autor)
  values (p_loja_id, p_oportunidade_id, 'nota', v_texto, public.app_caller_email());
end $$;

create or replace function public.app_crm_atividade_salvar(p_loja_id bigint, p_dados jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id   bigint := nullif(p_dados->>'id', '')::bigint;
  v_op   bigint := nullif(p_dados->>'oportunidade_id', '')::bigint;
  v_tit  text := btrim(coalesce(p_dados->>'titulo', ''));
  v_para date := nullif(p_dados->>'para', '')::date;
  v_tipo text := coalesce(nullif(p_dados->>'tipo', ''), 'lembrete');
  v_resp text := nullif(left(btrim(coalesce(p_dados->>'responsavel', '')), 80), '');
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if length(v_tit) not between 1 and 120 then raise exception 'Informe o que fazer (até 120 letras).'; end if;
  if v_para is null then raise exception 'Informe a data da tarefa.'; end if;
  if v_id is null then
    if not exists (select 1 from public.tab_crm_oportunidade where id = v_op and loja_id = p_loja_id) then
      raise exception 'Oportunidade não encontrada.';
    end if;
    insert into public.tab_crm_atividade (loja_id, oportunidade_id, tipo, titulo, para, responsavel)
    values (p_loja_id, v_op, v_tipo, v_tit, v_para, v_resp) returning id into v_id;
  else
    update public.tab_crm_atividade set tipo = v_tipo, titulo = v_tit, para = v_para, responsavel = v_resp
     where id = v_id and loja_id = p_loja_id;
    if not found then raise exception 'Tarefa não encontrada.'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.app_crm_atividade_concluir(p_loja_id bigint, p_id bigint, p_feita boolean default true)
returns void language plpgsql security definer set search_path = public as $$
declare v public.tab_crm_atividade%rowtype;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  select * into v from public.tab_crm_atividade where id = p_id and loja_id = p_loja_id for update;
  if not found then raise exception 'Tarefa não encontrada.'; end if;
  if coalesce(p_feita, true) = (v.feita_em is not null) then return; end if;
  update public.tab_crm_atividade set feita_em = case when coalesce(p_feita, true) then now() end where id = p_id;
  if coalesce(p_feita, true) then
    insert into public.tab_crm_historico (loja_id, oportunidade_id, tipo, texto, autor)
    values (p_loja_id, v.oportunidade_id, 'tarefa', 'Tarefa feita: ' || v.titulo, public.app_caller_email());
  end if;
end $$;

create or replace function public.app_crm_atividade_excluir(p_loja_id bigint, p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  delete from public.tab_crm_atividade where id = p_id and loja_id = p_loja_id;
  if not found then raise exception 'Tarefa não encontrada.'; end if;
end $$;

-- Liga, altera ou desliga (título vazio) a tarefa automática de uma etapa.
create or replace function public.app_crm_automacao_salvar(p_loja_id bigint, p_etapa_id bigint, p_tipo text, p_titulo text, p_dias integer)
returns void language plpgsql security definer set search_path = public as $$
declare v_tit text := btrim(coalesce(p_titulo, ''));
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  if not exists (select 1 from public.tab_crm_etapa where id = p_etapa_id and loja_id = p_loja_id) then
    raise exception 'Etapa não encontrada.';
  end if;
  if v_tit = '' then
    delete from public.tab_crm_automacao where etapa_id = p_etapa_id and loja_id = p_loja_id;
    return;
  end if;
  if length(v_tit) > 120 then raise exception 'Informe o que fazer (até 120 letras).'; end if;
  insert into public.tab_crm_automacao (etapa_id, loja_id, tipo, titulo, dias)
  values (p_etapa_id, p_loja_id, coalesce(nullif(p_tipo, ''), 'lembrete'), v_tit, least(greatest(coalesce(p_dias, 0), 0), 365))
  on conflict (etapa_id) do update set tipo = excluded.tipo, titulo = excluded.titulo, dias = excluded.dias;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'app_crm_rotina(bigint, bigint)', 'app_crm_pendencias(bigint)', 'app_crm_historico(bigint, bigint, text)',
    'app_crm_nota_salvar(bigint, bigint, text)', 'app_crm_atividade_salvar(bigint, jsonb)',
    'app_crm_atividade_concluir(bigint, bigint, boolean)', 'app_crm_atividade_excluir(bigint, bigint)',
    'app_crm_automacao_salvar(bigint, bigint, text, text, integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  if has_table_privilege('authenticated', 'public.tab_crm_historico', 'select') then
    raise exception 'validação 332: authenticated NÃO deveria acessar tab_crm_historico direto.';
  end if;
end $$;

notify pgrst, 'reload schema';
