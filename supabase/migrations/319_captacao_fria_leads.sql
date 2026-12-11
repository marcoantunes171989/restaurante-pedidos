-- ════════════════════════════════════════════════════════════
--  319 — WhatsApp: CAPTAÇÃO ATIVA (leads da base pública de CNPJ) em MODO SIMULAÇÃO
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    1) tab_captacao_lead     — lista de leads (restaurantes) vinda da base pública de
--                               CNPJ, com origem e data da fonte; sem duplicar por telefone/CNPJ.
--    2) tab_captacao_bloqueio — lista de bloqueio (opt-out / "não contatar"), por loja.
--    3) tab_captacao_config   — limites: diário, intervalo, horário, aquecimento.
--                               NASCE DESLIGADA e em SIMULAÇÃO; o modo "real" é barrado por CHECK
--                               até uma migration futura, com autorização explícita do dono.
--    4) tab_captacao_modelo   — modelos de mensagem editáveis (validados: identificação,
--                               "responda PARAR", sem link).
--    5) tab_captacao_fila     — fila de envio (por ora só linhas "simulado": nada sai).
--    6) Trigger em tab_whatsapp_crm_contato: quando o contato pede para parar ("PARAR" → 310),
--       o telefone entra na lista de bloqueio e o lead vira "opt_out"; respostas do CRM
--       (interessado / sem interesse) atualizam o status do lead.
--    7) RPCs (security definer, só gestor da loja): importar, resumo, listar, marcar,
--       bloquear, config, modelos, gerar fila simulada.
--
--  NÃO FAZ: nenhum envio de mensagem. Nenhuma função desta migration chama a Evolution API.
--  Escritas só pelas RPCs abaixo (authenticated não tem INSERT/UPDATE/DELETE nas tabelas).
--  As tabelas são novas, fora do manifesto do write fence (nenhuma tabela de negócio é tocada);
--  confira com `select app_db_release_write_coverage_probe()` depois de aplicar (só leitura).
--
--  Depende da 310 (tab_whatsapp_crm_contato, app_crm_chave_telefone) e da 222 (app_pp_gestor_da_loja).
--  Idempotente. Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).
--
--  Rollback:
--    drop trigger if exists trg_captacao_sync_crm on public.tab_whatsapp_crm_contato;
--    drop function if exists public.app_captacao_sync_crm();
--    drop function if exists public.app_captacao_config_ler(bigint), public.app_captacao_config_salvar(bigint, jsonb),
--      public.app_captacao_modelo_salvar(bigint, bigint, text, text, boolean), public.app_captacao_importar(bigint, date, jsonb),
--      public.app_captacao_resumo(bigint), public.app_captacao_listar(bigint, text, text, text, text, integer),
--      public.app_captacao_marcar(bigint, bigint, text, text), public.app_captacao_bloquear(bigint, text, text),
--      public.app_captacao_gerar_fila_simulada(bigint, jsonb);
--    drop table if exists public.tab_captacao_fila, public.tab_captacao_modelo, public.tab_captacao_config,
--      public.tab_captacao_bloqueio, public.tab_captacao_lead;
-- ════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.tab_whatsapp_crm_contato') is null then
    raise exception 'precheck 319: rode a migration 310 antes (tab_whatsapp_crm_contato).';
  end if;
  if to_regprocedure('public.app_pp_gestor_da_loja(bigint)') is null then
    raise exception 'precheck 319: falta app_pp_gestor_da_loja (migration 222).';
  end if;
  if to_regprocedure('public.app_crm_chave_telefone(text)') is null then
    raise exception 'precheck 319: falta app_crm_chave_telefone (migration 310).';
  end if;
end $$;

