-- ════════════════════════════════════════════════════════════
--  411 — Funil de vendas: base única (limpeza da captação antiga)
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • app_funil_bloquear: "não quero receber contato", pelo telefone, esteja ou não no funil.
--    • Quem marca o aceite no site entra na fila da 1ª mensagem automática (ficava parado).
--    • O funil "Agente de vendas", cópia do Funil de vendas, sai do CRM da loja; os dados ficam.
--    • Remove as funções das telas antigas (captação ativa, agente de vendas, Pipedrive), as
--      3 tabelas da captação antiga e as colunas do Pipedrive. SÓ se estiverem vazias:
--      com qualquer registro, o script para e nada é removido.
--    • Contatos, conversas, agenda, base de CNPJ e lista de bloqueio não mudam.
--
--  Depende de 332, 335, 376 e 402. Idempotente. Já aplicada em HML com o número 406 (renumerada: 406 ficou com o IBPT).
--  Ordem: publicar a função whatsapp-evolution, publicar o site, aplicar esta.
--
--  Rollback: rodar de novo app_crm_funil_quadro e app_crm_funil_iniciar (331), app_crm_pendencias (332),
--  pub_criar_lead_com_aceite (335) e app_agente_formulario_trigger (334); as tabelas e funções removidas voltam pelas 319, 321, 334 e 340.
--    drop function if exists public.app_funil_bloquear(bigint, text);
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
declare t text; v_n bigint;
begin
  if to_regprocedure('public.app_funil_perder(bigint, bigint, text)') is null then
    raise exception 'precheck 411: rode a migration 402 antes.';
  end if;
  foreach t in array array['tab_captacao_fila', 'tab_captacao_modelo', 'tab_captacao_config'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into v_n;
      if v_n > 0 then raise exception 'precheck 411: % tem % registro(s). Nada foi removido.', t, v_n; end if;
    end if;
  end loop;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tab_captacao_lead' and column_name = 'pipedrive_deal_id') then
    execute 'select count(*) from public.tab_captacao_lead where coalesce(pipedrive_person_id::text, pipedrive_deal_id::text) is not null' into v_n;
    if v_n > 0 then raise exception 'precheck 411: há % contato(s) ligados ao Pipedrive. Nada foi removido.', v_n; end if;
  end if;
end $$;

-- ── 1) não receber mais contato ──────────────────────────────
create or replace function public.app_funil_bloquear(p_loja_id bigint, p_telefone text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_tel  text := public.app_crm_chave_telefone(p_telefone);
  v_tels text[];
begin
  perform public.app_agente_exigir_super();
  if v_tel is null then raise exception 'Informe o WhatsApp com DDD.'; end if;
  -- O mesmo celular pode estar gravado com e sem o 9.
  v_tels := array[v_tel, left(v_tel, 2) || right(v_tel, 8), left(v_tel, 2) || '9' || right(v_tel, 8)];
  -- O gatilho da 319 leva para a lista de bloqueio. Se a pessoa escrever VOLTAR, os dois são desfeitos.
  insert into public.tab_whatsapp_crm_contato (loja_id, telefone, funil, nao_contatar) values (p_loja_id, v_tel, 'captacao', true)
  on conflict (loja_id, telefone) do update set nao_contatar = true, atualizado_em = now();
  update public.tab_whatsapp_crm_contato set nao_contatar = true, atualizado_em = now()
   where loja_id = p_loja_id and telefone = any (v_tels) and nao_contatar is not true;
  update public.tab_captacao_lead set status = 'opt_out', status_em = now()
   where loja_id = p_loja_id and telefone = any (v_tels) and status not in ('convertido', 'opt_out');
  update public.tab_agente_agendamento a set status = 'cancelado' from public.tab_agente_lead l
   where l.id = a.lead_id and l.loja_id = p_loja_id and l.telefone = any (v_tels) and l.estado <> 'convertido' and a.status in ('marcado', 'confirmado');
  update public.tab_agente_lead
     set estado = 'encerrado', motivo_perda = 'Pediu para não receber contato', proxima_acao_em = null, motivo_equipe = null, atualizado_em = now()
   where loja_id = p_loja_id and telefone = any (v_tels) and estado <> 'convertido';
  -- Já é cliente: a venda fica, mas nada mais é enviado sozinho.
  update public.tab_agente_lead set proxima_acao_em = null where loja_id = p_loja_id and telefone = any (v_tels) and estado = 'convertido';
end $$;

revoke all on function public.app_funil_bloquear(bigint, text) from public, anon;
grant execute on function public.app_funil_bloquear(bigint, text) to authenticated, service_role;

-- ── 2) aceite no site → fila da 1ª mensagem (versão da 335) ──
create or replace function public.pub_criar_lead_com_aceite(
  p_nome text, p_nome_estabelecimento text, p_whatsapp text,
  p_email text default null, p_numero_mesas integer default null, p_origem text default 'landing'
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_tel       text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_variantes text[];
  v_loja      bigint;
  v_lead      public.tab_agente_lead%rowtype;
begin
  -- Valida, limita e grava; se recusar, nada abaixo acontece.
  perform public.pub_criar_lead(p_nome, p_nome_estabelecimento, p_whatsapp, p_email, p_numero_mesas, p_origem);

  -- Reenvio em 24 h não cria outra linha: o aceite vai para a que já existe.
  update public.tab_leads set aceite_contato_em = coalesce(aceite_contato_em, now())
   where id = (select l.id from public.tab_leads l where l.whatsapp = v_tel order by l.criado_em desc, l.id desc limit 1);

  begin
    if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
    if length(v_tel) not in (10, 11) then return; end if;
    select loja_id into v_loja from public.tab_agente_config where ativo order by loja_id limit 1;
    if v_loja is null then return; end if;

    v_variantes := array[v_tel];
    if length(v_tel) = 11 and substr(v_tel, 3, 1) = '9' then
      v_variantes := v_variantes || (left(v_tel, 2) || substr(v_tel, 4));
    elsif length(v_tel) = 10 and substr(v_tel, 3, 1) in ('6', '7', '8', '9') then
      v_variantes := v_variantes || (left(v_tel, 2) || '9' || substr(v_tel, 3));
    end if;

    if exists (select 1 from public.tab_whatsapp_crm_contato c
                where c.loja_id = v_loja and c.telefone = any (v_variantes) and c.nao_contatar) then
      return;
    end if;
    if to_regclass('public.tab_captacao_bloqueio') is not null then
      if exists (select 1 from public.tab_captacao_bloqueio b
                  where b.telefone = any (v_variantes) or b.telefone = any (select '55' || x from unnest(v_variantes) x)) then
        return;
      end if;
    end if;

    -- Já estava no funil (ex.: base de CNPJ) e agora autorizou: vai para a fila. Em conversa: avisa no cartão.
    select * into v_lead from public.tab_agente_lead l where l.loja_id = v_loja and l.telefone = any (v_variantes) order by l.id limit 1;
    if v_lead.id is not null then
      if v_lead.estado in ('para_contatar', 'a_contatar') then
        update public.tab_agente_lead
           set estado = 'para_contatar', origem = 'site', consentimento_em = now(), consentimento_como = 'Marcou o aceite no formulário do site',
               nome = coalesce(nullif(split_part(btrim(coalesce(p_nome, '')), ' ', 1), ''), nome),
               mensagem_inicial = null, arquivado_em = null, followups = 0, motivo_equipe = null, proxima_acao_em = now(), atualizado_em = now()
         where id = v_lead.id;
      else
        -- O número do formulário não é confirmado: quem foi encerrado volta para uma pessoa decidir, sem envio sozinho.
        update public.tab_agente_lead
           set estado = case when estado = 'encerrado' then 'humano' else estado end, arquivado_em = null,
               consentimento_em = coalesce(consentimento_em, now()), consentimento_como = coalesce(consentimento_como, 'Marcou o aceite no formulário do site'),
               motivo_equipe = coalesce(motivo_equipe, 'Pediu contato pelo site'), atualizado_em = now()
         where id = v_lead.id;
      end if;
      return;
    end if;

    -- Autorizou no site: entra em Novos contatos já na fila da 1ª mensagem automática.
    insert into public.tab_agente_lead (loja_id, telefone, nome, estabelecimento, mesas, origem, estado, consentimento_em, consentimento_como, proxima_acao_em)
    values (v_loja, v_tel, nullif(split_part(btrim(coalesce(p_nome, '')), ' ', 1), ''),
            nullif(left(btrim(coalesce(p_nome_estabelecimento, '')), 120), ''), case when p_numero_mesas between 1 and 999 then p_numero_mesas end,
            'site', 'para_contatar', now(), 'Marcou o aceite no formulário do site', now())
    on conflict (loja_id, telefone) do nothing;
  exception when others then
    return; -- o agente nunca impede o envio do formulário
  end;
end $$;

revoke all on function public.pub_criar_lead_com_aceite(text, text, text, text, integer, text) from public;
grant execute on function public.pub_criar_lead_com_aceite(text, text, text, text, integer, text) to anon, authenticated, service_role;

-- O formulário do CRM é do cliente da loja (encomenda, evento). Com o funil no mesmo número, não vira contato de vendas.
create or replace function public.app_agente_formulario_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_tel text := regexp_replace(coalesce(new.telefone, ''), '\D', '', 'g');
begin
  if length(v_tel) in (12, 13) and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
  if length(v_tel) not in (10, 11)
     or not exists (select 1 from public.tab_agente_config where loja_id = new.loja_id and ativo and nullif(config->>'numero_loja_id', '') is null)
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

-- ── 3) CRM da loja sem a cópia do funil de vendas ────────────
-- O nome é o que app_agente_lead_trigger usa para criar e achar a cópia.
create or replace function public.app_crm_funil_interno(p_nome text)
returns boolean language sql immutable set search_path = public as $$ select p_nome = 'Agente de vendas' $$;

