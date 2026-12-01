-- ════════════════════════════════════════════════════════════
--  248 — Origem 'whatsapp' gravada NA CRIAÇÃO do pedido.
--
--  A 247 previa que a Edge Function marcasse a origem depois de criar o
--  pedido, mas tab_pedidos é protegida contra alteração direta (write
--  fence) e o UPDATE não passa. O pedido feito pela conversa já leva a
--  observação "Pedido via WhatsApp" (gerada pela Edge Function
--  whatsapp-evolution): o mesmo trigger BEFORE INSERT do número curto passa a
--  marcar origem = 'whatsapp' quando encontra essa observação.
--  Também marca os pedidos de teste já feitos pela conversa (mensagens da IA
--  com pedido_id), sem nunca quebrar a migration.
--  Idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
-- create or replace function public.fn_pedido_numero_curto() returns trigger language plpgsql security definer set search_path = public as $$
-- declare v_tz text; v_dia date;
-- begin
-- if new.loja_id is null or new.numero is not null then return new; end if;
-- select nullif(trim(l.funcionamento ->> 'timezone'), '') into v_tz from public.tab_lojas l where l.id = new.loja_id;
-- begin v_dia := (coalesce(new.criado_em, now()) at time zone coalesce(v_tz, 'America/Sao_Paulo'))::date;
-- exception when others then v_dia := (coalesce(new.criado_em, now()) at time zone 'America/Sao_Paulo')::date; end;
-- perform pg_advisory_xact_lock(hashtextextended('pp_pedido_numero:' || new.loja_id || ':' || v_dia, 0));
-- select coalesce(max(p.numero), 0) + 1 into new.numero from public.tab_pedidos p where p.loja_id = new.loja_id and p.numero_dia = v_dia;
-- new.numero_dia := v_dia; return new;
-- exception when others then new.numero := null; new.numero_dia := null; return new;
-- end; $$;
-- revoke all on function public.fn_pedido_numero_curto() from public, anon, authenticated;

create or replace function public.fn_pedido_numero_curto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tz  text;
  v_dia date;
begin
  -- Origem WhatsApp: observação padrão do pedido feito pela conversa.
  if new.origem is null and exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(new.itens) = 'array' then new.itens else '[]'::jsonb end) it
     where it ->> 'orderObservation' ilike '%via WhatsApp%'
  ) then
    new.origem := 'whatsapp';
  end if;

  if new.loja_id is null or new.numero is not null then
    return new;
  end if;
  select nullif(trim(l.funcionamento ->> 'timezone'), '') into v_tz
    from public.tab_lojas l where l.id = new.loja_id;
  begin
    v_dia := (coalesce(new.criado_em, now()) at time zone coalesce(v_tz, 'America/Sao_Paulo'))::date;
  exception when others then
    v_dia := (coalesce(new.criado_em, now()) at time zone 'America/Sao_Paulo')::date;
  end;
  perform pg_advisory_xact_lock(hashtextextended('pp_pedido_numero:' || new.loja_id || ':' || v_dia, 0));
  select coalesce(max(p.numero), 0) + 1 into new.numero
    from public.tab_pedidos p
   where p.loja_id = new.loja_id and p.numero_dia = v_dia;
  new.numero_dia := v_dia;
  return new;
exception when others then
  -- Numeração nunca pode impedir um pedido: sem número, a tela mostra o PED-.
  new.numero := null;
  new.numero_dia := null;
  return new;
end;
$$;
revoke all on function public.fn_pedido_numero_curto() from public, anon, authenticated;

-- Pedidos já feitos pela conversa (antes desta migration): marca a origem.
-- Se a proteção de escrita recusar, só avisa — a migration segue.
do $$
begin
  update public.tab_pedidos p
     set origem = 'whatsapp'
   where p.origem is null
     and p.id in (select m.pedido_id from public.tab_whatsapp_mensagem m where m.origem = 'ia' and m.pedido_id is not null);
exception when others then
  raise notice 'origem dos pedidos antigos não marcada: %', sqlerrm;
end $$;