-- ── 1) tabelas ───────────────────────────────────────────────
create table if not exists public.tab_captacao_lead (
  id                  bigserial primary key,
  loja_id             bigint      not null,
  cnpj                text        not null check (cnpj ~ '^\d{14}$'),
  nome_fantasia       text        not null,
  razao_social        text,
  cnae_principal      text,
  segmento            text        not null,
  uf                  text        not null check (uf ~ '^[A-Z]{2}$'),
  municipio           text,
  telefone            text        not null check (telefone ~ '^\d{2}9\d{8}$'),  -- DDD + celular (chave do CRM)
  origem              text        not null default 'cnpj_rfb',
  fonte_data          date,
  importado_em        timestamptz not null default now(),
  status              text        not null default 'novo'
                        check (status in ('novo','na_fila','enviado','respondeu','interessado','convertido','sem_interesse','opt_out','invalido','descartado')),
  status_em           timestamptz not null default now(),
  enviado_em          timestamptz,
  ultima_resposta_em  timestamptz,
  observacao          text,
  unique (loja_id, telefone),
  unique (loja_id, cnpj)
);
create index if not exists idx_captacao_lead_loja_status on public.tab_captacao_lead (loja_id, status, segmento);
create index if not exists idx_captacao_lead_loja_uf on public.tab_captacao_lead (loja_id, uf, municipio);

create table if not exists public.tab_captacao_bloqueio (
  loja_id    bigint      not null,
  telefone   text        not null,
  motivo     text,
  origem     text        not null default 'manual',   -- manual | crm_optout | importacao
  criado_em  timestamptz not null default now(),
  primary key (loja_id, telefone)
);

