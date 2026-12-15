-- ════════════════════════════════════════════════════════════
--  338 — E-mail de confirmação do formulário do site
--
--  Escopo-release: hml
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem autorização
--  humana explícita e sem passar por docs/dev/RELEASE_CHECKLIST.md.
--
--  O QUE FAZ
--      tab_leads.email_confirmacao_em — quando a confirmação foi enviada
--      email_lead_reservar(whatsapp)  — reserva o envio para a função email-lead
--      email_lead_devolver(id)        — desfaz a reserva se o envio falhar
--
--  CONTRA ABUSO (o formulário é público)
--    Só contato gravado há menos de 10 minutos, um e-mail por contato e um
--    por endereço a cada 24 h. O limite de cadastros da 216 continua valendo.
--    Só a função (service_role) executa.
--
--  Depende de 072. Idempotente.
--
--  Rollback:
--    drop function if exists public.email_lead_reservar(text);
--    drop function if exists public.email_lead_devolver(bigint);
--    alter table public.tab_leads drop column if exists email_confirmacao_em;
-- ════════════════════════════════════════════════════════════

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.tab_leads') is null then
    raise exception 'precheck 338: falta tab_leads (072).';
  end if;
end $$;

alter table public.tab_leads add column if not exists email_confirmacao_em timestamptz;

create or replace function public.email_lead_reservar(p_whatsapp text)
returns table (id bigint, nome text, email text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_tel text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
begin
  -- Dois envios ao mesmo tempo: um de cada vez, para não mandar dois e-mails.
  perform pg_advisory_xact_lock(hashtext('email_lead'));
  return query
    update public.tab_leads l set email_confirmacao_em = now()
     where l.id = (select c.id from public.tab_leads c
                    where c.whatsapp = v_tel and c.email is not null and c.email_confirmacao_em is null
                      and c.criado_em > now() - interval '10 minutes'
                      and not exists (select 1 from public.tab_leads o
                                       where lower(o.email) = lower(c.email)
                                         and o.email_confirmacao_em > now() - interval '24 hours')
                    order by c.criado_em desc, c.id desc limit 1)
    returning l.id, l.nome, l.email;
end $$;

create or replace function public.email_lead_devolver(p_id bigint)
returns void language sql security definer set search_path = public as $$
  update public.tab_leads set email_confirmacao_em = null where id = p_id;
$$;

revoke all on function public.email_lead_reservar(text) from public, anon, authenticated;
revoke all on function public.email_lead_devolver(bigint) from public, anon, authenticated;
grant execute on function public.email_lead_reservar(text) to service_role;
grant execute on function public.email_lead_devolver(bigint) to service_role;

notify pgrst, 'reload schema';
