-- ════════════════════════════════════════════════════════════
--  253 — WhatsApp: nenhuma mensagem sem resposta + juntar pedidos
--
--  1) Recuperação de mensagens (servidor/internet/WhatsApp fora do ar):
--     • rotina pg_cron a cada 2 minutos que só CHAMA a Edge Function
--       whatsapp-evolution (evento 'recuperar_mensagens') quando há loja com
--       WhatsApp conectado e robô ligado. A função busca na Evolution as
--       mensagens recebidas nas últimas horas que não chegaram ao sistema e as
--       responde (pedindo desculpas pela demora), e reprocessa mensagens que
--       chegaram mas ficaram sem resposta;
--     • tab_whatsapp_conversa.recuperado_em: última tentativa de recuperação
--       da conversa (evita responder duas vezes a mesma mensagem);
--     • tab_whatsapp_mensagem.envio_falhou_em: resposta/aviso que não saiu
--       (WhatsApp fora do ar) — a recuperação reenvia quando ele volta.
--  2) Juntar pedidos (cliente pede mais coisas e escolhe incluir no pedido
--     que ainda não foi para o preparo):
--     • whatsapp_precificar_itens(): calcula os itens com o MESMO preço da
--       criação de pedido (pub_criar_pedido_v2: promoções, opções, adicionais)
--       simulando um pedido dentro de um bloco que é desfeito — nada é gravado.
--       Só o service_role (Edge Function) executa. A inclusão no pedido é feita
--       pela função, que confere status/pagamento antes de gravar.
--  Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- select cron.unschedule(jobid) from cron.job where jobname = 'pp-whatsapp-recuperar-mensagens';
-- drop function if exists public.whatsapp_disparar_recuperacao();
-- drop function if exists public.whatsapp_precificar_itens(bigint, jsonb, text);
-- drop index if exists public.tab_whatsapp_mensagem_envio_falhou_idx;
-- alter table public.tab_whatsapp_mensagem drop column if exists envio_falhou_em;
-- alter table public.tab_whatsapp_conversa drop column if exists recuperado_em;

alter table public.tab_whatsapp_conversa
  add column if not exists recuperado_em timestamptz;

comment on column public.tab_whatsapp_conversa.recuperado_em is
  'Última recuperação automática (mensagem que ficou sem resposta por queda do servidor/internet/WhatsApp).';

alter table public.tab_whatsapp_mensagem
  add column if not exists envio_falhou_em timestamptz;

comment on column public.tab_whatsapp_mensagem.envio_falhou_em is
  'Envio para o WhatsApp falhou (servidor/WhatsApp fora do ar). A recuperação reenvia e limpa.';

create index if not exists tab_whatsapp_mensagem_envio_falhou_idx
  on public.tab_whatsapp_mensagem (loja_id, id) where envio_falhou_em is not null;

-- ── 1) Recuperação: chama a função a cada 2 min (só com WhatsApp conectado) ──
create or replace function public.whatsapp_disparar_recuperacao()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_secret text;
  v_url    text;
begin
  if not exists (select 1 from public.tab_whatsapp_config f where f.status = 'conectado' and f.robo_ativo) then
    return;
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'whatsapp_webhook_secret';
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'whatsapp_function_url';
  if coalesce(v_secret, '') = '' or coalesce(v_url, '') = '' then
    return; -- Vault não configurado neste ambiente.
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := jsonb_build_object('evento', 'recuperar_mensagens'),
    timeout_milliseconds := 120000
  );
exception when others then
  return; -- recuperação nunca derruba nada
end;
$$;

revoke all on function public.whatsapp_disparar_recuperacao() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'pp-whatsapp-recuperar-mensagens';
    perform cron.schedule('pp-whatsapp-recuperar-mensagens', '*/2 * * * *', 'select public.whatsapp_disparar_recuperacao()');
  end if;
end $$;

-- ── 2) Preço dos itens para incluir num pedido existente (simulação) ──
-- Usa a própria pub_criar_pedido_v2 dentro de um bloco com EXCEPTION: o pedido
-- simulado é desfeito (rollback do sub-bloco), só o JSON dos itens já
-- precificados sobra na variável. Tenta as formas de receber/pagar até uma
-- aceita pela loja; pedido mínimo não se aplica a um complemento (simula com
-- quantidade maior e devolve a quantidade pedida — o preço é por unidade).
create or replace function public.whatsapp_precificar_itens(p_loja_id bigint, p_itens jsonb, p_telefone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tel      text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_sim      jsonb := p_itens;
  v_id       text;
  v_itens    jsonb;
  v_tipo     text;
  v_forma    text;
  v_msg      text;
  v_ultimo   text;
  v_escalou  boolean := false;
  v_saida    jsonb := '[]'::jsonb;
  v_k        integer;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'PPV2: Item inválido.';
  end if;

  <<tentativas>>
  for v_tipo in select unnest(array['retirada', 'entrega', 'local']) loop
    for v_forma in select unnest(array['dinheiro', 'pix', 'cartao']) loop
      loop
        begin
          v_id := public.pub_criar_pedido_v2(
            p_loja_id => p_loja_id, p_canal => 'externo', p_itens => v_sim,
            p_comanda => 'EXT-' || right(v_tel, 6), p_cliente => 'Cliente', p_telefone => v_tel,
            p_tipo_entrega => v_tipo, p_forma_pagamento_id => v_forma,
            p_observacao_pedido => 'Simulação de preço (WhatsApp)');
          select itens into v_itens from public.tab_pedidos where id = v_id;
          raise exception using errcode = 'PPSIM', message = 'pp_simulacao_desfeita';
        exception
          when sqlstate 'PPSIM' then
            exit tentativas;
          when others then
            v_msg := sqlerrm;
            -- Problema nos itens (indisponível, opção inválida...): não adianta tentar de novo.
            if v_msg ~ '(Item|Opção|Combo|Fechado|indisponível no momento)' then raise; end if;
            if v_msg ~ 'Pedido mínimo' and not v_escalou then
              v_escalou := true;
              select coalesce(jsonb_agg(jsonb_set(e, '{quantity}', to_jsonb(99))), '[]'::jsonb) into v_sim
                from jsonb_array_elements(p_itens) e;
              continue; -- mesma forma, quantidade maior
            end if;
            v_ultimo := v_msg;
            exit; -- próxima forma de receber/pagar
        end;
      end loop;
    end loop;
  end loop;

  if v_itens is null then
    raise exception '%', coalesce(v_ultimo, 'PPV2: Não foi possível calcular o preço.');
  end if;

  -- Devolve na quantidade pedida, sem a observação da simulação.
  for v_k in 0 .. jsonb_array_length(v_itens) - 1 loop
    v_saida := v_saida || jsonb_build_array(
      ((v_itens -> v_k) - 'orderObservation')
        || jsonb_build_object('quantity', coalesce((p_itens -> v_k -> 'quantity'), (v_itens -> v_k -> 'quantity'))));
  end loop;
  return v_saida;
end;
$$;

revoke all on function public.whatsapp_precificar_itens(bigint, jsonb, text) from public, anon, authenticated;
grant execute on function public.whatsapp_precificar_itens(bigint, jsonb, text) to service_role;
