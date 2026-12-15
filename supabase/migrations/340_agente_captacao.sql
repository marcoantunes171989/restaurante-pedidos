-- ════════════════════════════════════════════════════════════
--  340 — Agente de vendas: contatos da captação e perfil do estabelecimento
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • O agente passa a guardar segmento, mesas, pedidos por link e o que mais
--      o cliente contar (perfil).
--    • Funções do super admin para levar contatos da captação (319) ao agente e
--      ao funil, e para tirar da fila quem ainda não recebeu nada.
--    • Sincronizar NÃO envia: o 1º contato só sai com "frio_ativo" ligado na
--      configuração do agente (nasce desligado).
--    • O cron só chama a função por causa da fila fria quando ela está ligada.
--
--  ATENÇÃO: contato de base pública é sem autorização prévia. Ver
--  docs/dev/agente-vendas.md (risco de bloqueio do número e LGPD).
--
--  Depende de 319, 334 e 337. Idempotente.
--
--  Rollback: rodar de novo os blocos das funções app_agente_lead_trigger (337) e
--  whatsapp_disparar_agente (334);
--    drop function if exists public.app_agente_captacao_disponiveis(bigint);
--    drop function if exists public.app_agente_captacao_sincronizar(bigint, text[], integer);
--    drop function if exists public.app_agente_captacao_retirar(bigint);
--  (as colunas novas podem ficar).
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_agente_lead') is null then
    raise exception 'precheck 340: rode as migrations 334 e 337 antes.';
  end if;
  if to_regclass('public.tab_captacao_lead') is null then
    raise exception 'precheck 340: rode a migration 319 antes.';
  end if;
end $$;

-- ── 1) colunas e valores novos ───────────────────────────────
alter table public.tab_agente_lead add column if not exists segmento text;
alter table public.tab_agente_lead add column if not exists mesas int check (mesas between 0 and 999);
alter table public.tab_agente_lead add column if not exists canais text;
alter table public.tab_agente_lead add column if not exists perfil jsonb not null default '{}'::jsonb;
alter table public.tab_agente_lead add column if not exists captacao_lead_id bigint;
alter table public.tab_agente_lead add column if not exists liberado_em timestamptz;

alter table public.tab_agente_lead drop constraint if exists tab_agente_lead_origem_check;
alter table public.tab_agente_lead add constraint tab_agente_lead_origem_check
  check (origem in ('whatsapp', 'formulario', 'manual', 'site', 'captacao'));
alter table public.tab_agente_lead drop constraint if exists tab_agente_lead_estado_check;
alter table public.tab_agente_lead add constraint tab_agente_lead_estado_check check (estado in
  ('a_contatar', 'apresentado', 'nome', 'cidade', 'segmento', 'mesas', 'canais', 'sistema', 'horario',
   'agendado', 'humano', 'realizado', 'encerrado', 'parado'));

-- ── 2) o cartão do funil leva o perfil ───────────────────────
create or replace function public.app_agente_lead_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_etapa_nome text;
  v_funil      bigint;
  v_etapa      bigint;
  v_ordem      int;
  v_motivo     bigint;
  v_op         public.tab_crm_oportunidade%rowtype;
  v_desmarcou  boolean := false;
  v_titulo     text := left(coalesce(nullif(new.estabelecimento, ''), nullif(new.nome, ''), 'Contato ' || new.telefone), 120);
  v_obs        text := left(concat_ws(E'\n', 'Segmento: ' || nullif(new.segmento, ''), 'Cidade: ' || nullif(new.cidade, ''),
                                     'Mesas: ' || new.mesas::text, 'Pedidos por link: ' || nullif(new.canais, ''),
                                     'Controla hoje: ' || nullif(new.sistema_atual, ''),
                                     case when new.origem = 'captacao' then 'Origem: base pública de CNPJ' end,
                                     'Falta: ' || nullif(new.motivo_equipe, '')), 2000);
