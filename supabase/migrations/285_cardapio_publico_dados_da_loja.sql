-- ════════════════════════════════════════════════════════════
--  285 — Cardápio público: dados da loja (taxa e tempo de entrega,
--        endereço e telefone)
--
--  O cardápio externo "Premium" mostra ao cliente a taxa de entrega,
--  o tempo médio de entrega, o endereço e o telefone da loja. Esses
--  valores já são (ou passam a ser) cadastrados pela empresa em
--  Cardápio externo → Entrega e retirada (config_externo), mas a
--  função pública pub_loja_por_prefixo (migration 123) não os devolvia.
--
--  Esta migration só acrescenta 4 subchaves à projeção de
--  config_externo: taxaEntrega, tempoEntregaMin, enderecoLoja e
--  telefoneLoja. São informações que a própria empresa escolhe
--  divulgar no cardápio. Nada mais muda: mesma assinatura, mesmas
--  permissões, nenhuma tabela ou coluna nova, nenhum dado alterado.
--
--  A taxa de entrega é só informativa: o valor do pedido continua
--  sendo calculado pelo servidor como antes (sem somar a taxa).
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- create or replace function public.pub_loja_por_prefixo(p_prefixo text)
-- returns table(id bigint, nome text, prefixo text, logo_url text, modo_uso text, config_externo jsonb, funcionamento jsonb)
-- language plpgsql stable security definer set search_path = public
-- as $$
-- begin
--   if p_prefixo is null or trim(p_prefixo) = '' then
--     return;
--   end if;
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
--              'horarios',            l.config_externo -> 'horarios'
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
begin
  if p_prefixo is null or trim(p_prefixo) = '' then
    return;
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
             'telefoneLoja',        l.config_externo -> 'telefoneLoja'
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

comment on function public.pub_loja_por_prefixo(text) is
  'Resolve a loja pública pelo prefixo (/cardapio?e=PREFIXO). Projeção reduzida — '
  'nunca documento/email_responsavel/licenca_bloqueada/licenca_validade/plano/config_crm. '
  'config_externo/funcionamento projetados por chave explícita (jsonb_build_object), nunca '
  'a coluna inteira. Desde a 285 inclui taxaEntrega, tempoEntregaMin, enderecoLoja e telefoneLoja. '
  'Loja inexistente ou inativa: zero linhas (sem exceção).';

commit;

notify pgrst, 'reload schema';

-- Conferência (não altera nada). Esperado: true | true
select
  position('enderecoLoja' in pg_get_functiondef('public.pub_loja_por_prefixo(text)'::regprocedure)) > 0 as devolve_dados_da_loja,
  has_function_privilege('anon', 'public.pub_loja_por_prefixo(text)', 'execute') as cardapio_publico_pode_ler;
