-- ════════════════════════════════════════════════════════════
--  334 — Agente de vendas pelo WhatsApp (do 1º contato à apresentação marcada)
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--      tab_agente_config       — liga/desliga e regras da agenda, por loja
--      tab_agente_lead         — possível cliente e o ponto em que a conversa está
--      tab_agente_agendamento  — apresentações marcadas (sem dois no mesmo horário)
--    Por trigger, sem depender de quem alterou:
--      • o lead anda sozinho no funil "Agente de vendas" (331);
--      • a apresentação marcada vira tarefa "reunião" do cartão (332);
--      • quem envia o formulário público com aceite (333) entra na fila do agente.
--    whatsapp_disparar_agente() (pg_cron, quando houver) chama a Edge Function
--    para 1º contato, retomadas e lembretes.
--
--  SEGURANÇA
--    • Sem acesso direto do navegador; funções app_agente_* só para super admin
--      (é a venda do próprio Pedido Prime, como a captação da 330).
--    • Cadastro manual exige declarar o consentimento; quem pediu para não ser
--      contatado é recusado. Não há importação de lista fria.
--    • Trava de manutenção nas três tabelas.
--
--  Depende de 239, 311, 331, 332 e 333. Idempotente.
--
--  Rollback:
--    drop trigger if exists trg_agente_formulario on public.tab_crm_oportunidade;
--    drop function if exists public.app_agente_formulario_trigger();
--    drop function if exists public.app_agente_painel(bigint);
--    drop function if exists public.app_agente_config_salvar(bigint, jsonb);
--    drop function if exists public.app_agente_lead_adicionar(bigint, jsonb);
--    drop function if exists public.app_agente_lead_acao(bigint, bigint, text);
--    drop function if exists public.app_agente_agendamento_status(bigint, bigint, text);
--    drop function if exists public.app_agente_exigir_super();
--    drop function if exists public.whatsapp_disparar_agente();
--    drop table if exists public.tab_agente_agendamento;
--    drop table if exists public.tab_agente_lead;
--    drop table if exists public.tab_agente_config;
--    drop function if exists public.app_agente_lead_trigger();
--    drop function if exists public.app_agente_agendamento_trigger();
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_crm_atividade') is null or to_regclass('public.tab_crm_formulario') is null then
    raise exception 'precheck 334: rode as migrations 331, 332 e 333 antes.';
  end if;
  if to_regclass('public.tab_whatsapp_crm_contato') is null then
    raise exception 'precheck 334: rode as migrations 310 e 311 antes.';
  end if;
  if to_regprocedure('public.app_is_super()') is null then
    raise exception 'precheck 334: falta app_is_super().';
  end if;
end $$;

