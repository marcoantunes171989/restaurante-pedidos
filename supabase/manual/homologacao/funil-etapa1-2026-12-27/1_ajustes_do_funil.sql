-- Funil de vendas, etapa 1: ajustes de DADOS na homologação (rodar DEPOIS da migration 402).
-- PROPOSTA, NÃO EXECUTADA. Só com autorização. Não apaga nada. Pode rodar mais de uma vez.
--
-- 1) Desliga a captação antiga (311) onde o funil divide o número com os pedidos: ela respondia no lugar do robô da loja.
update public.tab_whatsapp_config w set captacao_ativa = false
  from public.tab_agente_config a
 where w.captacao_ativa and (a.config->>'numero_loja_id')::bigint = w.loja_id;

-- 2) Tira do quadro os contatos da base de Presidente Prudente que nunca receberam nem enviaram mensagem.
update public.tab_agente_lead
   set arquivado_em = now(), proxima_acao_em = null
 where origem = 'captacao' and estado = 'a_contatar' and arquivado_em is null
   and lower(cidade) = 'presidente prudente'
   and contatado_em is null and apresentado_em is null and ultima_resposta_em is null;

-- Conferência: captacao_ligada = 0 e arquivados = 90.
select (select count(*) from public.tab_whatsapp_config w join public.tab_agente_config a on (a.config->>'numero_loja_id')::bigint = w.loja_id where w.captacao_ativa) as captacao_ligada,
       (select count(*) from public.tab_agente_lead where arquivado_em is not null) as arquivados;

-- Desfazer: update public.tab_agente_lead set arquivado_em = null where arquivado_em is not null;
--           update public.tab_whatsapp_config set captacao_ativa = true where loja_id = <id da loja>;
