-- ════════════════════════════════════════════════════════════
--  373 — Funil de vendas: liberar demonstração por tempo limitado
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--    • Guarda em perfil.demo_ate até quando o cliente do funil é atendido pelo
--      robô de pedidos da loja (demonstração). Passou a hora, volta ao funil
--      sozinho. 0 minutos encerra na hora. Não envia nada.
--
--  Depende de 372. Idempotente.
--
--  Rollback: drop function if exists public.app_funil_demonstracao(bigint, bigint, integer);
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

create or replace function public.app_funil_demonstracao(p_loja_id bigint, p_lead_id bigint, p_minutos integer)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_ate timestamptz;
begin
  perform public.app_agente_exigir_super();
  if p_minutos is null or p_minutos not between 0 and 240 then raise exception 'Escolha de 0 a 240 minutos.'; end if;
  v_ate := case when p_minutos > 0 then now() + make_interval(mins => p_minutos) end;
  update public.tab_agente_lead
     set perfil = case when v_ate is null then perfil - 'demo_ate' else perfil || jsonb_build_object('demo_ate', v_ate) end,
         atualizado_em = now()
   where id = p_lead_id and loja_id = p_loja_id and estado <> 'encerrado';
  if not found then raise exception 'Cliente não encontrado.'; end if;
  return v_ate;
end $$;

revoke all on function public.app_funil_demonstracao(bigint, bigint, integer) from public, anon;
grant execute on function public.app_funil_demonstracao(bigint, bigint, integer) to authenticated, service_role;
