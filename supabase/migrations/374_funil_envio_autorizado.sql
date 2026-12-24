-- ════════════════════════════════════════════════════════════
--  374 — Funil de vendas: envio automático da 1ª mensagem a quem autorizou
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • app_funil_autorizar registra como e quando a pessoa autorizou o contato e
--      põe o cartão na fila (proxima_acao_em). Sem forma de autorização, tira da fila.
--    • Não envia nada: quem envia é a rotina do agente, só com o envio automático
--      ligado, em dia útil, dentro do limite do dia e do intervalo.
--
--  Depende de 372. Publicar a função whatsapp-evolution ANTES. Idempotente.
--
--  Rollback: drop function if exists public.app_funil_autorizar(bigint, bigint, text, text);
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create or replace function public.app_funil_autorizar(p_loja_id bigint, p_lead_id bigint, p_como text, p_mensagem text)
returns void language plpgsql security definer set search_path = public as $$
declare v_tel text;
begin
  perform public.app_agente_exigir_super();
  select telefone into v_tel from public.tab_agente_lead
   where id = p_lead_id and loja_id = p_loja_id and estado in ('para_contatar', 'a_contatar');
  if v_tel is null then raise exception 'Este cliente não está em Para contatar.'; end if;
  if p_como is null then
    update public.tab_agente_lead
       set consentimento_em = null, consentimento_como = null, proxima_acao_em = null, atualizado_em = now()
     where id = p_lead_id;
    return;
  end if;
  if p_como not in ('Ligação', 'Visita', 'Indicação aceita pela pessoa', 'A pessoa pediu contato') then
    raise exception 'Escolha como a pessoa autorizou.';
  end if;
  if length(btrim(coalesce(p_mensagem, ''))) not between 1 and 1500 then raise exception 'Escreva a primeira mensagem.'; end if;
  if exists (select 1 from public.tab_whatsapp_crm_contato c where c.loja_id = p_loja_id and c.telefone = v_tel and c.nao_contatar)
     or exists (select 1 from public.tab_captacao_bloqueio b where b.telefone = v_tel) then
    raise exception 'Este cliente pediu para não receber contato.';
  end if;
  update public.tab_agente_lead
     set estado = 'para_contatar', consentimento_em = now(), consentimento_como = p_como,
         mensagem_inicial = btrim(p_mensagem), proxima_acao_em = now(), motivo_equipe = null, atualizado_em = now()
   where id = p_lead_id;
end $$;

revoke all on function public.app_funil_autorizar(bigint, bigint, text, text) from public, anon;
grant execute on function public.app_funil_autorizar(bigint, bigint, text, text) to authenticated, service_role;