create table if not exists public.tab_captacao_config (
  loja_id            bigint primary key,
  envio_ativo        boolean     not null default false,
  modo               text        not null default 'simulacao' check (modo in ('simulacao','teste')),  -- 'real' só por migration futura autorizada
  limite_diario      integer     not null default 10 check (limite_diario between 1 and 50),
  intervalo_min_seg  integer     not null default 90  check (intervalo_min_seg between 45 and 900),
  intervalo_max_seg  integer     not null default 240 check (intervalo_max_seg between 60 and 1800),
  hora_inicio        text        not null default '09:00' check (hora_inicio ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  hora_fim           text        not null default '17:00' check (hora_fim ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  dias_semana        integer[]   not null default '{1,2,3,4,5}',
  aquecimento_ativo  boolean     not null default true,
  aquecimento_inicio date,
  remetente          text,
  numero_teste       text        not null default '18996992216',
  pausado            boolean     not null default false,
  pausado_motivo     text,
  atualizado_em      timestamptz not null default now(),
  check (intervalo_max_seg > intervalo_min_seg),
  check (hora_fim > hora_inicio),
  check (envio_ativo = false or modo <> 'simulacao')
);

create table if not exists public.tab_captacao_modelo (
  id         bigserial primary key,
  loja_id    bigint      not null,
  nome       text        not null,
  texto      text        not null check (char_length(texto) between 40 and 700),
  ativo      boolean     not null default true,
  criado_em  timestamptz not null default now()
);
create index if not exists idx_captacao_modelo_loja on public.tab_captacao_modelo (loja_id);

create table if not exists public.tab_captacao_fila (
  id             bigserial primary key,
  loja_id        bigint      not null,
  lead_id        bigint      not null references public.tab_captacao_lead (id) on delete cascade,
  modelo_id      bigint,
  texto          text        not null,
  agendado_para  timestamptz not null,
  status         text        not null default 'simulado' check (status in ('simulado','pendente','enviado','falhou','cancelado')),
  simulado       boolean     not null default true,
  erro           text,
  criado_em      timestamptz not null default now(),
  enviado_em     timestamptz
);
create index if not exists idx_captacao_fila_loja_dia on public.tab_captacao_fila (loja_id, status, agendado_para);

alter table public.tab_captacao_lead      enable row level security;
alter table public.tab_captacao_bloqueio  enable row level security;
alter table public.tab_captacao_config    enable row level security;
alter table public.tab_captacao_modelo    enable row level security;
alter table public.tab_captacao_fila      enable row level security;
-- Sem policies: só service_role e as RPCs security definer acessam.
revoke all on public.tab_captacao_lead, public.tab_captacao_bloqueio, public.tab_captacao_config,
              public.tab_captacao_modelo, public.tab_captacao_fila from public, anon, authenticated;
revoke all on sequence public.tab_captacao_lead_id_seq, public.tab_captacao_modelo_id_seq, public.tab_captacao_fila_id_seq from public, anon, authenticated;

comment on table public.tab_captacao_lead is
  'Leads de captação ativa vindos de fonte pública (CNPJ/Receita). Dado de empresa; e-mail da base NÃO é guardado (minimização). Ver docs/dev/captacao-whatsapp-cnpj.md.';

-- ── 2) elegibilidade de gestor (mensagem única) ──────────────
create or replace function public.app_captacao_exigir_gestor(p_loja_id bigint)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_loja_id is null or not public.app_pp_gestor_da_loja(p_loja_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;
revoke all on function public.app_captacao_exigir_gestor(bigint) from public, anon;
grant execute on function public.app_captacao_exigir_gestor(bigint) to authenticated, service_role;

-- ── 3) sincronização com o CRM (opt-out e respostas) ─────────
create or replace function public.app_captacao_sync_crm()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.nao_contatar is true then
    insert into public.tab_captacao_bloqueio (loja_id, telefone, motivo, origem)
    values (new.loja_id, new.telefone, 'Pediu para parar (CRM)', 'crm_optout')
    on conflict (loja_id, telefone) do nothing;
    update public.tab_captacao_lead
       set status = case when status = 'convertido' then status else 'opt_out' end, status_em = now(), ultima_resposta_em = now()
     where loja_id = new.loja_id and telefone = new.telefone and status not in ('convertido', 'opt_out');
  elsif tg_op = 'UPDATE' and old.nao_contatar is true and new.nao_contatar is not true then
    delete from public.tab_captacao_bloqueio where loja_id = new.loja_id and telefone = new.telefone and origem = 'crm_optout';
  end if;

  if new.etapa_manual is not null and new.nao_contatar is not true
     and (tg_op = 'INSERT' or new.etapa_manual is distinct from old.etapa_manual) then
    update public.tab_captacao_lead
       set status = case new.etapa_manual
                      when 'interessado' then 'interessado'
                      when 'sem_interesse' then 'sem_interesse'
                      when 'aguardando_retorno' then 'respondeu'
                      when 'apresentacao' then 'respondeu'
                      else status end,
           status_em = now(), ultima_resposta_em = now()
     where loja_id = new.loja_id and telefone = new.telefone
       and status in ('enviado', 'respondeu', 'interessado', 'na_fila', 'novo')
       and new.etapa_manual in ('interessado', 'sem_interesse', 'aguardando_retorno', 'apresentacao');
  end if;
  return new;
end $$;
revoke all on function public.app_captacao_sync_crm() from public, anon, authenticated;

drop trigger if exists trg_captacao_sync_crm on public.tab_whatsapp_crm_contato;
create trigger trg_captacao_sync_crm
  after insert or update of nao_contatar, etapa_manual on public.tab_whatsapp_crm_contato
  for each row execute function public.app_captacao_sync_crm();

-- ── 4) config e modelos ──────────────────────────────────────
create or replace function public.app_captacao_config_ler(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cfg jsonb; v_mod jsonb;
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  select to_jsonb(c) - 'loja_id' into v_cfg from public.tab_captacao_config c where c.loja_id = p_loja_id;
  select coalesce(jsonb_agg(to_jsonb(m) - 'loja_id' order by m.id), '[]'::jsonb) into v_mod from public.tab_captacao_modelo m where m.loja_id = p_loja_id;
  return jsonb_build_object('config', v_cfg, 'modelos', v_mod);
end $$;

create or replace function public.app_captacao_config_salvar(p_loja_id bigint, p_config jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c jsonb := coalesce(p_config, '{}'::jsonb);
  v_modo text := coalesce(nullif(c->>'modo', ''), 'simulacao');
  v_ativo boolean := coalesce((c->>'envio_ativo')::boolean, false);
  v_dias integer[];
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  if v_modo = 'real' then
    raise exception 'O envio real a terceiros está bloqueado: exige autorização explícita e uma nova migration.' using errcode = 'P0001';
  end if;
  if v_modo not in ('simulacao', 'teste') then raise exception 'Modo inválido.' using errcode = 'P0001'; end if;
  if v_modo = 'simulacao' then v_ativo := false; end if;
  select coalesce(array_agg(distinct d::int order by d::int), '{1,2,3,4,5}') into v_dias
    from jsonb_array_elements_text(coalesce(c->'dias_semana', '[1,2,3,4,5]'::jsonb)) d where d ~ '^[0-6]$';
  if v_dias = '{}' then v_dias := '{1,2,3,4,5}'; end if;

  insert into public.tab_captacao_config as t (loja_id, envio_ativo, modo, limite_diario, intervalo_min_seg, intervalo_max_seg,
      hora_inicio, hora_fim, dias_semana, aquecimento_ativo, aquecimento_inicio, remetente, numero_teste, atualizado_em)
  values (p_loja_id, v_ativo, v_modo,
      least(50, greatest(1, coalesce((c->>'limite_diario')::int, 10))),
      least(900, greatest(45, coalesce((c->>'intervalo_min_seg')::int, 90))),
      least(1800, greatest(60, coalesce((c->>'intervalo_max_seg')::int, 240))),
      coalesce(nullif(c->>'hora_inicio', ''), '09:00'), coalesce(nullif(c->>'hora_fim', ''), '17:00'), v_dias,
      coalesce((c->>'aquecimento_ativo')::boolean, true), nullif(c->>'aquecimento_inicio', '')::date,
      nullif(left(trim(coalesce(c->>'remetente', '')), 60), ''),
      coalesce(nullif(regexp_replace(coalesce(c->>'numero_teste', ''), '\D', '', 'g'), ''), '18996992216'), now())
  on conflict (loja_id) do update set
      envio_ativo = excluded.envio_ativo, modo = excluded.modo, limite_diario = excluded.limite_diario,
      intervalo_min_seg = excluded.intervalo_min_seg, intervalo_max_seg = excluded.intervalo_max_seg,
      hora_inicio = excluded.hora_inicio, hora_fim = excluded.hora_fim, dias_semana = excluded.dias_semana,
      aquecimento_ativo = excluded.aquecimento_ativo, aquecimento_inicio = excluded.aquecimento_inicio,
      remetente = excluded.remetente, numero_teste = excluded.numero_teste, atualizado_em = now();
  return public.app_captacao_config_ler(p_loja_id);
end $$;

create or replace function public.app_captacao_modelo_salvar(p_loja_id bigint, p_id bigint, p_nome text, p_texto text, p_ativo boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id bigint; t text := coalesce(p_texto, '');
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  if char_length(trim(coalesce(p_nome, ''))) = 0 then raise exception 'Dê um nome ao modelo.' using errcode = 'P0001'; end if;
  if t !~* 'pedido prime' then raise exception 'Identifique quem é: cite "Pedido Prime".' using errcode = 'P0001'; end if;
  if t !~* '\m(parar|sair)\M' then raise exception 'Inclua como sair: peça para responder PARAR.' using errcode = 'P0001'; end if;
  if t !~* '\{nome\}' then raise exception 'Use {nome} para personalizar.' using errcode = 'P0001'; end if;
  if t ~* '(https?://|www\.|wa\.me)' then raise exception 'Sem link na primeira mensagem.' using errcode = 'P0001'; end if;
  if char_length(t) > 700 then raise exception 'Texto longo demais (máx. 700).' using errcode = 'P0001'; end if;
  if p_id is null then
    insert into public.tab_captacao_modelo (loja_id, nome, texto, ativo) values (p_loja_id, left(trim(p_nome), 80), t, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.tab_captacao_modelo set nome = left(trim(p_nome), 80), texto = t, ativo = coalesce(p_ativo, true) where id = p_id and loja_id = p_loja_id returning id into v_id;
    if v_id is null then raise exception 'Modelo não encontrado.' using errcode = 'P0001'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- ── 5) importação (lotes de até 1000 leads) ──────────────────
create or replace function public.app_captacao_importar(p_loja_id bigint, p_fonte_data date, p_leads jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_rec int := 0; v_ins int := 0; v_dup int := 0; v_blq int := 0; v_inv int := 0; v_n int;
  v_cnpj text; v_tel text; v_nome text; v_seg text; v_uf text;
  v_segs constant text[] := array['restaurante','lanchonete','bar','padaria','marmitaria','buffet','food_truck','pizzaria','hamburgueria','acaiteria','churrascaria','japonesa','pastelaria'];
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  if jsonb_typeof(p_leads) <> 'array' then raise exception 'Envie uma lista de leads.' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_leads) > 1000 then raise exception 'Máximo de 1000 leads por lote.' using errcode = 'P0001'; end if;
  for r in select * from jsonb_array_elements(p_leads) loop
    v_rec := v_rec + 1;
    v_cnpj := regexp_replace(coalesce(r->>'cnpj', ''), '\D', '', 'g');
    v_tel  := regexp_replace(coalesce(r->>'telefone', ''), '\D', '', 'g');
    v_nome := left(trim(coalesce(r->>'nome_fantasia', '')), 120);
    v_seg  := coalesce(r->>'segmento', '');
    v_uf   := upper(coalesce(r->>'uf', ''));
    if v_cnpj !~ '^\d{14}$' or v_tel !~ '^\d{2}9\d{8}$' or v_nome = '' or v_uf !~ '^[A-Z]{2}$' or not (v_seg = any (v_segs)) then
      v_inv := v_inv + 1; continue;
    end if;
    if exists (select 1 from public.tab_captacao_bloqueio b where b.loja_id = p_loja_id and b.telefone = v_tel)
       or exists (select 1 from public.tab_whatsapp_crm_contato c where c.loja_id = p_loja_id and c.telefone = v_tel and c.nao_contatar is true) then
      v_blq := v_blq + 1; continue;
    end if;
    insert into public.tab_captacao_lead (loja_id, cnpj, nome_fantasia, razao_social, cnae_principal, segmento, uf, municipio, telefone, origem, fonte_data)
    values (p_loja_id, v_cnpj, v_nome, nullif(left(trim(coalesce(r->>'razao_social', '')), 160), ''),
            nullif(regexp_replace(coalesce(r->>'cnae_principal', ''), '\D', '', 'g'), ''), v_seg, v_uf,
            nullif(left(trim(coalesce(r->>'municipio', '')), 80), ''), v_tel, 'cnpj_rfb', p_fonte_data)
    on conflict do nothing;
    get diagnostics v_n = row_count;
    if v_n = 1 then v_ins := v_ins + 1; else v_dup := v_dup + 1; end if;
  end loop;
  return jsonb_build_object('recebidos', v_rec, 'inseridos', v_ins, 'duplicados', v_dup, 'bloqueados', v_blq, 'invalidos', v_inv);
end $$;

-- ── 6) leitura: resumo e lista ───────────────────────────────
create or replace function public.app_captacao_resumo(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  select jsonb_build_object(
    'por_status', coalesce((select jsonb_object_agg(st, n) from (select case when status = 'opt_out' and enviado_em is null and ultima_resposta_em is null then 'descartado' else status end st, count(*) n from public.tab_captacao_lead where loja_id = p_loja_id group by 1) s), '{}'::jsonb),
    'por_segmento', coalesce((select jsonb_agg(to_jsonb(x) order by x.total desc) from (
        select segmento, count(*) total,
               count(*) filter (where status = 'novo') novos,
               count(*) filter (where status in ('enviado','respondeu','interessado','convertido','sem_interesse') or (status = 'opt_out' and (enviado_em is not null or ultima_resposta_em is not null))) enviados,
               count(*) filter (where status in ('respondeu','interessado','convertido','sem_interesse') or (status = 'opt_out' and ultima_resposta_em is not null)) respostas,
               count(*) filter (where status in ('interessado','convertido')) interessados,
               count(*) filter (where status = 'convertido') convertidos,
               count(*) filter (where status = 'opt_out' and (enviado_em is not null or ultima_resposta_em is not null)) optouts
          from public.tab_captacao_lead where loja_id = p_loja_id group by segmento) x), '[]'::jsonb),
    'por_uf', coalesce((select jsonb_agg(to_jsonb(y) order by y.total desc) from (
        select uf, count(*) total from public.tab_captacao_lead where loja_id = p_loja_id group by uf limit 40) y), '[]'::jsonb),
    'bloqueados', (select count(*) from public.tab_captacao_bloqueio where loja_id = p_loja_id),
    'fila_simulada', (select count(*) from public.tab_captacao_fila where loja_id = p_loja_id and status = 'simulado'),
    'ultima_importacao', (select max(importado_em) from public.tab_captacao_lead where loja_id = p_loja_id)
  ) into v;
  return v;
end $$;

create or replace function public.app_captacao_listar(p_loja_id bigint, p_segmento text default null, p_status text default null,
                                                       p_uf text default null, p_busca text default null, p_limite integer default 200)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  select coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) into v from (
    select id, cnpj, nome_fantasia, segmento, uf, municipio, telefone, status, fonte_data, importado_em, enviado_em, ultima_resposta_em, observacao
      from public.tab_captacao_lead
     where loja_id = p_loja_id
       and (nullif(p_segmento, '') is null or segmento = p_segmento)
       and (nullif(p_status, '') is null or status = p_status)
       and (nullif(p_uf, '') is null or uf = upper(p_uf))
       and (nullif(trim(p_busca), '') is null or nome_fantasia ilike '%' || trim(p_busca) || '%' or municipio ilike '%' || trim(p_busca) || '%' or cnpj like trim(p_busca) || '%')
     order by id desc limit least(greatest(coalesce(p_limite, 200), 1), 500)) l;
  return v;
end $$;

-- ── 7) ações manuais ─────────────────────────────────────────
create or replace function public.app_captacao_bloquear(p_loja_id bigint, p_telefone text, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_tel text := public.app_crm_chave_telefone(p_telefone);
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  if v_tel is null then raise exception 'Telefone inválido.' using errcode = 'P0001'; end if;
  insert into public.tab_captacao_bloqueio (loja_id, telefone, motivo, origem)
  values (p_loja_id, v_tel, nullif(left(trim(coalesce(p_motivo, '')), 200), ''), 'manual') on conflict (loja_id, telefone) do nothing;
  update public.tab_captacao_lead set status = 'opt_out', status_em = now() where loja_id = p_loja_id and telefone = v_tel and status not in ('convertido', 'opt_out');
  update public.tab_captacao_fila f set status = 'cancelado' from public.tab_captacao_lead l
   where f.lead_id = l.id and l.loja_id = p_loja_id and l.telefone = v_tel and f.status in ('simulado', 'pendente');
  return jsonb_build_object('telefone', v_tel);
end $$;

create or replace function public.app_captacao_marcar(p_loja_id bigint, p_lead_id bigint, p_status text, p_obs text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_tel text;
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  if p_status not in ('novo', 'respondeu', 'interessado', 'convertido', 'sem_interesse', 'opt_out', 'invalido', 'descartado') then
    raise exception 'Status inválido.' using errcode = 'P0001';
  end if;
  if p_status not in ('opt_out', 'invalido', 'descartado') and exists (
       select 1 from public.tab_captacao_lead l join public.tab_captacao_bloqueio b on b.loja_id = l.loja_id and b.telefone = l.telefone
        where l.id = p_lead_id and l.loja_id = p_loja_id) then
    raise exception 'Este contato está na lista de bloqueio e não pode voltar ao funil.' using errcode = 'P0001';
  end if;
  update public.tab_captacao_lead set status = p_status, status_em = now(), observacao = coalesce(nullif(left(trim(coalesce(p_obs, '')), 500), ''), observacao)
   where id = p_lead_id and loja_id = p_loja_id returning telefone into v_tel;
  if v_tel is null then raise exception 'Lead não encontrado.' using errcode = 'P0001'; end if;
  if p_status = 'opt_out' then
    insert into public.tab_captacao_bloqueio (loja_id, telefone, motivo, origem) values (p_loja_id, v_tel, 'Marcado pela equipe', 'manual') on conflict (loja_id, telefone) do nothing;
  end if;
  if p_status in ('opt_out', 'sem_interesse', 'invalido', 'descartado', 'convertido') then
    update public.tab_captacao_fila set status = 'cancelado' where lead_id = p_lead_id and status in ('simulado', 'pendente');
  end if;
  return jsonb_build_object('id', p_lead_id, 'status', p_status);
end $$;

-- ── 8) fila SIMULADA (nada é enviado) ────────────────────────
create or replace function public.app_captacao_gerar_fila_simulada(p_loja_id bigint, p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb; v_n int := 0; v_lead public.tab_captacao_lead;
begin
  perform public.app_captacao_exigir_gestor(p_loja_id);
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) > 500 then raise exception 'Lista inválida (máx. 500 itens).' using errcode = 'P0001'; end if;
  delete from public.tab_captacao_fila where loja_id = p_loja_id and status = 'simulado';
  for r in select * from jsonb_array_elements(p_itens) loop
    select * into v_lead from public.tab_captacao_lead where id = (r->>'lead_id')::bigint and loja_id = p_loja_id and status = 'novo';
    if v_lead.id is null then continue; end if;
    if exists (select 1 from public.tab_captacao_bloqueio b where b.loja_id = p_loja_id and b.telefone = v_lead.telefone) then continue; end if;
    insert into public.tab_captacao_fila (loja_id, lead_id, modelo_id, texto, agendado_para, status, simulado)
    values (p_loja_id, v_lead.id, nullif(r->>'modelo_id', '')::bigint, left(coalesce(r->>'texto', ''), 900), (r->>'agendado_para')::timestamptz, 'simulado', true);
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('simulados', v_n, 'enviados', 0);
end $$;

-- ── 9) permissões ────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'app_captacao_config_ler(bigint)', 'app_captacao_config_salvar(bigint, jsonb)',
    'app_captacao_modelo_salvar(bigint, bigint, text, text, boolean)', 'app_captacao_importar(bigint, date, jsonb)',
    'app_captacao_resumo(bigint)', 'app_captacao_listar(bigint, text, text, text, text, integer)',
    'app_captacao_bloquear(bigint, text, text)', 'app_captacao_marcar(bigint, bigint, text, text)',
    'app_captacao_gerar_fila_simulada(bigint, jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ── 10) validação ────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['tab_captacao_lead','tab_captacao_bloqueio','tab_captacao_config','tab_captacao_modelo','tab_captacao_fila'] loop
    if to_regclass('public.' || t) is null then raise exception 'validação 319: tabela % não criada.', t; end if;
    if has_table_privilege('authenticated', 'public.' || t, 'insert') or has_table_privilege('anon', 'public.' || t, 'select') then
      raise exception 'validação 319: % não pode ser acessada direto por authenticated/anon.', t;
    end if;
  end loop;
  if not exists (select 1 from pg_trigger where tgname = 'trg_captacao_sync_crm') then
    raise exception 'validação 319: trigger de opt-out não criada.';
  end if;
  if exists (select 1 from public.tab_captacao_config where envio_ativo is true) then
    raise exception 'validação 319: nenhuma captação pode nascer com envio ativo.';
  end if;
end $$;

notify pgrst, 'reload schema';
