// Gera supabase/migrations/280_write_fence_autorizadores_caixa_excludedwriters.sql
// programaticamente: nunca digitar o literal $manifest$ à mão (milhares de
// caracteres) - sempre serializar a partir de server/db-release-write-fence-manifest.js.
// Rode com: node scripts/dev/gerar-migration-280.mjs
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

const sql264 = lf(readFileSync(resolve(MIGRATIONS_DIR, "264_write_fence_convenio_mesclar_excludedwriter.sql"), "utf8"));

// Corpo da função (prosrc): tudo entre "as $$" e "$$;" que antecede "comment on function".
const bodyMatch = sql264.match(/as \$\$([\s\S]*?)\$\$;\n\n\ncomment on function/);
if (!bodyMatch) throw new Error("corpo do probe não encontrado na 264");
const body264 = bodyMatch[1];

const manifestLiteralRe = /\$manifest\$([\s\S]*?)\$manifest\$::jsonb/;
if (!manifestLiteralRe.test(body264)) throw new Error("literal do manifesto não encontrado no corpo da 264");

const newManifestJson = JSON.stringify(JSON.parse(JSON.stringify(WRITE_FENCE_MANIFEST)));
const newBody = body264.replace(manifestLiteralRe, `$manifest$${newManifestJson}$manifest$::jsonb`);

const oldBodyMd5 = md5(body264);
const newBodyMd5 = md5(newBody);
const manifestHash = computeManifestHash();

console.log("oldBodyMd5 (264, deve bater com o já documentado c56e1523...):", oldBodyMd5);
console.log("newBodyMd5 (280):", newBodyMd5);
console.log("manifestHash (deve ser igual ao da 264):", manifestHash);
console.log("hash igual ao da 264?", manifestHash === "c940690ba9a3e1ff611904e4afe2644e65ad4e4fbcbd8aa4934a805a2446a850");
console.log("excludedWriters.length:", WRITE_FENCE_MANIFEST.excludedWriters.length);

