-- ════════════════════════════════════════════════════════════
--  413 — IBPT automático sem token: tabela do estado buscada por API
--  Escopo-release: prod
--
--  Loja com a integração em "Sim" passa a usar a tabela do estado dela, buscada todo dia numa API pública
--  de terceiro (api-ibpt.seunegocionanuvem.com.br) que republica a tabela do IBPT. Sem token e sem digitação.
--  Ordem na nota: 1) token próprio da loja (405); 2) esta tabela automática; 3) tabela importada à mão (190).
--  Loja em "Não" nunca usa a automática: por isso ela fica separada da tabela importada.
--  Proteções: só entra tabela completa, com alíquotas de 0 a 100, nunca mais antiga que a atual e nunca diferente
--  da tabela oficial importada quando a versão é a mesma. Tabela vencida é guardada, mas não vai para a nota.
--  Depende das 190, 405, 406 e 410. Aditiva e idempotente.
-- ════════════════════════════════════════════════════════════

-- Rollback:
--   create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
--   returns jsonb language plpgsql stable security definer set search_path = public as $$
--   declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[];
--   begin
--     if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
--     select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
--     if not found or not i.integrar or i.vault_secret_id is null then
--       return jsonb_build_object('ok', true, 'ligado', false, 'integrar', coalesce(i.integrar, true), 'temToken', i.vault_secret_id is not null);
--     end if;
--     v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
--     v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
--     select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
--     return jsonb_build_object('ok', true, 'ligado', true, 'integrar', true, 'temToken', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
--       'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
--       'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim');
--   end;
--   $$;
--   create or replace function public.fiscal_disparar_ibpt()
--   returns void language plpgsql security definer set search_path = public as $$
--   declare v_url text; v_secret text;
--   begin
--     if cardinality(public.app_fiscal_ibpt_lojas_pendentes(1)) = 0 then return; end if;
--     select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'sefaz_monitor_url';
--     select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'sefaz_monitor_secret';
--     if coalesce(v_secret, '') = '' then select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'release_executor_secret'; end if;
--     if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then return; end if;
--     perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-sefaz-monitor-secret', v_secret),
--       body := jsonb_build_object('acao', 'fiscal_ibpt_rotina'), timeout_milliseconds := 50000);
--   exception when others then
--     return;
--   end $$;
--   drop function if exists public.app_fiscal_ibpt_auto_gravar(text, jsonb, jsonb, text);
--   drop function if exists public.app_fiscal_ibpt_auto_pendentes(integer);
--   drop function if exists public.app_fiscal_ibpt_auto_situacao(bigint);
--   drop function if exists public.app_fiscal_ibpt_auto_da_loja(bigint, text[]);
--   drop table if exists public.fiscal_ibpt_auto;

-- Sem begin/commit explícitos (executor de PROD roda via EXECUTE — ver 237).

do $$
begin
  if to_regprocedure('public.app_fiscal_ibpt_integrar(bigint, boolean)') is null or to_regclass('public.fiscal_ibpt_tabela') is null then
    raise exception 'precheck 413: aplique as migrations 190, 405, 406 e 410 antes.';
  end if;
end $$;

-- Dado público por estado (não é de nenhuma loja): por isso não tem loja_id.
create table if not exists public.fiscal_ibpt_auto (
  uf              text primary key check (uf ~ '^[A-Z]{2}$'),
  versao          text,
  fonte           text,
  vigencia_inicio date,
  vigencia_fim    date,
  qtd_ncm         integer,
  dados           jsonb check (dados is null or jsonb_typeof(dados) = 'object'),
  atualizado_em   timestamptz,
  tentativa_em    timestamptz not null default now(),
  erro            text
);
alter table public.fiscal_ibpt_auto enable row level security;
revoke all on table public.fiscal_ibpt_auto from public, anon, authenticated;

