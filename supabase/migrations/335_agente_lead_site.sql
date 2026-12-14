-- ════════════════════════════════════════════════════════════
--  335 — Formulário da landing com aceite entra na fila do agente de vendas
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--      tab_leads.aceite_contato_em  — quando a pessoa marcou o aceite no site
--      pub_criar_lead_com_aceite    — chamada pelo site só com a caixa marcada:
--        grava o lead pela pub_criar_lead (mesma validação e limites da 216),
--        guarda o aceite e, com o agente ligado, põe o número na fila
--        (origem 'site').
--    Sem aceite o site continua chamando pub_criar_lead: nada muda.
--
--  NÃO entra na fila: número que pediu para não ser contatado (nao_contatar
--  da loja do agente ou bloqueio da captação) ou que já está com o agente,
--  com ou sem o nono dígito. Com o agente ligado em mais de uma empresa, vale
--  a de menor id (o lead nunca é duplicado).
--
--  Depende de 072 e 334. Idempotente.
--
--  Rollback:
--    drop function if exists public.pub_criar_lead_com_aceite(text, text, text, text, integer, text);
--    alter table public.tab_leads drop column if exists aceite_contato_em;
--    (a origem 'site' pode continuar aceita em tab_agente_lead)
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_agente_lead') is null then
    raise exception 'precheck 335: rode a migration 334 antes.';
  end if;
  if to_regprocedure('public.pub_criar_lead(text, text, text, text, integer, text)') is null then
    raise exception 'precheck 335: falta pub_criar_lead (072).';
  end if;
end $$;

alter table public.tab_leads add column if not exists aceite_contato_em timestamptz;

alter table public.tab_agente_lead drop constraint if exists tab_agente_lead_origem_check;
alter table public.tab_agente_lead add constraint tab_agente_lead_origem_check
  check (origem in ('whatsapp', 'formulario', 'manual', 'site'));

create or replace function public.pub_criar_lead_com_aceite(
  p_nome text, p_nome_estabelecimento text, p_whatsapp text,
  p_email text default null, p_numero_mesas integer default null, p_origem text default 'landing'
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_tel       text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  v_variantes text[];
  v_loja      bigint;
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
                where c.loja_id = v_loja and c.telefone = any (v_variantes) and c.nao_contatar)
       or exists (select 1 from public.tab_agente_lead l where l.loja_id = v_loja and l.telefone = any (v_variantes)) then
      return;
    end if;
    if to_regclass('public.tab_captacao_bloqueio') is not null then
      if exists (select 1 from public.tab_captacao_bloqueio b
                  where b.telefone = any (v_variantes) or b.telefone = any (select '55' || x from unnest(v_variantes) x)) then
        return;
      end if;
    end if;

    insert into public.tab_agente_lead (loja_id, telefone, nome, estabelecimento, origem, consentimento_em, consentimento_como, proxima_acao_em)
    values (v_loja, v_tel, nullif(split_part(btrim(coalesce(p_nome, '')), ' ', 1), ''),
            nullif(left(btrim(coalesce(p_nome_estabelecimento, '')), 120), ''),
            'site', now(), 'Marcou o aceite no formulário do site', now())
    on conflict (loja_id, telefone) do nothing;
  exception when others then
    return; -- o agente nunca impede o envio do formulário
  end;
end $$;

revoke all on function public.pub_criar_lead_com_aceite(text, text, text, text, integer, text) from public;
grant execute on function public.pub_criar_lead_com_aceite(text, text, text, text, integer, text) to anon, authenticated, service_role;

do $$
begin
  if has_table_privilege('anon', 'public.tab_agente_lead', 'select, insert, update') then
    raise exception 'validação 335: o navegador NÃO deveria acessar tab_agente_lead direto.';
  end if;
end $$;

notify pgrst, 'reload schema';