const header = `-- ════════════════════════════════════════════════════════════
--  280 — Write fence (WFC-2): mais 2 escritores fora do escopo (Autorizadores do caixa).
--
--  Escopo-release: hml
--
--  Depende da 162/164/169/240/256/262/264 (probe), que são HML-only — por
--  isso esta migration também fica só em HML por enquanto.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: a migration 276 (autorizadores de caixa — PIN/senha de quem
--  pode liberar ações sensíveis no PDV) cria as RPCs
--  app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean)
--  e app_autorizador_caixa_excluir(bigint) (security definer), que gravam em
--  tab_autorizadores_caixa. O teste estático do write fence exige que toda
--  função que escreve em tabela de negócio esteja classificada no manifesto
--  (server/db-release-write-fence-manifest.js) — como entry, coberta por
--  trigger de tabela, ou em excludedWriters. São escritores de negócio fora
--  do escopo do PDB-I2D1 hoje (mesmo domínio caixa/fechamento de conta de
--  app_fechar_conta e das RPCs do Convênio, já excluídas), então esta
--  migration estende excludedWriters com 2 entradas novas, mesmo motivo já
--  usado para as outras RPCs de caixa:
--    { "name": "app_autorizador_caixa_salvar", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--    { "name": "app_autorizador_caixa_excluir", "reason": "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" }
--
--  164 → 169 → 240 → 256 → 262 → 264 → 280 é uma cadeia de 7 gerações que
--  se verificam entre si (mesmo padrão que a 264 já usa sobre a 262). Só o
--  literal do manifesto muda (de ${WRITE_FENCE_MANIFEST.excludedWriters.length - 2} para ${WRITE_FENCE_MANIFEST.excludedWriters.length} excludedWriters); o resto do
--  corpo do probe é idêntico ao da 264. Não afeta WRITE_FENCE_MANIFEST_HASH
--  (que só olha "entries": continuam as mesmas, nenhuma entry tocada).
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    ${oldBodyMd5}  corpo do probe na 264 (literal anterior)
--    ${newBodyMd5}  corpo desta migration (reaplicação idempotente)
--
--  Corpo final do probe: md5(prosrc) = ${newBodyMd5}
--  Manifesto WFC-2 após esta migration (computeManifestHash()):
--    ${manifestHash}
--  (hash igual ao da 264 — a função computeManifestHash() só considera
--  "entries", não "excludedWriters"; ver server/db-release-write-fence-
--  manifest.js.)
--
--  Ordem: requer 160/162 (app_assert_business_write_allowed), 164, 169,
--  240, 256, 262, 264 (probe) e 276 (RPCs dos autorizadores já existentes).
--  Não altera tabelas, triggers, RLS, policies, pub_criar_pedido_v2 nem
--  qualquer outra função de negócio — só o corpo (read-only, STABLE) de
--  app_db_release_write_coverage_probe().
--
--  Reversível: função STABLE/read-only (o probe não muta nada) —
--  reverter é só reaplicar o CREATE OR REPLACE da migration 264 por
--  inteiro (corpo com md5(prosrc) = ${oldBodyMd5}), sem rodar nada desta
--  migration.
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 264 (264_write_fence_convenio_mesclar_excludedwriter.sql) por inteiro
-- ════════════════════════════════════════════════════════════

do $pre$
declare
  v_oid oid;
  v_md5 text;
begin
  if to_regprocedure('public.app_db_release_write_coverage_probe()') is null then
    raise exception 'migration 280: precheck — app_db_release_write_coverage_probe() ausente (aplique 162/164/169/240/256/262/264 antes)';
  end if;

  v_oid := to_regprocedure('public.app_db_release_write_coverage_probe()');
  select md5(p.prosrc) into v_md5 from pg_proc p where p.oid = v_oid;
  if v_md5 not in ('${oldBodyMd5}', '${newBodyMd5}') then
    raise exception 'migration 280: pré-imagem desconhecida do probe (md5 %) — fail-closed', v_md5;
  end if;

  if to_regprocedure('public.app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean)') is null then
    raise exception 'migration 280: app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean) ausente — aplique 276 antes';
  end if;
  if to_regprocedure('public.app_autorizador_caixa_excluir(bigint)') is null then
    raise exception 'migration 280: app_autorizador_caixa_excluir(bigint) ausente — aplique 276 antes';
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
  'RPC server-only, READ-ONLY (STABLE). Prova de cobertura do write fence derivada do catálogo (pg_proc/pg_trigger/pg_class/pg_policy/privilégios): assinatura, SECURITY DEFINER, owner, search_path, fingerprint md5 do corpo, sentinela do guard ANTES da primeira mutação, triggers de tabela, cobertura do registry, funções escritoras NÃO classificadas e privilégio de escrita direta de anon/authenticated. manifestVersion + manifestHash deterministicos; qualquer drift => incompleto. Literal atualizado pela migration 280 (mais 2 excludedWriters classificados: app_autorizador_caixa_salvar e app_autorizador_caixa_excluir, da migration 276; ver cabeçalho desta migration).';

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
    raise exception 'postcheck 280: manifestVersion inesperado (%).', v_probe ->> 'manifestVersion';
  end if;
  if v_probe ->> 'manifestHash' is distinct from '${manifestHash}' then
    raise exception 'postcheck 280: manifestHash não bate com o manifesto JS atual (esperado %, obtido %).',
      '${manifestHash}', v_probe ->> 'manifestHash';
  end if;
  if (v_probe -> 'missingPaths') @> '["RPC:app_alternar_loja_usuarios/2"]'::jsonb then
    raise exception 'postcheck 280: RPC:app_alternar_loja_usuarios/2 ausente no probe.';
  end if;
  select u into v_reason
  from jsonb_array_elements_text(v_probe -> 'unverifiedPaths') as u
  where u like 'RPC:app_alternar_loja_usuarios/2:%'
  limit 1;
  if v_reason is not null then
    raise exception 'postcheck 280: RPC:app_alternar_loja_usuarios/2 não verificado pelo probe (%).', v_reason;
  end if;
  if jsonb_array_length(coalesce(v_probe -> 'missingPaths', '[]'::jsonb)) <> 0 then
    raise exception 'postcheck 280: missingPaths deveria estar vazio (%).', v_probe -> 'missingPaths';
  end if;
end $$;
`;

writeFileSync(resolve(MIGRATIONS_DIR, "280_write_fence_autorizadores_caixa_excludedwriters.sql"), header, "utf8");
console.log("escrito:", resolve(MIGRATIONS_DIR, "280_write_fence_autorizadores_caixa_excludedwriters.sql"));
