-- ════════════════════════════════════════════════════════════
--  337 — Agente de vendas: apresentação desmarcada volta no funil
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    Quando a apresentação é cancelada (ou o cliente falta), o cartão sai de
--    "Apresentação marcada", volta para "Escolhendo horário" e perde a data
--    prevista. Antes ficava parado na etapa, como se ainda estivesse marcado.
--    Corrige também os cartões que já ficaram assim.
--    Cartão que a equipe levou adiante (ex.: Proposta) não muda.
--
--  Depende de 334. Idempotente. (336 é de outra frente: campanha.)
--
--  Rollback: rodar de novo o bloco "create or replace function
--  public.app_agente_lead_trigger()" da 334.
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_agente_lead') is null then
    raise exception 'precheck 337: rode a migration 334 antes.';
  end if;
end $$;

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

-- Cartões que já ficaram para trás.
update public.tab_crm_oportunidade o
   set etapa_id = nova.id, etapa_desde = now(), previsao_em = null, atualizado_em = now()
  from public.tab_agente_lead l, public.tab_crm_etapa atual, public.tab_crm_etapa nova, public.tab_crm_funil f
 where l.estado = 'parado' and l.oportunidade_id = o.id and l.loja_id = o.loja_id and o.status = 'aberta'
   and atual.id = o.etapa_id and atual.nome = 'Apresentação marcada'
   and f.id = atual.funil_id and f.loja_id = o.loja_id and f.nome = 'Agente de vendas'
   and nova.funil_id = f.id and nova.loja_id = o.loja_id and nova.nome = 'Escolhendo horário';