-- ── 1) tabelas ───────────────────────────────────────────────
create table if not exists public.tab_agente_config (
  loja_id       bigint primary key references public.tab_lojas(id) on delete cascade,
  ativo         boolean     not null default false,
  config        jsonb       not null default '{}'::jsonb check (jsonb_typeof(config) = 'object' and length(config::text) <= 20000),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.tab_agente_lead (
  id                 bigint generated always as identity primary key,
  loja_id            bigint      not null references public.tab_lojas(id) on delete cascade,
  telefone           text        not null check (telefone ~ '^\d{10,11}$'),
  nome               text,
  estabelecimento    text,
  cidade             text,
  sistema_atual      text,
  origem             text        not null default 'whatsapp' check (origem in ('whatsapp', 'formulario', 'manual')),
  consentimento_em   timestamptz,
  consentimento_como text,
  estado             text        not null default 'a_contatar' check (estado in
    ('a_contatar', 'apresentado', 'nome', 'cidade', 'sistema', 'horario', 'agendado', 'humano', 'realizado', 'encerrado', 'parado')),
  opcoes             jsonb       not null default '[]'::jsonb,
  opcoes_vistas      int         not null default 0,
  followups          int         not null default 0,
  apresentado_em     timestamptz,
  ultima_resposta_em timestamptz,
  proxima_acao_em    timestamptz,
  motivo_equipe      text,
  oportunidade_id    bigint      references public.tab_crm_oportunidade(id) on delete set null,
  criado_em          timestamptz not null default now(),
  atualizado_em      timestamptz not null default now(),
  unique (loja_id, telefone)
);
create index if not exists idx_agente_lead_acao on public.tab_agente_lead (proxima_acao_em) where proxima_acao_em is not null;

create table if not exists public.tab_agente_agendamento (
  id                  bigint generated always as identity primary key,
  loja_id             bigint      not null references public.tab_lojas(id) on delete cascade,
  lead_id             bigint      not null references public.tab_agente_lead(id) on delete cascade,
  inicio              timestamptz not null,
  duracao_min         int         not null default 30 check (duracao_min between 10 and 240),
  status              text        not null default 'marcado' check (status in ('marcado', 'confirmado', 'realizado', 'faltou', 'cancelado')),
  lembrete_vespera_em timestamptz,
  lembrete_hora_em    timestamptz,
  atividade_id        bigint,
  criado_em           timestamptz not null default now()
);
create unique index if not exists uq_agente_agenda_horario on public.tab_agente_agendamento (loja_id, inicio) where status in ('marcado', 'confirmado');
create index if not exists idx_agente_agenda_lead on public.tab_agente_agendamento (lead_id);

do $$
declare t text;
begin
  foreach t in array array['tab_agente_config', 'tab_agente_lead', 'tab_agente_agendamento'] loop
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
    drop trigger if exists aaa_maintenance_guard_tab_agente_config on public.tab_agente_config;
    create trigger aaa_maintenance_guard_tab_agente_config
      before insert or update or delete on public.tab_agente_config
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_agente_lead on public.tab_agente_lead;
    create trigger aaa_maintenance_guard_tab_agente_lead
      before insert or update or delete on public.tab_agente_lead
      for each statement
      execute function public.app_maintenance_business_write_trigger();

    drop trigger if exists aaa_maintenance_guard_tab_agente_agendamento on public.tab_agente_agendamento;
    create trigger aaa_maintenance_guard_tab_agente_agendamento
      before insert or update or delete on public.tab_agente_agendamento
      for each statement
      execute function public.app_maintenance_business_write_trigger();
  end if;
end $trava$;

-- ── 2) o lead anda sozinho no funil e no CRM ─────────────────
create or replace function public.app_agente_lead_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_etapa_nome text;
  v_funil      bigint;
  v_etapa      bigint;
  v_ordem      int;
  v_motivo     bigint;
  v_op         public.tab_crm_oportunidade%rowtype;
  v_titulo     text := left(coalesce(nullif(new.estabelecimento, ''), nullif(new.nome, ''), 'Contato ' || new.telefone), 120);
  v_obs        text := left(concat_ws(E'\n', 'Cidade: ' || nullif(new.cidade, ''), 'Controla hoje: ' || nullif(new.sistema_atual, ''),
                                     'Falta: ' || nullif(new.motivo_equipe, '')), 2000);
begin
  v_etapa_nome := case
    when new.estado in ('a_contatar', 'apresentado') then 'Novo contato'
    when new.estado in ('nome', 'cidade', 'sistema') then 'Qualificando'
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
  after insert or update of estado, estabelecimento, cidade, sistema_atual, motivo_equipe on public.tab_agente_lead
  for each row execute function public.app_agente_lead_trigger();

-- Apresentação marcada vira tarefa do cartão; concluir/cancelar acompanha.
create or replace function public.app_agente_agendamento_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_op bigint; v_quando timestamp; v_ativ bigint;
begin
  if tg_op = 'INSERT' then
    select oportunidade_id into v_op from public.tab_agente_lead where id = new.lead_id;
    if v_op is not null then
      v_quando := new.inicio at time zone 'America/Sao_Paulo';
      insert into public.tab_crm_atividade (loja_id, oportunidade_id, tipo, titulo, para, automatica)
      values (new.loja_id, v_op, 'reuniao', 'Apresentação às ' || to_char(v_quando, 'HH24:MI'), v_quando::date, true)
      returning id into v_ativ;
      update public.tab_agente_agendamento set atividade_id = v_ativ where id = new.id;
      update public.tab_crm_oportunidade set previsao_em = v_quando::date where id = v_op and status = 'aberta';
    end if;
  elsif new.status is distinct from old.status and new.atividade_id is not null then
    if new.status = 'realizado' then
      update public.tab_crm_atividade set feita_em = now() where id = new.atividade_id and feita_em is null;
    elsif new.status in ('cancelado', 'faltou') then
      delete from public.tab_crm_atividade where id = new.atividade_id;
    end if;
  end if;
  return null;
