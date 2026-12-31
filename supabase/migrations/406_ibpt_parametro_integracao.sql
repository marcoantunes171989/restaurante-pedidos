-- ════════════════════════════════════════════════════════════
--  406 — Parâmetro "Integração com a tabela IBPT" (Sim/Não) por estabelecimento
--  Escopo-release: prod
--
--  Sim: a loja usa a API do IBPT com o token dela e o banco atualiza as alíquotas todo dia.
--  Não: nenhuma consulta é feita e a nota usa a tabela importada do estado. O token fica guardado
--  no Vault para religar sem digitar de novo; para apagar, a tela usa app_fiscal_ibpt_token_remover (405).
--  Toda loja começa em "Não"; as que já conectaram pela 405 ficam em "Sim".
--  Depende da 405. Aditiva e idempotente: não altera produto, regra fiscal nem nota já emitida.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   create or replace function public.app_fiscal_ibpt_token_salvar(p_loja_id bigint, p_token text)
--   returns jsonb language plpgsql security definer set search_path = public, vault as $$
--   declare v_id uuid; v_token text := trim(coalesce(p_token, ''));
--   begin
--     if char_length(v_token) not between 8 and 400 then return jsonb_build_object('ok', false, 'code', 'TOKEN_INVALIDO'); end if;
--     if not exists (select 1 from public.tab_lojas where id = p_loja_id) then return jsonb_build_object('ok', false, 'code', 'LOJA_INVALIDA'); end if;
--     select vault_secret_id into v_id from public.loja_fiscal_ibpt where loja_id = p_loja_id for update;
--     if v_id is not null then
--       perform vault.update_secret(v_id, v_token);
--       update public.loja_fiscal_ibpt set token_em = now(), tentativa_em = null, erro = null where loja_id = p_loja_id;
--     else
--       v_id := vault.create_secret(v_token, format('fiscal/%s/ibpt/%s', p_loja_id, gen_random_uuid()), format('Token do IBPT da loja %s (migration 405)', p_loja_id));
--       insert into public.loja_fiscal_ibpt (loja_id, vault_secret_id) values (p_loja_id, v_id);
--     end if;
--     return jsonb_build_object('ok', true);
--   end;
--   $$;
--   create or replace function public.app_fiscal_ibpt_para_atualizar(p_loja_id bigint, p_forcar boolean default false)
--   returns jsonb language plpgsql stable security definer set search_path = public, vault as $$
--   declare v_token text; v_loja jsonb; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
--   begin
--     select s.decrypted_secret into v_token from public.loja_fiscal_ibpt i join vault.decrypted_secrets s on s.id = i.vault_secret_id where i.loja_id = p_loja_id;
--     if coalesce(v_token, '') = '' then return jsonb_build_object('ok', false, 'code', 'SEM_TOKEN'); end if;
--     v_loja := public.app_fiscal_loja_servidor(p_loja_id);
--     return jsonb_build_object('ok', true, 'token', v_token, 'documento', v_loja ->> 'documento', 'uf', upper(trim(v_loja -> 'emitente' ->> 'uf')),
--       'ncms', coalesce((select jsonb_agg(u.cod order by u.cod) from unnest(public.app_fiscal_ibpt_ncms_em_uso(p_loja_id)) u(cod)
--         where p_forcar or not exists (select 1 from public.loja_fiscal_ibpt_ncm t where t.loja_id = p_loja_id and t.ncm = u.cod
--           and t.uf = upper(trim(v_loja -> 'emitente' ->> 'uf')) and t.vigencia_fim >= v_hoje + 10 and t.consultado_em > now() - interval '7 days')), '[]'::jsonb));
--   end;
--   $$;
--   create or replace function public.app_fiscal_ibpt_lojas_pendentes(p_limite integer default 25)
--   returns bigint[] language sql stable security definer set search_path = public as $$
--     select coalesce(array_agg(x.loja_id), '{}') from (
--       select i.loja_id from public.loja_fiscal_ibpt i join public.tab_lojas l on l.id = i.loja_id and l.ativo is not false
--        where i.tentativa_em is null
--           or (i.tentativa_em at time zone 'America/Sao_Paulo')::date < (now() at time zone 'America/Sao_Paulo')::date
--           or (i.erro = 'INDISPONIVEL' and i.tentativa_em < now() - interval '50 minutes')
--        order by i.tentativa_em nulls first limit greatest(1, least(p_limite, 200))) x;
--   $$;
--   create or replace function public.app_fiscal_ibpt_da_loja(p_loja_id bigint)
--   returns jsonb language sql stable security definer set search_path = public as $$
--     with v as (
--       select t.* from public.loja_fiscal_ibpt_ncm t
--        where t.loja_id = p_loja_id and t.uf = public.app_fiscal_ibpt_uf_da_loja(p_loja_id)
--          and (now() at time zone 'America/Sao_Paulo')::date between t.vigencia_inicio and t.vigencia_fim
--     ), m as (select * from v order by vigencia_fim, consultado_em desc limit 1)
--     select jsonb_build_object(
--       'meta', (select jsonb_build_object('uf', m.uf, 'versao', m.versao, 'chave', coalesce(m.chave, ''), 'fonte', coalesce(m.fonte, ''),
--                  'vigenciaInicio', to_char(m.vigencia_inicio, 'DD/MM/YYYY'), 'vigenciaFim', to_char(m.vigencia_fim, 'DD/MM/YYYY')) from m),
--       'ncm', (select jsonb_object_agg(v.ncm, jsonb_build_object('nf', v.nf, 'imp', v.imp, 'est', v.est, 'mun', v.mun)) from v))
--      where exists (select 1 from v);
--   $$;
--   create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
--   returns jsonb language plpgsql stable security definer set search_path = public as $$
--   declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[];
--   begin
--     if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
--     select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
--     if not found then return jsonb_build_object('ok', true, 'ligado', false); end if;
--     v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
--     v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
--     select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
--     return jsonb_build_object('ok', true, 'ligado', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
--       'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
--       'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim');
--   end;
--   $$;
--   drop function if exists public.app_fiscal_ibpt_integrar(bigint, boolean);
--   delete from public.loja_fiscal_ibpt where vault_secret_id is null;
--   alter table public.loja_fiscal_ibpt alter column vault_secret_id set not null, drop column if exists integrar;
--   notify pgrst, 'reload schema';

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regclass('public.loja_fiscal_ibpt') is null then raise exception 'precheck 406: aplique a migration 405 antes.'; end if;
end $$;

