-- ════════════════════════════════════════════════════════════
--  HML — Empresa "Pedido Prime Vendas" (prefixo PPV), só para o agente de vendas
--
--  Só para HOMOLOGAÇÃO (projeto zzixvyspwszewhxzusot). NÃO rodar em PROD.
--  Sem cardápio, usuários, pedidos, fiscal ou WhatsApp (o número é conectado
--  pela tela). O plano é o mesmo da loja de demonstração (PBD), para o módulo
--  WhatsApp ficar liberado. Idempotente: se PPV já existir, não faz nada.
-- ════════════════════════════════════════════════════════════
do $$
declare v_loja bigint;
begin
  if exists (select 1 from public.tab_lojas where upper(prefixo) = 'PPV') then
    raise notice 'Empresa de vendas (PPV) já existe — nada a fazer.';
    return;
  end if;

  insert into public.tab_lojas (nome, prefixo, plano, modo_uso)
  select 'Pedido Prime Vendas', 'PPV', plano, 'interno' from public.tab_lojas where upper(prefixo) = 'PBD'
  returning id into v_loja;
  if v_loja is null then raise exception 'Loja de demonstração (PBD) não encontrada.'; end if;

  insert into public.tab_assinaturas (loja_id, plano_id, status, data_inicio, data_fim, data_trial_fim, preco_mensal, observacoes)
  select v_loja, a.plano_id, a.status, a.data_inicio, a.data_fim, a.data_trial_fim, 0, 'Uso interno: agente de vendas (HML)'
    from public.tab_assinaturas a join public.tab_lojas l on l.id = a.loja_id
   where upper(l.prefixo) = 'PBD' order by a.id desc limit 1;
end $$;

select l.id, l.nome, l.prefixo, l.ativo, a.plano_id, a.status, a.data_fim
  from public.tab_lojas l left join public.tab_assinaturas a on a.loja_id = l.id
 where upper(l.prefixo) = 'PPV';