end $$;

revoke all on function public.app_agente_agendamento_trigger() from public, anon, authenticated;

drop trigger if exists trg_agente_agendamento on public.tab_agente_agendamento;
create trigger trg_agente_agendamento
  after insert or update of status on public.tab_agente_agendamento
  for each row execute function public.app_agente_agendamento_trigger();

-- Formulário público (333) tem aceite obrigatório: com o agente ligado, o contato entra na fila.
create or replace function public.app_agente_formulario_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_tel text := regexp_replace(coalesce(new.telefone, ''), '\D', '', 'g');
begin
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11)
     or not exists (select 1 from public.tab_agente_config where loja_id = new.loja_id and ativo)
     or exists (select 1 from public.tab_whatsapp_crm_contato where loja_id = new.loja_id and telefone = v_tel and nao_contatar) then
    return null;
  end if;
  insert into public.tab_agente_lead (loja_id, telefone, nome, origem, consentimento_em, consentimento_como, proxima_acao_em, oportunidade_id)
  values (new.loja_id, v_tel, nullif(split_part(btrim(coalesce(new.contato_nome, '')), ' ', 1), ''), 'formulario', now(),
          'Aceite no formulário público', now(), new.id)
  on conflict (loja_id, telefone) do nothing;
  return null;
exception when others then
  return null; -- o agente nunca impede o envio do formulário
end $$;

revoke all on function public.app_agente_formulario_trigger() from public, anon, authenticated;

drop trigger if exists trg_agente_formulario on public.tab_crm_oportunidade;
create trigger trg_agente_formulario
  after insert on public.tab_crm_oportunidade
  for each row when (new.origem = 'formulario') execute function public.app_agente_formulario_trigger();