begin
  v_etapa_nome := case
    when new.estado in ('a_contatar', 'apresentado') then 'Novo contato'
    when new.estado in ('nome', 'cidade', 'segmento', 'mesas', 'canais', 'sistema') then 'Qualificando'
    when new.estado = 'horario'   then 'Escolhendo horário'
    when new.estado = 'agendado'  then 'Apresentação marcada'
    when new.estado = 'realizado' then 'Apresentação feita'
  end;
  perform pg_advisory_xact_lock(hashtext('agente_funil'), new.loja_id::int);
  select id into v_funil from public.tab_crm_funil where loja_id = new.loja_id and nome = 'Agente de vendas' order by id limit 1;
  if v_funil is null then
    insert into public.tab_crm_funil (loja_id, nome) values (new.loja_id, 'Agente de vendas') returning id into v_funil;
    insert into public.tab_crm_etapa (loja_id, funil_id, nome, cor, probabilidade, dias_alerta, ordem) values
      (new.loja_id, v_funil, 'Novo contato',          '#012E46', 10, 1, 1),
      (new.loja_id, v_funil, 'Qualificando',          '#3B5B7A', 25, 2, 2),
      (new.loja_id, v_funil, 'Escolhendo horário',    '#F38525', 45, 2, 3),
      (new.loja_id, v_funil, 'Apresentação marcada',  '#7A3B69', 65, 0, 4),
      (new.loja_id, v_funil, 'Apresentação feita',    '#5E8C31', 75, 3, 5),
      (new.loja_id, v_funil, 'Proposta',              '#3F6420', 85, 5, 6);
  end if;
  select id, ordem into v_etapa, v_ordem from public.tab_crm_etapa
   where funil_id = v_funil and loja_id = new.loja_id and nome = v_etapa_nome order by ordem limit 1;

  if new.oportunidade_id is not null then
    select * into v_op from public.tab_crm_oportunidade where id = new.oportunidade_id and loja_id = new.loja_id;
  end if;

  -- 337: desmarcou (cancelou ou faltou): o cartão sai de "Apresentação marcada".
  if new.estado = 'parado' and v_op.status = 'aberta' and exists (select 1 from public.tab_crm_etapa e
       where e.id = v_op.etapa_id and e.funil_id = v_funil and e.nome = 'Apresentação marcada') then
    select id into v_etapa from public.tab_crm_etapa
     where funil_id = v_funil and loja_id = new.loja_id and nome = 'Escolhendo horário' order by ordem limit 1;
    v_desmarcou := v_etapa is not null;
  end if;

  if v_op.id is null or (v_op.status = 'perdida' and new.estado not in ('encerrado', 'parado')) then
    if v_etapa is null then
      select id into v_etapa from public.tab_crm_etapa where funil_id = v_funil order by ordem limit 1;
    end if;
    insert into public.tab_crm_oportunidade (loja_id, funil_id, etapa_id, titulo, contato_nome, telefone, origem, observacao)
    values (new.loja_id, v_funil, v_etapa, v_titulo, new.nome, new.telefone, 'whatsapp', v_obs)
    returning * into v_op;
    update public.tab_agente_lead set oportunidade_id = v_op.id where id = new.id;
  elsif v_op.status = 'aberta' then
    -- O cartão que a equipe levou adiante (ex.: Proposta) não volta sozinho.
    update public.tab_crm_oportunidade o
       set titulo = v_titulo, contato_nome = coalesce(new.nome, o.contato_nome), observacao = coalesce(nullif(v_obs, ''), o.observacao),
           funil_id = case when v_etapa is null then o.funil_id else v_funil end,
           etapa_id = case when v_etapa is null or exists (select 1 from public.tab_crm_etapa e
                              where e.id = o.etapa_id and e.funil_id = v_funil and e.ordem > 5) then o.etapa_id else v_etapa end,
           etapa_desde = case when v_etapa is null or o.etapa_id = v_etapa then o.etapa_desde else now() end,
           previsao_em = case when v_desmarcou then null else o.previsao_em end,
           atualizado_em = now()
     where o.id = v_op.id;
  end if;

  if new.estado = 'encerrado' and v_op.status = 'aberta' then
    select id into v_motivo from public.tab_crm_motivo_perda where loja_id = new.loja_id and nome = 'Sem interesse' limit 1;
    if v_motivo is null then
      insert into public.tab_crm_motivo_perda (loja_id, nome) values (new.loja_id, 'Sem interesse') returning id into v_motivo;
    end if;
    update public.tab_crm_oportunidade set status = 'perdida', motivo_perda_id = v_motivo, fechado_em = now(), atualizado_em = now()
     where id = v_op.id;
  end if;
  return null;
end $$;

revoke all on function public.app_agente_lead_trigger() from public, anon, authenticated;

drop trigger if exists trg_agente_lead on public.tab_agente_lead;
create trigger trg_agente_lead
  after insert or update of estado, estabelecimento, cidade, segmento, mesas, canais, sistema_atual, motivo_equipe on public.tab_agente_lead
  for each row execute function public.app_agente_lead_trigger();