create or replace function public.app_crm_funil_quadro(p_loja_id bigint, p_funil_id bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_funil bigint;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  select id into v_funil from public.tab_crm_funil
   where loja_id = p_loja_id and (p_funil_id is null or id = p_funil_id) and not public.app_crm_funil_interno(nome)
   order by id limit 1;
  if v_funil is null then
    select id into v_funil from public.tab_crm_funil where loja_id = p_loja_id and not public.app_crm_funil_interno(nome) order by id limit 1;
  end if;

  return jsonb_build_object(
    'funil_id', v_funil,
    'funis', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', f.id, 'nome', f.nome,
                  'etapas', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'cor', e.cor,
                                        'probabilidade', e.probabilidade, 'dias_alerta', e.dias_alerta) order by e.ordem, e.id)
                                        from public.tab_crm_etapa e where e.funil_id = f.id and e.loja_id = p_loja_id), '[]'::jsonb)
                ) order by f.id) from public.tab_crm_funil f where f.loja_id = p_loja_id and not public.app_crm_funil_interno(f.nome)), '[]'::jsonb),
    'motivos', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'ativo', m.ativo) order by m.id)
                           from public.tab_crm_motivo_perda m where m.loja_id = p_loja_id), '[]'::jsonb),
    'oportunidades', coalesce((select jsonb_agg(to_jsonb(o) order by o.etapa_desde)
                           from (select * from public.tab_crm_oportunidade x
                                  where x.loja_id = p_loja_id and x.funil_id = v_funil
                                    and (x.status = 'aberta' or x.fechado_em > now() - interval '90 days')
                                  order by (x.status = 'aberta') desc, x.atualizado_em desc limit 1000) o), '[]'::jsonb));
