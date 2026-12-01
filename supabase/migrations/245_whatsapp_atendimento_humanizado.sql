-- ════════════════════════════════════════════════════════════
--  245 — Atendimento WhatsApp humanizado
--
--  O QUE FAZ:
--    • tab_whatsapp_conversa (colunas novas):
--        nome_preferido     — como o cliente quer ser chamado (pode mudar
--                             a qualquer momento: "pode me chamar de ...").
--        nome_perguntado_em — quando o robô perguntou o nome (1ª conversa).
--        link_enviado_em    — último envio do link do cardápio (para não
--                             repetir o link a cada mensagem).
--        precisa_equipe / precisa_equipe_motivo / precisa_equipe_em —
--                             a IA não soube responder e prometeu verificar
--                             com a equipe; aparece em destaque no
--                             Atendimento WhatsApp até alguém responder.
--    • whatsapp_cliente_contexto(loja, telefone) — nome do cadastro (CRM) e
--      resumo dos pedidos daquele telefone NAQUELA loja, para o atendimento
--      chamar o cliente pelo nome. SECURITY DEFINER e executável SOMENTE
--      pela service_role (Edge Function whatsapp-evolution): o navegador e o
--      cardápio público continuam sem acesso ao nome (proteção da 216).
--
--  NÃO altera: tab_clientes, tab_pedidos, policies existentes, ACL do CRM.
--  Idempotente.
--
--  Rollback:
--    drop function if exists public.whatsapp_cliente_contexto(bigint, text);
--    alter table public.tab_whatsapp_conversa
--      drop column if exists nome_preferido, drop column if exists nome_perguntado_em,
--      drop column if exists link_enviado_em, drop column if exists precisa_equipe,
--      drop column if exists precisa_equipe_motivo, drop column if exists precisa_equipe_em;
--
--  Rode primeiro no HOMOLOGAÇÃO; depois, ao promover, no PRODUÇÃO (após 239/243).
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_whatsapp_conversa') is null then
    raise exception 'precheck 245: rode a migration 239 antes.';
  end if;
  if to_regclass('public.tab_clientes') is null or to_regclass('public.tab_pedidos') is null then
    raise exception 'precheck 245: tab_clientes/tab_pedidos não encontradas.';
  end if;
end $$;

alter table public.tab_whatsapp_conversa
  add column if not exists nome_preferido        text,
  add column if not exists nome_perguntado_em    timestamptz,
  add column if not exists link_enviado_em       timestamptz,
  add column if not exists precisa_equipe        boolean not null default false,
  add column if not exists precisa_equipe_motivo text,
  add column if not exists precisa_equipe_em     timestamptz;

create or replace function public.whatsapp_cliente_contexto(p_loja_id bigint, p_telefone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tel  text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_nome text;
  v_qtd  integer;
  v_ult  record;
begin
  -- Telefone do WhatsApp vem com 55; o cadastro e os pedidos guardam DDD + número.
  if length(v_tel) in (12, 13) and v_tel like '55%' then
    v_tel := substr(v_tel, 3);
  end if;
  if length(v_tel) < 10 or p_loja_id is null then
    return jsonb_build_object('encontrado', false);
  end if;

  select nullif(btrim(c.nome), '') into v_nome
    from public.tab_clientes c
   where c.loja_id = p_loja_id
     and regexp_replace(coalesce(c.telefone, ''), '\D', '', 'g') = v_tel
   order by c.id desc
   limit 1;
  if v_nome = 'Cliente' then v_nome := null; end if;

  select count(*) into v_qtd
    from public.tab_pedidos p
   where p.loja_id = p_loja_id
     and regexp_replace(coalesce(p.cliente_telefone, ''), '\D', '', 'g') = v_tel
     and p.status is distinct from 'cancelado';

  select p.id, p.criado_em, p.itens into v_ult
    from public.tab_pedidos p
   where p.loja_id = p_loja_id
     and regexp_replace(coalesce(p.cliente_telefone, ''), '\D', '', 'g') = v_tel
     and p.status is distinct from 'cancelado'
   order by p.criado_em desc
   limit 1;

  return jsonb_build_object(
    'encontrado', v_nome is not null or v_qtd > 0,
    'nome', v_nome,
    'pedidos_total', coalesce(v_qtd, 0),
    'ultimo_pedido_em', v_ult.criado_em,
    'ultimo_pedido_itens', (
      select coalesce(jsonb_agg(concat(coalesce(i->>'quantity', '1'), 'x ', coalesce(i->>'name', 'Item'))), '[]'::jsonb)
        from jsonb_array_elements(coalesce(v_ult.itens, '[]'::jsonb)) i
    )
  );
end;
$$;
revoke all on function public.whatsapp_cliente_contexto(bigint, text) from public, anon, authenticated;
grant execute on function public.whatsapp_cliente_contexto(bigint, text) to service_role;

do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'tab_whatsapp_conversa' and column_name = 'nome_preferido') then
    raise exception 'validação 245: coluna nome_preferido não criada.';
  end if;
  if has_function_privilege('anon', 'public.whatsapp_cliente_contexto(bigint, text)', 'execute')
     or has_function_privilege('authenticated', 'public.whatsapp_cliente_contexto(bigint, text)', 'execute') then
    raise exception 'validação 245: whatsapp_cliente_contexto NÃO pode ser pública.';
  end if;
end $$;

notify pgrst, 'reload schema';