-- Guarda a tabela do estado, ou só o erro da tentativa. Recusa mantém a tabela que já existia.
create or replace function public.app_fiscal_ibpt_auto_gravar(p_uf text, p_meta jsonb, p_ncm jsonb, p_erro text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_erro text := nullif(left(p_erro, 60), ''); v_ini date; v_fim date; v_versao text; v_qtd integer; v_ruins integer; a public.fiscal_ibpt_auto%rowtype;
begin
  if p_uf !~ '^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$' then return jsonb_build_object('ok', false, 'code', 'UF_INVALIDA'); end if;
  select * into a from public.fiscal_ibpt_auto where uf = p_uf for update;
  if v_erro is null then
    begin
      v_ini := (p_meta ->> 'vigenciaInicio')::date; v_fim := (p_meta ->> 'vigenciaFim')::date; v_versao := trim(p_meta ->> 'versao');
    exception when others then v_erro := 'FORMATO_INVALIDO';
    end;
  end if;
  if v_erro is null and (v_ini is null or v_fim is null or v_ini > v_fim or coalesce(v_versao, '') !~ '^[0-9]{2}\.[0-9]\.[A-Z]{1,2}$' or jsonb_typeof(p_ncm) is distinct from 'object') then v_erro := 'FORMATO_INVALIDO'; end if;
  if v_erro is null and a.vigencia_fim > v_fim then v_erro := 'VIGENCIA_ANTERIOR'; end if;
  if v_erro is null then
    select count(*), count(*) filter (where k.key !~ '^[0-9]{8}$' or exists (select 1 from unnest(array['nf', 'imp', 'est', 'mun']) c
             where case when jsonb_typeof(k.value -> c) = 'number' then not ((k.value ->> c)::numeric between 0 and 100) else true end))
      into v_qtd, v_ruins from jsonb_each(p_ncm) k;
    if v_qtd < 9000 then v_erro := 'POUCOS_NCM'; elsif v_ruins > 0 then v_erro := 'ALIQUOTA_INVALIDA'; end if;
  end if;
  if v_erro is null and exists (select 1 from public.fiscal_ibpt_tabela t cross join lateral jsonb_each(t.dados) o join lateral (select p_ncm -> o.key as v) n on n.v is not null
      where t.uf = p_uf and t.versao = v_versao and exists (select 1 from unnest(array['nf', 'imp', 'est', 'mun']) c where (o.value ->> c)::numeric is distinct from (n.v ->> c)::numeric)) then
    v_erro := 'DIFERENTE_DA_OFICIAL';
  end if;
  if v_erro is not null then
    insert into public.fiscal_ibpt_auto (uf, tentativa_em, erro) values (p_uf, now(), v_erro) on conflict (uf) do update set tentativa_em = now(), erro = excluded.erro;
    return jsonb_build_object('ok', false, 'code', v_erro);
  end if;
  insert into public.fiscal_ibpt_auto (uf, versao, fonte, vigencia_inicio, vigencia_fim, qtd_ncm, dados, atualizado_em, tentativa_em, erro)
  values (p_uf, v_versao, nullif(left(p_meta ->> 'fonte', 120), ''), v_ini, v_fim, v_qtd, p_ncm, now(), now(), null)
  on conflict (uf) do update set versao = excluded.versao, fonte = excluded.fonte, vigencia_inicio = excluded.vigencia_inicio, vigencia_fim = excluded.vigencia_fim,
    qtd_ncm = excluded.qtd_ncm, dados = excluded.dados, atualizado_em = now(), tentativa_em = now(), erro = null;
  return jsonb_build_object('ok', true, 'qtd', v_qtd);
end;
$$;

-- Estados das lojas ativas em "Sim" que ainda não foram conferidos hoje (loja nova entra sozinha).
-- Falha de comunicação tenta de novo na outra hora; tabela vencida, a cada três horas até sair a nova.
create or replace function public.app_fiscal_ibpt_auto_pendentes(p_limite integer default 27)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x.uf), '{}') from (
    select u.uf from (select distinct public.app_fiscal_ibpt_uf_da_loja(l.id) as uf from public.tab_lojas l
                       where l.ativo is not false and not exists (select 1 from public.loja_fiscal_ibpt i where i.loja_id = l.id and not i.integrar)) u
      left join public.fiscal_ibpt_auto t on t.uf = u.uf
     where u.uf ~ '^[A-Z]{2}$' and (t.uf is null
        or (t.tentativa_em at time zone 'America/Sao_Paulo')::date < (now() at time zone 'America/Sao_Paulo')::date
        or (t.erro = 'INDISPONIVEL' and t.tentativa_em < now() - interval '50 minutes')
        or (t.vigencia_fim < (now() at time zone 'America/Sao_Paulo')::date and t.tentativa_em < now() - interval '170 minutes'))
     order by t.tentativa_em nulls first limit greatest(1, least(p_limite, 27))) x;
$$;

-- Para o botão "Atualizar agora": o estado da loja e se já foi conferido há menos de 10 minutos.
create or replace function public.app_fiscal_ibpt_auto_situacao(p_loja_id bigint)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('uf', u.uf, 'versao', t.versao, 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY'), 'vencida', t.vigencia_fim < (now() at time zone 'America/Sao_Paulo')::date,
           'recente', coalesce(t.erro is null and t.tentativa_em > now() - interval '10 minutes', false))
    from (select public.app_fiscal_ibpt_uf_da_loja(p_loja_id) as uf) u left join public.fiscal_ibpt_auto t on t.uf = u.uf;
$$;