end $$;

create or replace function public.app_crm_funil_iniciar(p_loja_id bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_funil bigint;
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  perform pg_advisory_xact_lock(hashtext('crm_funil_iniciar'), p_loja_id::int);
  select id into v_funil from public.tab_crm_funil where loja_id = p_loja_id and not public.app_crm_funil_interno(nome) order by id limit 1;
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

create or replace function public.app_crm_pendencias(p_loja_id bigint)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  perform public.app_crm_exigir_gestor(p_loja_id);
  return (select count(*)::int from public.tab_crm_atividade a
            join public.tab_crm_oportunidade o on o.id = a.oportunidade_id and o.loja_id = p_loja_id and o.status = 'aberta'
            join public.tab_crm_funil f on f.id = o.funil_id and not public.app_crm_funil_interno(f.nome)
           where a.loja_id = p_loja_id and a.feita_em is null and a.para <= (now() at time zone 'America/Sao_Paulo')::date);
end $$;

do $$
declare f text;
begin
  foreach f in array array['app_crm_funil_interno(text)', 'app_crm_funil_quadro(bigint, bigint)', 'app_crm_funil_iniciar(bigint)', 'app_crm_pendencias(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ── 4) o que as telas removidas usavam ───────────────────────
drop function if exists public.app_agente_captacao_disponiveis(bigint);
drop function if exists public.app_agente_captacao_sincronizar(bigint, text[], integer);
drop function if exists public.app_agente_captacao_retirar(bigint);
drop function if exists public.app_agente_lead_adicionar(bigint, jsonb);
drop function if exists public.app_agente_agendamento_status(bigint, bigint, text);
drop function if exists public.app_captacao_resumo(bigint);
drop function if exists public.app_captacao_listar(bigint, text, text, text, text, integer);
drop function if exists public.app_captacao_config_ler(bigint);
drop function if exists public.app_captacao_config_salvar(bigint, jsonb);
drop function if exists public.app_captacao_modelo_salvar(bigint, bigint, text, text, boolean);
drop function if exists public.app_captacao_marcar(bigint, bigint, text, text);
drop function if exists public.app_captacao_bloquear(bigint, text, text);
drop function if exists public.app_captacao_gerar_fila_simulada(bigint, jsonb);
drop table if exists public.tab_captacao_fila;
drop table if exists public.tab_captacao_modelo;
drop table if exists public.tab_captacao_config;
alter table public.tab_captacao_lead drop column if exists pipedrive_person_id;
alter table public.tab_captacao_lead drop column if exists pipedrive_deal_id;
alter table public.tab_captacao_lead drop column if exists pipedrive_sync_em;

notify pgrst, 'reload schema';
