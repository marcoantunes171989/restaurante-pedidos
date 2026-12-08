// Gera supabase/migrations/305_write_fence_caixa_cancelar_conta_excludedwriter.sql
// programaticamente: nunca digitar o literal $manifest$ à mão (milhares de
// caracteres) - sempre serializar a partir de server/db-release-write-fence-manifest.js.
// Rode com: node scripts/dev/gerar-migration-305.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import crypto from "node:crypto";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "../..");
const MIGRATIONS_DIR = resolve(root, "supabase/migrations");

const md5 = (text) => crypto.createHash("md5").update(text, "utf8").digest("hex");
const lf = (text) => text.replace(/\r\n/g, "\n");

const { WRITE_FENCE_MANIFEST, computeManifestHash } = await import(pathToFileURL(resolve(root, "server/db-release-write-fence-manifest.js")).href);

const sql293 = lf(readFileSync(resolve(MIGRATIONS_DIR, "293_write_fence_app_entregador_excludedwriters.sql"), "utf8"));

// Corpo da função (prosrc): tudo entre "as $$" e "$$;" que antecede "comment on function".
const bodyMatch = sql293.match(/as \$\$([\s\S]*?)\$\$;\n\n\ncomment on function/);
if (!bodyMatch) throw new Error("corpo do probe não encontrado na 293");
const body293 = bodyMatch[1];

const manifestLiteralRe = /\$manifest\$([\s\S]*?)\$manifest\$::jsonb/;
if (!manifestLiteralRe.test(body293)) throw new Error("literal do manifesto não encontrado no corpo da 293");

const newManifestJson = JSON.stringify(JSON.parse(JSON.stringify(WRITE_FENCE_MANIFEST)));
const newBody = body293.replace(manifestLiteralRe, `$manifest$${newManifestJson}$manifest$::jsonb`);

const oldBodyMd5 = md5(body293);
const newBodyMd5 = md5(newBody);
const manifestHash = computeManifestHash();

console.log("oldBodyMd5 (293, deve bater com 8e932ed1...):", oldBodyMd5);
console.log("newBodyMd5 (305):", newBodyMd5);
console.log("manifestHash (deve ser igual ao da 293):", manifestHash);
console.log("hash igual ao da 293?", manifestHash === "c940690ba9a3e1ff611904e4afe2644e65ad4e4fbcbd8aa4934a805a2446a850");
console.log("excludedWriters.length:", WRITE_FENCE_MANIFEST.excludedWriters.length);

