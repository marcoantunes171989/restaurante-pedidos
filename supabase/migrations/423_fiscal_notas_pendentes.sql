-- ════════════════════════════════════════════════════════════
--  423 — Notas que pedem atenção, de qualquer data
--  A lista (179/181) devolve no máximo 200 notas por vez: uma nota presa atrás
--  das 200 mais recentes sumia dos avisos. Esta leitura traz só as pendentes:
--  reservada, enviada sem resposta, em contingência, com erro, e rejeitada nos
--  últimos 7 dias. Fica fora o número que a SEFAZ confirmou não usado (217) de
--  venda que saiu em contingência: já está resolvido.
--  Só leitura, mesma permissão da lista (app_pode_gerir_loja). Usa o índice
--  idx_lfd_status. Aditiva e idempotente. Requer 180.
-- ════════════════════════════════════════════════════════════

do $$
begin
  if to_regclass('public.loja_fiscal_contingencia') is null then
    raise exception 'precheck 423: aplique a migration 180 antes.';
  end if;
end $$;

create or replace function public.app_fiscal_notas_pendentes(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce(public.app_pode_gerir_loja(p_loja_id), false) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  return jsonb_build_object('ok', true, 'documentos', coalesce((
    select jsonb_agg(x order by x->>'criado_em' desc) from (
      select jsonb_build_object(
        'id', d.id, 'modelo', d.modelo, 'serie', d.serie, 'numero', d.numero, 'ambiente', d.ambiente,
        'status', d.status, 'cstat', d.cstat, 'valor_total', d.valor_total, 'criado_em', d.criado_em, 'tp_emis', d.tp_emis,
        'contingencia', (select jsonb_build_object('prazo', c.prazo, 'vencida', coalesce(c.prazo < now(), false), 'tentativas', c.tentativas,
                                                   'assinada', c.xml_assinado is not null, 'epec_protocolo', c.epec_protocolo)
                           from public.loja_fiscal_contingencia c where c.documento_id = d.id),
        'contingencia_numero', o.numero
      ) x
      from public.loja_fiscal_documento d
      left join lateral (select n.numero from public.loja_fiscal_contingencia c join public.loja_fiscal_documento n on n.id = c.documento_id
                          where c.origem_documento_id = d.id limit 1) o on true
      where d.loja_id = p_loja_id
        and (d.status in ('reservado', 'enviado', 'contingencia', 'erro')
             or (d.status = 'rejeitado' and d.criado_em >= now() - interval '7 days'))
        and not (d.status = 'erro' and d.cstat is not distinct from 217 and o.numero is not null)
      order by d.criado_em desc
      limit 200
    ) t), '[]'::jsonb));
end;
$$;

revoke all on function public.app_fiscal_notas_pendentes(bigint) from public, anon;
grant execute on function public.app_fiscal_notas_pendentes(bigint) to authenticated;

-- Conferência
select to_regprocedure('public.app_fiscal_notas_pendentes(bigint)') is not null as leitura;

-- ════════════════════════════════════════════════════════════
-- Rollback:
-- drop function if exists public.app_fiscal_notas_pendentes(bigint);