alter table public.loja_fiscal_ibpt add column if not exists integrar boolean not null default true;
-- "Sim" pode ser marcado antes de a loja ter o token.
alter table public.loja_fiscal_ibpt alter column vault_secret_id drop not null;

-- Grava o parâmetro. Quem consulta a API é o servidor, logo depois.
create or replace function public.app_fiscal_ibpt_integrar(p_loja_id bigint, p_integrar boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_token boolean;
begin
  if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  if p_integrar is null then return jsonb_build_object('ok', false, 'code', 'VALOR_INVALIDO'); end if;
  insert into public.loja_fiscal_ibpt as t (loja_id, integrar) values (p_loja_id, p_integrar)
  on conflict (loja_id) do update set integrar = excluded.integrar, tentativa_em = case when excluded.integrar and not t.integrar then null else t.tentativa_em end
  returning vault_secret_id is not null into v_token;
  return jsonb_build_object('ok', true, 'integrar', p_integrar, 'temToken', v_token);
end;
$$;
revoke all on function public.app_fiscal_ibpt_integrar(bigint, boolean) from public, anon;
grant execute on function public.app_fiscal_ibpt_integrar(bigint, boolean) to authenticated;

-- As cinco funções abaixo são as da 405 com o parâmetro respeitado (as permissões continuam as mesmas).
create or replace function public.app_fiscal_ibpt_token_salvar(p_loja_id bigint, p_token text)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid; v_token text := trim(coalesce(p_token, ''));
begin
  if char_length(v_token) not between 8 and 400 then return jsonb_build_object('ok', false, 'code', 'TOKEN_INVALIDO'); end if;
  if not exists (select 1 from public.tab_lojas where id = p_loja_id) then return jsonb_build_object('ok', false, 'code', 'LOJA_INVALIDA'); end if;
  select vault_secret_id into v_id from public.loja_fiscal_ibpt where loja_id = p_loja_id for update;
  if v_id is not null then
    perform vault.update_secret(v_id, v_token);
    update public.loja_fiscal_ibpt set integrar = true, token_em = now(), tentativa_em = null, erro = null where loja_id = p_loja_id;
  else
    v_id := vault.create_secret(v_token, format('fiscal/%s/ibpt/%s', p_loja_id, gen_random_uuid()), format('Token do IBPT da loja %s (migration 405)', p_loja_id));
    insert into public.loja_fiscal_ibpt (loja_id, vault_secret_id, integrar) values (p_loja_id, v_id, true)
      on conflict (loja_id) do update set vault_secret_id = excluded.vault_secret_id, integrar = true, token_em = now(), tentativa_em = null, erro = null;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.app_fiscal_ibpt_para_atualizar(p_loja_id bigint, p_forcar boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public, vault as $$
declare v_token text; v_loja jsonb; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if exists (select 1 from public.loja_fiscal_ibpt where loja_id = p_loja_id and not integrar) then return jsonb_build_object('ok', false, 'code', 'INTEGRACAO_DESLIGADA'); end if;
  select s.decrypted_secret into v_token from public.loja_fiscal_ibpt i join vault.decrypted_secrets s on s.id = i.vault_secret_id where i.loja_id = p_loja_id;
  if coalesce(v_token, '') = '' then return jsonb_build_object('ok', false, 'code', 'SEM_TOKEN'); end if;
  v_loja := public.app_fiscal_loja_servidor(p_loja_id);
  return jsonb_build_object('ok', true, 'token', v_token, 'documento', v_loja ->> 'documento', 'uf', upper(trim(v_loja -> 'emitente' ->> 'uf')),
    'ncms', coalesce((select jsonb_agg(u.cod order by u.cod) from unnest(public.app_fiscal_ibpt_ncms_em_uso(p_loja_id)) u(cod)
      where p_forcar or not exists (select 1 from public.loja_fiscal_ibpt_ncm t where t.loja_id = p_loja_id and t.ncm = u.cod
        and t.uf = upper(trim(v_loja -> 'emitente' ->> 'uf')) and t.vigencia_fim >= v_hoje + 10 and t.consultado_em > now() - interval '7 days')), '[]'::jsonb));
end;
$$;

create or replace function public.app_fiscal_ibpt_lojas_pendentes(p_limite integer default 25)
returns bigint[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.loja_id), '{}') from (
    select i.loja_id from public.loja_fiscal_ibpt i join public.tab_lojas l on l.id = i.loja_id and l.ativo is not false
     where i.integrar and i.vault_secret_id is not null and (i.tentativa_em is null
        or (i.tentativa_em at time zone 'America/Sao_Paulo')::date < (now() at time zone 'America/Sao_Paulo')::date
        or (i.erro = 'INDISPONIVEL' and i.tentativa_em < now() - interval '50 minutes'))
     order by i.tentativa_em nulls first limit greatest(1, least(p_limite, 200))) x;
$$;

create or replace function public.app_fiscal_ibpt_da_loja(p_loja_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  with v as (
    select t.* from public.loja_fiscal_ibpt_ncm t
     where t.loja_id = p_loja_id and exists (select 1 from public.loja_fiscal_ibpt i where i.loja_id = p_loja_id and i.integrar) and t.uf = public.app_fiscal_ibpt_uf_da_loja(p_loja_id)
       and (now() at time zone 'America/Sao_Paulo')::date between t.vigencia_inicio and t.vigencia_fim
  ), m as (select * from v order by vigencia_fim, consultado_em desc limit 1)
  select jsonb_build_object(
    'meta', (select jsonb_build_object('uf', m.uf, 'versao', m.versao, 'chave', coalesce(m.chave, ''), 'fonte', coalesce(m.fonte, ''),
               'vigenciaInicio', to_char(m.vigencia_inicio, 'DD/MM/YYYY'), 'vigenciaFim', to_char(m.vigencia_fim, 'DD/MM/YYYY')) from m),
    'ncm', (select jsonb_object_agg(v.ncm, jsonb_build_object('nf', v.nf, 'imp', v.imp, 'est', v.est, 'mun', v.mun)) from v))
   where exists (select 1 from v);
$$;

create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[];
begin
  if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
  if not found or not i.integrar or i.vault_secret_id is null then
    return jsonb_build_object('ok', true, 'ligado', false, 'integrar', coalesce(i.integrar, false), 'temToken', i.vault_secret_id is not null);
  end if;
  v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
  v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
  select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
  return jsonb_build_object('ok', true, 'ligado', true, 'integrar', true, 'temToken', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
    'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
    'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim');
end;
$$;

notify pgrst, 'reload schema';