const header = `-- ════════════════════════════════════════════════════════════
--  305 — Write fence (WFC-2): mais 1 escritor fora do escopo (caixa cancela conta com PIN do supervisor).
--
--  Escopo-release: hml
--
--  Depende da 162/164/169/240/256/262/264/280/287/290/293 (probe), que são
--  HML-only — por isso esta migration também fica só em HML por enquanto.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: a migration 304 cria app_caixa_cancelar_conta(text[], text, text)
--  (security definer), que grava em tab_pedidos (status 'cancelado' + motivo)
--  depois de conferir no servidor o PIN do supervisor / fiscal de caixa.
--  Decisão do usuário (07/12/2026): liberar o cancelamento de conta para o caixa
--  com PIN. É escritor de negócio do domínio caixa/fechamento de conta, fora do
--  escopo do PDB-I2D1 (mesmo motivo de app_fechar_conta, Convênio e
--  autorizadores), então esta migration estende excludedWriters com 1 entrada:
--    { "name": "app_caixa_cancelar_conta", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--
--  Só o literal do manifesto muda (de ${WRITE_FENCE_MANIFEST.excludedWriters.length - 1} para ${WRITE_FENCE_MANIFEST.excludedWriters.length} excludedWriters);
--  o resto do corpo do probe é idêntico ao da 293. Não afeta
--  WRITE_FENCE_MANIFEST_HASH (só olha "entries", nenhuma entry tocada).
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    ${oldBodyMd5}  corpo do probe na 293 (literal anterior)
--    ${newBodyMd5}  corpo desta migration (reaplicação idempotente)
--
--  Corpo final do probe: md5(prosrc) = ${newBodyMd5}
--  Manifesto WFC-2 após esta migration (computeManifestHash()):
--    ${manifestHash}
--
--  Ordem: requer o probe da 293 e a 304 (app_caixa_cancelar_conta).
--  Não altera tabelas, triggers, RLS, policies nem função de negócio — só o
--  corpo (read-only, STABLE) de app_db_release_write_coverage_probe().
--
--  Reversível: reaplicar a migration 293 por inteiro (corpo com
--  md5(prosrc) = ${oldBodyMd5}).
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 293 (293_write_fence_app_entregador_excludedwriters.sql) por inteiro
-- ════════════════════════════════════════════════════════════

do $pre$
declare
  v_oid oid;
  v_md5 text;
begin
  if to_regprocedure('public.app_db_release_write_coverage_probe()') is null then
    raise exception 'migration 305: precheck — app_db_release_write_coverage_probe() ausente (aplique 162/164/169/240/256/262/264/280/287/290/293 antes)';
  end if;

  v_oid := to_regprocedure('public.app_db_release_write_coverage_probe()');
  select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 not in ('${oldBodyMd5}', '${newBodyMd5}') then
    raise exception 'migration 305: pré-imagem desconhecida do probe (md5 %) — fail-closed', v_md5;
  end if;

  if to_regprocedure('public.app_caixa_cancelar_conta(text[], text, text)') is null then
    raise exception 'migration 305: app_caixa_cancelar_conta(text[], text, text) ausente — aplique 304 antes';
  end if;
end;
$pre$;

create or replace function public.app_db_release_write_coverage_probe()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$${newBody}$$;


comment on function public.app_db_release_write_coverage_probe() is
  'RPC server-only, READ-ONLY (STABLE). Prova de cobertura do write fence derivada do catálogo (pg_proc/pg_trigger/pg_class/pg_policy/privilégios): assinatura, SECURITY DEFINER, owner, search_path, fingerprint md5 do corpo, sentinela do guard ANTES da primeira mutação, triggers de tabela, cobertura do registry, funções escritoras NÃO classificadas e privilégio de escrita direta de anon/authenticated. manifestVersion + manifestHash deterministicos; qualquer drift => incompleto. Literal atualizado pela migration 305 (mais 1 excludedWriter classificado: app_caixa_cancelar_conta, da migration 304; ver cabeçalho desta migration).';

revoke all on function public.app_db_release_write_coverage_probe() from public, anon, authenticated, service_role;
grant execute on function public.app_db_release_write_coverage_probe() to service_role;
alter function public.app_db_release_write_coverage_probe() owner to postgres;

do $$
declare
  v_probe jsonb;
  v_reason text;
begin
  v_probe := public.app_db_release_write_coverage_probe();
  if v_probe ->> 'manifestVersion' is distinct from 'WFC-2' then
    raise exception 'postcheck 305: manifestVersion inesperado (%).', v_probe ->> 'manifestVersion';
  end if;
  if v_probe ->> 'manifestHash' is distinct from '${manifestHash}' then
    raise exception 'postcheck 305: manifestHash não bate com o manifesto JS atual (esperado %, obtido %).',
      '${manifestHash}', v_probe ->> 'manifestHash';
  end if;
  if (v_probe -> 'missingPaths') @> '["RPC:app_alternar_loja_usuarios/2"]'::jsonb then
    raise exception 'postcheck 305: RPC:app_alternar_loja_usuarios/2 ausente no probe.';
  end if;
  select u into v_reason
  from jsonb_array_elements_text(v_probe -> 'unverifiedPaths') as u
  where u like 'RPC:app_alternar_loja_usuarios/2:%'
  limit 1;
  if v_reason is not null then
    raise exception 'postcheck 305: RPC:app_alternar_loja_usuarios/2 não verificado pelo probe (%).', v_reason;
  end if;
  if jsonb_array_length(coalesce(v_probe -> 'missingPaths', '[]'::jsonb)) <> 0 then
    raise exception 'postcheck 305: missingPaths deveria estar vazio (%).', v_probe -> 'missingPaths';
  end if;
end $$;
`;

writeFileSync(resolve(MIGRATIONS_DIR, "305_write_fence_caixa_cancelar_conta_excludedwriter.sql"), header, "utf8");
console.log("escrito:", resolve(MIGRATIONS_DIR, "305_write_fence_caixa_cancelar_conta_excludedwriter.sql"));
