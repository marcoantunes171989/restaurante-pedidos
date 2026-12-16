-- ════════════════════════════════════════════════════════════
--  355 — Pedido pago no iFood não avisa "Pagamento aguardando"
--
--  Escopo-release: hml
--
--  O pedido do iFood fica "em aberto" até ser despachado, e ao ficar pronto
--  o aviso de cobrança (064/200) disparava mesmo com o cliente já tendo pago.
--  Dinheiro ou cartão na entrega continuam avisando.
--  Depende da 345 (tab_ifood_pedido). Idempotente: só recria a função do trigger.
--  Rollback: rodar de novo a 200.
-- ════════════════════════════════════════════════════════════
do $$
begin
  if to_regclass('public.tab_ifood_pedido') is null then
    raise exception 'precheck 355: rode antes a migration 345; nada foi alterado.';
  end if;
end $$;

create or replace function public.fn_notificar_pedido_evento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_evento     text;
  v_secret     text;
  v_url        text;
begin
  if tg_op = 'INSERT' then
    if new.status = 'cancelado' or new.loja_id is null then
      return new;
    end if;
    v_evento := 'novo_pedido';
  elsif tg_op = 'UPDATE' then
    if old.status is distinct from 'finalizado'
       and new.status = 'finalizado'
       and new.status_pagamento is distinct from 'pago'
       and new.loja_id is not null
       -- Pago no iFood: não há o que cobrar (a venda é fechada no despacho).
       and not exists (select 1 from public.tab_ifood_pedido i
                        where i.pedido_id = new.id and i.pagamento_tipo = 'online') then
      v_evento := 'caixa_aguardando';
    else
      return new;
    end if;
  else
    return new;
  end if;

  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notif_webhook_secret';
  if v_secret is null then
    return new; -- Vault não configurado ainda — não quebra o pedido, só não notifica.
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notif_function_url';
  v_url := coalesce(nullif(v_url, ''), 'https://rwnzggjxhxnfrhstbxkm.supabase.co/functions/v1/notificacoes-push');

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := jsonb_build_object(
      'evento', v_evento,
      'pedido_id', new.id,
      'loja_id', new.loja_id,
      'old_record', case when tg_op = 'UPDATE' then to_jsonb(old) else null end,
      'new_record', to_jsonb(new)
    )
  );
  return new;
end;
$$;