-- Alíquotas dos NCM da venda, no formato do emissor. Nulo = loja em "Não", sem tabela ou tabela fora da validade.
create or replace function public.app_fiscal_ibpt_auto_da_loja(p_loja_id bigint, p_ncms text[])
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'meta', jsonb_build_object('uf', t.uf, 'versao', t.versao, 'chave', '', 'fonte', coalesce(t.fonte, ''), 'vigenciaInicio', to_char(t.vigencia_inicio, 'DD/MM/YYYY'), 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY')),
    'ncm', coalesce((select jsonb_object_agg(c, t.dados -> c) from (select distinct c from unnest(p_ncms) c) d where t.dados ? c), '{}'::jsonb))
    from public.fiscal_ibpt_auto t
   where t.uf = public.app_fiscal_ibpt_uf_da_loja(p_loja_id) and t.dados is not null
     and (now() at time zone 'America/Sao_Paulo')::date between t.vigencia_inicio and t.vigencia_fim
     and not exists (select 1 from public.loja_fiscal_ibpt i where i.loja_id = p_loja_id and not i.integrar);
$$;

revoke all on function public.app_fiscal_ibpt_auto_gravar(text, jsonb, jsonb, text) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_auto_pendentes(integer) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_auto_situacao(bigint) from public, anon, authenticated;
revoke all on function public.app_fiscal_ibpt_auto_da_loja(bigint, text[]) from public, anon, authenticated;
grant execute on function public.app_fiscal_ibpt_auto_gravar(text, jsonb, jsonb, text) to service_role;
grant execute on function public.app_fiscal_ibpt_auto_pendentes(integer) to service_role;
grant execute on function public.app_fiscal_ibpt_auto_situacao(bigint) to service_role;
grant execute on function public.app_fiscal_ibpt_auto_da_loja(bigint, text[]) to service_role;

-- Resumo da tela (410) com a situação da tabela automática.
create or replace function public.app_fiscal_ibpt_api_resumo(p_loja_id bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare i public.loja_fiscal_ibpt%rowtype; v_uso text[]; v_tab jsonb; v_falta text[]; v_auto jsonb;
begin
  if not coalesce(public.app_fiscal_pode_configurar(p_loja_id), false) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  select * into i from public.loja_fiscal_ibpt where loja_id = p_loja_id;
  if coalesce(i.integrar, true) then
    v_uso := public.app_fiscal_ibpt_ncms_em_uso(p_loja_id);
    select jsonb_build_object('uf', u.uf, 'versao', t.versao, 'vigenciaFim', to_char(t.vigencia_fim, 'DD/MM/YYYY'), 'vencida', t.vigencia_fim < (now() at time zone 'America/Sao_Paulo')::date,
             'atualizadoEm', t.atualizado_em, 'consultadoEm', t.tentativa_em, 'erro', t.erro, 'emUso', cardinality(v_uso),
             'faltando', case when t.dados is null then '[]'::jsonb else coalesce((select jsonb_agg(c) from unnest(v_uso) c where not t.dados ? c), '[]'::jsonb) end)
      into v_auto from (select public.app_fiscal_ibpt_uf_da_loja(p_loja_id) as uf) u left join public.fiscal_ibpt_auto t on t.uf = u.uf;
  end if;
  if i.loja_id is null or not i.integrar or i.vault_secret_id is null then
    return jsonb_build_object('ok', true, 'ligado', false, 'integrar', coalesce(i.integrar, true), 'temToken', i.vault_secret_id is not null, 'automatica', v_auto);
  end if;
  v_tab := public.app_fiscal_ibpt_da_loja(p_loja_id);
  select coalesce(array_agg(c), '{}') into v_falta from unnest(v_uso) c where not coalesce(v_tab -> 'ncm' ? c, false);
  return jsonb_build_object('ok', true, 'ligado', true, 'integrar', true, 'temToken', true, 'tentativaEm', i.tentativa_em, 'sucessoEm', i.sucesso_em, 'erro', i.erro,
    'emUso', cardinality(v_uso), 'faltando', to_jsonb(v_falta), 'semAliquota', to_jsonb(i.sem_aliquota),
    'versao', v_tab -> 'meta' ->> 'versao', 'vigenciaFim', v_tab -> 'meta' ->> 'vigenciaFim', 'automatica', v_auto);
end;
$$;

-- Mesmo agendamento da 405 (7h23 às 12h23): agora dispara também quando há estado para conferir.
create or replace function public.fiscal_disparar_ibpt()
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  if cardinality(public.app_fiscal_ibpt_lojas_pendentes(1)) = 0 and cardinality(public.app_fiscal_ibpt_auto_pendentes(1)) = 0 then return; end if;
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'sefaz_monitor_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'sefaz_monitor_secret';
  if coalesce(v_secret, '') = '' then select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'release_executor_secret'; end if;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then return; end if; -- Vault não configurado neste ambiente.
  perform net.http_post(url := v_url, headers := jsonb_build_object('Content-Type', 'application/json', 'x-sefaz-monitor-secret', v_secret),
    body := jsonb_build_object('acao', 'fiscal_ibpt_rotina'), timeout_milliseconds := 50000);
exception when others then
  return; -- a atualização nunca derruba nada
end $$;

notify pgrst, 'reload schema';