-- ── 3) painel (super admin) ──────────────────────────────────
create or replace function public.app_agente_exigir_super()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if public.app_is_super() is not true then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function public.app_agente_painel(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  return jsonb_build_object(
    'config', coalesce((select c.config || jsonb_build_object('ativo', c.ativo) from public.tab_agente_config c where c.loja_id = p_loja_id), '{}'::jsonb),
    'whatsapp', (select jsonb_build_object('status', w.status, 'numero', w.numero_conectado, 'robo_ativo', w.robo_ativo)
                   from public.tab_whatsapp_config w where w.loja_id = p_loja_id),
    'leads', coalesce((select jsonb_agg(to_jsonb(x) order by x.atualizado_em desc) from (
        select * from public.tab_agente_lead l where l.loja_id = p_loja_id order by l.atualizado_em desc limit 500) x), '[]'::jsonb),
    'agenda', coalesce((select jsonb_agg(to_jsonb(x) order by x.inicio) from (
        select a.id, a.lead_id, a.inicio, a.duracao_min, a.status, l.nome, l.estabelecimento, l.cidade, l.telefone
          from public.tab_agente_agendamento a join public.tab_agente_lead l on l.id = a.lead_id
         where a.loja_id = p_loja_id and a.status <> 'cancelado' and a.inicio > now() - interval '30 days'
         order by a.inicio limit 300) x), '[]'::jsonb));
end $$;

-- A tela envia a configuração já saneada por sanearConfig() (agenteVendas.js), que a função também aplica ao ler.
create or replace function public.app_agente_config_salvar(p_loja_id bigint, p_config jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_ativo boolean := coalesce((p_config->>'ativo')::boolean, false);
begin
  perform public.app_agente_exigir_super();
  if jsonb_typeof(p_config) is distinct from 'object' then raise exception 'Configuração inválida.'; end if;
  insert into public.tab_agente_config (loja_id, ativo, config) values (p_loja_id, v_ativo, p_config - 'ativo')
  on conflict (loja_id) do update set ativo = excluded.ativo, config = excluded.config, atualizado_em = now();
end $$;

create or replace function public.app_agente_lead_adicionar(p_loja_id bigint, p_dados jsonb)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_tel  text := regexp_replace(coalesce(p_dados->>'telefone', ''), '\D', '', 'g');
  v_como text := btrim(coalesce(p_dados->>'consentimento_como', ''));
  v_id   bigint;
begin
  perform public.app_agente_exigir_super();
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11) then raise exception 'Informe o WhatsApp com DDD.'; end if;
  if length(v_como) not between 3 and 200 then raise exception 'Diga como a pessoa autorizou o contato.'; end if;
  if exists (select 1 from public.tab_whatsapp_crm_contato where loja_id = p_loja_id and telefone = v_tel and nao_contatar) then
    raise exception 'Este número pediu para não receber contato.';
  end if;
  insert into public.tab_agente_lead (loja_id, telefone, nome, estabelecimento, origem, consentimento_em, consentimento_como, proxima_acao_em)
  values (p_loja_id, v_tel, nullif(left(btrim(coalesce(p_dados->>'nome', '')), 60), ''),
          nullif(left(btrim(coalesce(p_dados->>'estabelecimento', '')), 120), ''), 'manual', now(), v_como, now())
  on conflict (loja_id, telefone) do nothing
  returning id into v_id;
  if v_id is null then raise exception 'Este número já está com o agente.'; end if;
  return v_id;
end $$;

-- A equipe assume, devolve ao agente ou encerra o atendimento de um lead.
create or replace function public.app_agente_lead_acao(p_loja_id bigint, p_lead_id bigint, p_acao text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.app_agente_exigir_super();
  if p_acao not in ('assumir', 'devolver', 'encerrar') or p_acao is null then raise exception 'Ação inválida.'; end if;
  if p_acao <> 'devolver' then
    update public.tab_agente_agendamento set status = 'cancelado'
     where loja_id = p_loja_id and lead_id = p_lead_id and status in ('marcado', 'confirmado') and p_acao = 'encerrar';
  end if;
  update public.tab_agente_lead
     set estado = case p_acao when 'assumir' then 'humano' when 'encerrar' then 'encerrado' else 'horario' end,
         -- devolvido ao agente: ele oferece horários no próximo minuto útil
         proxima_acao_em = case when p_acao = 'devolver' then now() end,
         followups = 0, motivo_equipe = null, atualizado_em = now()
   where id = p_lead_id and loja_id = p_loja_id;
  if not found then raise exception 'Lead não encontrado.'; end if;
end $$;

create or replace function public.app_agente_agendamento_status(p_loja_id bigint, p_id bigint, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare v_lead bigint;
begin
  perform public.app_agente_exigir_super();
  if p_status is null or p_status not in ('realizado', 'faltou', 'cancelado') then raise exception 'Situação inválida.'; end if;
  update public.tab_agente_agendamento set status = p_status
   where id = p_id and loja_id = p_loja_id and status in ('marcado', 'confirmado')
  returning lead_id into v_lead;
  if v_lead is null then raise exception 'Apresentação não encontrada ou já encerrada.'; end if;
  update public.tab_agente_lead
     set estado = case when p_status = 'realizado' then 'realizado' else 'parado' end, proxima_acao_em = null, atualizado_em = now()
   where id = v_lead and loja_id = p_loja_id;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'app_agente_exigir_super()', 'app_agente_painel(bigint)', 'app_agente_config_salvar(bigint, jsonb)',
    'app_agente_lead_adicionar(bigint, jsonb)', 'app_agente_lead_acao(bigint, bigint, text)',
    'app_agente_agendamento_status(bigint, bigint, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ── 4) rotina: só chama a Edge Function quando há o que fazer ──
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

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-agente-vendas';
    perform cron.schedule('pp-agente-vendas', '* * * * *', 'select public.whatsapp_disparar_agente()');
  end if;
end $$;

do $$
begin
  if has_table_privilege('authenticated', 'public.tab_agente_lead', 'select')
     or has_table_privilege('anon', 'public.tab_agente_lead', 'select') then
    raise exception 'validação 334: o navegador NÃO deveria acessar tab_agente_lead direto.';
  end if;
  if has_function_privilege('authenticated', 'public.whatsapp_disparar_agente()', 'execute') then
    raise exception 'validação 334: whatsapp_disparar_agente NÃO deveria ser executável por authenticated.';
  end if;
end $$;

notify pgrst, 'reload schema';