-- ── 3) captação → agente e funil (super admin) ───────────────
-- Quem pode ser levado: novo, fora do bloqueio e do "não contatar", ainda fora do agente.
create or replace function public.app_agente_captacao_disponiveis(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  return jsonb_build_object(
    'segmentos', coalesce((select jsonb_agg(jsonb_build_object('segmento', s.segmento, 'total', s.total) order by s.total desc, s.segmento) from (
      select c.segmento, count(*) as total from public.tab_captacao_lead c
       where c.loja_id = p_loja_id and c.status = 'novo'
         and not exists (select 1 from public.tab_captacao_bloqueio b where b.loja_id = c.loja_id and b.telefone = c.telefone)
         and not exists (select 1 from public.tab_whatsapp_crm_contato w where w.loja_id = c.loja_id and w.telefone = c.telefone and w.nao_contatar)
         and not exists (select 1 from public.tab_agente_lead a where a.loja_id = c.loja_id and a.telefone = c.telefone)
       group by c.segmento) s), '[]'::jsonb),
    'na_fila', (select count(*) from public.tab_agente_lead a
                 where a.loja_id = p_loja_id and a.origem = 'captacao' and a.estado = 'a_contatar' and a.proxima_acao_em is not null));
end $$;

create or replace function public.app_agente_captacao_sincronizar(p_loja_id bigint, p_segmentos text[], p_limite integer)
returns integer language plpgsql security definer set search_path = public as $$
declare
  c     record;
  v_n   integer := 0;
  v_max integer := least(greatest(coalesce(p_limite, 30), 1), 200);
begin
  perform public.app_agente_exigir_super();
  for c in
    select l.* from public.tab_captacao_lead l
     where l.loja_id = p_loja_id and l.status = 'novo'
       and (p_segmentos is null or cardinality(p_segmentos) = 0 or l.segmento = any(p_segmentos))
       and not exists (select 1 from public.tab_captacao_bloqueio b where b.loja_id = l.loja_id and b.telefone = l.telefone)
       and not exists (select 1 from public.tab_whatsapp_crm_contato w where w.loja_id = l.loja_id and w.telefone = l.telefone and w.nao_contatar)
       and not exists (select 1 from public.tab_agente_lead a where a.loja_id = l.loja_id and a.telefone = l.telefone)
     order by l.id
     limit v_max
     for update skip locked
  loop
    -- Sem consentimento: liberado_em registra só que o super admin colocou na fila.
    insert into public.tab_agente_lead (loja_id, telefone, estabelecimento, cidade, segmento, origem, captacao_lead_id, liberado_em, proxima_acao_em)
    values (p_loja_id, c.telefone, left(c.nome_fantasia, 120), c.municipio, c.segmento, 'captacao', c.id, now(), now() + v_n * interval '1 second')
    on conflict (loja_id, telefone) do nothing;
    update public.tab_captacao_lead set status = 'na_fila', status_em = now() where id = c.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- Desfaz a sincronização de quem ainda não recebeu mensagem nenhuma.
create or replace function public.app_agente_captacao_retirar(p_loja_id bigint)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public.app_agente_exigir_super();
  with saem as (
    delete from public.tab_agente_lead
     where loja_id = p_loja_id and origem = 'captacao' and estado = 'a_contatar'
       and apresentado_em is null and ultima_resposta_em is null and proxima_acao_em is not null
    returning captacao_lead_id, oportunidade_id
  ), cartoes as (
    delete from public.tab_crm_oportunidade o using saem s where o.id = s.oportunidade_id and o.loja_id = p_loja_id returning o.id
  ), voltam as (
    update public.tab_captacao_lead c set status = 'novo', status_em = now() from saem s
     where c.id = s.captacao_lead_id and c.loja_id = p_loja_id and c.status = 'na_fila' returning c.id
  )
  select count(*) into v_n from saem;
  return v_n;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'app_agente_captacao_disponiveis(bigint)', 'app_agente_captacao_sincronizar(bigint, text[], integer)',
    'app_agente_captacao_retirar(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ── 4) rotina: a fila fria só acorda a função quando está ligada ──
create or replace function public.whatsapp_disparar_agente()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (
    select 1 from public.tab_agente_lead l
      join public.tab_agente_config a on a.loja_id = l.loja_id and a.ativo
     where l.proxima_acao_em <= now()
       and (not (l.origem = 'captacao' and l.estado = 'a_contatar') or a.config->>'frio_ativo' = 'true')
       and extract(hour from now() at time zone 'America/Sao_Paulo') between 9 and 18
       and extract(dow from now() at time zone 'America/Sao_Paulo') <> 0
  ) and not exists (
    select 1 from public.tab_agente_agendamento g
      join public.tab_agente_config a on a.loja_id = g.loja_id and a.ativo
     where g.status in ('marcado', 'confirmado') and g.inicio > now()
       and ((g.lembrete_hora_em is null and g.inicio <= now() + interval '60 minutes')
         or (g.lembrete_vespera_em is null and g.inicio <= now() + interval '24 hours'
             and g.inicio - g.criado_em > interval '30 hours'))
  ) then
    return;
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'whatsapp_webhook_secret';
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'whatsapp_function_url';
  if coalesce(v_secret, '') = '' or coalesce(v_url, '') = '' then
    return; -- Vault não configurado neste ambiente.
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := jsonb_build_object('evento', 'agente_vendas')
  );
exception when others then
  return; -- o agente nunca derruba nada
end $$;

revoke all on function public.whatsapp_disparar_agente() from public, anon, authenticated;

notify pgrst, 'reload schema';
