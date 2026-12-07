-- ════════════════════════════════════════════════════════════
--  288 — Cardápio público: a loja avisa pelo WhatsApp? (sim/não)
--
--  Requer a 285. Roda no HOMOLOGAÇÃO e na PRODUÇÃO; rode primeiro no HOMOLOGAÇÃO.
--
--  Os avisos de status por WhatsApp já existem (migration 239): quando a
--  loja está com o WhatsApp conectado e os avisos ligados, o cliente
--  recebe uma mensagem a cada mudança de status do pedido. O cardápio só
--  não sabia disso para poder avisar o cliente na tela "Pedido recebido".
--
--  Esta migration acrescenta UMA subchave à projeção de config_externo de
--  pub_loja_por_prefixo: avisosWhatsapp (true/false). É só um sim/não:
--  número, instância, chaves e mensagens do WhatsApp continuam fechados.
--  Em ambiente sem a tabela tab_whatsapp_config, devolve false.
--
--  Mesma assinatura, mesmas permissões, nenhuma tabela, coluna ou dado
--  alterado. O resto do corpo é o da 285.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- create or replace function public.pub_loja_por_prefixo(p_prefixo text)
-- returns table(
--   id             bigint,
--   nome           text,
--   prefixo        text,
--   logo_url       text,
--   modo_uso       text,
--   config_externo jsonb,
--   funcionamento  jsonb
-- )
-- language plpgsql
-- stable
-- security definer
-- set search_path = public
-- as $$
-- begin
--   if p_prefixo is null or trim(p_prefixo) = '' then
--     return;
--   end if;
--
--   return query
--     select l.id, l.nome, l.prefixo, l.logo_url, l.modo_uso,
--            jsonb_build_object(
--              'aceitaPedidoExterno', l.config_externo -> 'aceitaPedidoExterno',
--              'consumoLocal',        l.config_externo -> 'consumoLocal',
--              'retirada',            l.config_externo -> 'retirada',
--              'entrega',             l.config_externo -> 'entrega',
--              'pedidoMinimo',        l.config_externo -> 'pedidoMinimo',
--              'pedidoViaWhatsapp',   l.config_externo -> 'pedidoViaWhatsapp',
--              'whatsappNumero',      l.config_externo -> 'whatsappNumero',
--              'whatsappMensagem',    l.config_externo -> 'whatsappMensagem',
--              'pagPix',              l.config_externo -> 'pagPix',
--              'pagCartao',           l.config_externo -> 'pagCartao',
--              'pagDinheiro',         l.config_externo -> 'pagDinheiro',
--              'pagOnline',           l.config_externo -> 'pagOnline',
--              'horarios',            l.config_externo -> 'horarios',
--              -- 285: dados que a loja divulga no cardápio
--              'taxaEntrega',         l.config_externo -> 'taxaEntrega',
--              'tempoEntregaMin',     l.config_externo -> 'tempoEntregaMin',
--              'enderecoLoja',        l.config_externo -> 'enderecoLoja',
--              'telefoneLoja',        l.config_externo -> 'telefoneLoja'
--            ) as config_externo,
--            jsonb_build_object(
--              'unificado',                     l.funcionamento -> 'unificado',
--              'timezone',                       l.funcionamento -> 'timezone',
--              'bloquearForaHorario',            l.funcionamento -> 'bloquearForaHorario',
--              'permitirVisualizarForaHorario',  l.funcionamento -> 'permitirVisualizarForaHorario',
--              'interno',                        l.funcionamento -> 'interno',
--              'externo',                        l.funcionamento -> 'externo'
--            ) as funcionamento
--       from public.tab_lojas l
--      where upper(trim(l.prefixo)) = upper(trim(p_prefixo))
--        and l.ativo = true
--      limit 1;
-- end;
-- $$;
-- notify pgrst, 'reload schema';

begin;

do $pre$
begin
  if not exists (
    select 1 from pg_proc p
     where p.oid = to_regprocedure('public.pub_loja_por_prefixo(text)')
       and position('enderecoLoja' in p.prosrc) > 0
  ) then
    raise exception 'migration 288: pub_loja_por_prefixo não é a versão da 285 — aplique a 285 antes';
  end if;
end;
$pre$;

create or replace function public.pub_loja_por_prefixo(p_prefixo text)
returns table(
  id             bigint,
  nome           text,
  prefixo        text,
  logo_url       text,
  modo_uso       text,
  config_externo jsonb,
  funcionamento  jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_avisos boolean := false;
begin
  if p_prefixo is null or trim(p_prefixo) = '' then
    return;
  end if;

  -- 288: a loja avisa o cliente pelo WhatsApp a cada mudança de status? (WhatsApp conectado
  -- e avisos ligados, migration 239). Sem a tabela do WhatsApp no ambiente, fica "não".
  if to_regclass('public.tab_whatsapp_config') is not null then
    execute
      'select exists (select 1 from public.tab_whatsapp_config c join public.tab_lojas l on l.id = c.loja_id '
      || 'where upper(trim(l.prefixo)) = upper(trim($1)) and l.ativo = true and c.status = ''conectado'' and c.avisos_ativos)'
      into v_avisos using p_prefixo;
  end if;

  return query
    select l.id, l.nome, l.prefixo, l.logo_url, l.modo_uso,
           jsonb_build_object(
             'aceitaPedidoExterno', l.config_externo -> 'aceitaPedidoExterno',
             'consumoLocal',        l.config_externo -> 'consumoLocal',
             'retirada',            l.config_externo -> 'retirada',
             'entrega',             l.config_externo -> 'entrega',
             'pedidoMinimo',        l.config_externo -> 'pedidoMinimo',
             'pedidoViaWhatsapp',   l.config_externo -> 'pedidoViaWhatsapp',
             'whatsappNumero',      l.config_externo -> 'whatsappNumero',
             'whatsappMensagem',    l.config_externo -> 'whatsappMensagem',
             'pagPix',              l.config_externo -> 'pagPix',
             'pagCartao',           l.config_externo -> 'pagCartao',
             'pagDinheiro',         l.config_externo -> 'pagDinheiro',
             'pagOnline',           l.config_externo -> 'pagOnline',
             'horarios',            l.config_externo -> 'horarios',
             -- 285: dados que a loja divulga no cardápio
             'taxaEntrega',         l.config_externo -> 'taxaEntrega',
             'tempoEntregaMin',     l.config_externo -> 'tempoEntregaMin',
             'enderecoLoja',        l.config_externo -> 'enderecoLoja',
             'telefoneLoja',        l.config_externo -> 'telefoneLoja',
             -- 288: só um sim/não; nenhum dado do WhatsApp da loja sai daqui
             'avisosWhatsapp',      to_jsonb(coalesce(v_avisos, false))
           ) as config_externo,
           jsonb_build_object(
             'unificado',                     l.funcionamento -> 'unificado',
             'timezone',                       l.funcionamento -> 'timezone',
             'bloquearForaHorario',            l.funcionamento -> 'bloquearForaHorario',
             'permitirVisualizarForaHorario',  l.funcionamento -> 'permitirVisualizarForaHorario',
             'interno',                        l.funcionamento -> 'interno',
             'externo',                        l.funcionamento -> 'externo'
           ) as funcionamento
      from public.tab_lojas l
     where upper(trim(l.prefixo)) = upper(trim(p_prefixo))
       and l.ativo = true
     limit 1;
end;
$$;

revoke all on function public.pub_loja_por_prefixo(text) from public;
revoke all on function public.pub_loja_por_prefixo(text) from anon, authenticated;
grant execute on function public.pub_loja_por_prefixo(text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true | false
select
  position('avisosWhatsapp' in pg_get_functiondef('public.pub_loja_por_prefixo(text)'::regprocedure)) > 0 as devolve_aviso_whatsapp,
  has_function_privilege('anon', 'public.pub_loja_por_prefixo(text)', 'execute') as cardapio_publico_pode_ler,
  coalesce(has_table_privilege('anon', to_regclass('public.tab_whatsapp_config'), 'select'), false) as navegador_le_config_do_whatsapp;
