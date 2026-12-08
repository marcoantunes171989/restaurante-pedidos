// Gera supabase/migrations/307_write_fence_localizacao_entregador_excludedwriter.sql a partir da 305:
// mesmo corpo do probe, só o literal do manifesto ganha 1 excludedWriter (app_entregador_localizacao_registrar, 306).
// Uso: node scripts/dev/gerar-307-write-fence.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { functionBodyIn, lf, md5, readMigration } from "../../tests/server/helpers/migration-sql.js";

const ORIGEM = "305_write_fence_caixa_cancelar_conta_excludedwriter.sql";
const DESTINO = "307_write_fence_localizacao_entregador_excludedwriter.sql";
const NOME = "app_db_release_write_coverage_probe";
const ANTERIOR = '{"name":"app_caixa_cancelar_conta","reason":"CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1"}';
const NOVO = '{"name":"app_entregador_localizacao_registrar","reason":"ENTREGA_APP_ENTREGADOR_FORA_DO_ESCOPO_PDB_I2D1"}';

const sql305 = lf(readMigration(ORIGEM));
const md5_305 = md5(functionBodyIn(sql305, NOME));
const inicioPre = sql305.indexOf("do $pre$");
let corpo = sql305.slice(inicioPre);
if (corpo.split(ANTERIOR).length !== 2) throw new Error("literal da 305 não encontrado");
corpo = corpo.replace(ANTERIOR, `${ANTERIOR},${NOVO}`);
corpo = corpo
  .replaceAll("migration 305:", "migration 307:")
  .replace("aplique 162/164/169/240/256/262/264/280/287/290/293 antes", "aplique 162/164/169/240/256/262/264/280/287/290/293/305 antes")
  .replace("if to_regprocedure('public.app_caixa_cancelar_conta(text[], text, text)') is null then",
    "if to_regprocedure('public.app_entregador_localizacao_registrar(double precision, double precision, real, real, real)') is null then")
  .replace("app_caixa_cancelar_conta(text[], text, text) ausente — aplique 304 antes",
    "app_entregador_localizacao_registrar(double precision, double precision, real, real, real) ausente — aplique 306 antes");

const md5_307 = md5(functionBodyIn(corpo, NOME));
corpo = corpo.replace(/v_md5 not in \('[0-9a-f]{32}', '[0-9a-f]{32}'\)/, `v_md5 not in ('${md5_305}', '${md5_307}')`);

const cabecalho = `-- ════════════════════════════════════════════════════════════
--  307 — Write fence (WFC-2): mais 1 escritor fora do escopo (GPS do entregador).
--
--  Escopo-release: hml
--
--  Depende da 162/164/169/240/256/262/264/280/287/290/293/305 (probe), que são
--  HML-only — por isso esta migration também fica só em HML por enquanto.
--
--  PROPOSTA, NÃO EXECUTADA. Não aplicar em DEV/HML/PROD sem
--  autorização humana explícita e sem passar por
--  docs/dev/RELEASE_CHECKLIST.md.
--
--  Motivo: a migration 306 cria app_entregador_localizacao_registrar(double
--  precision, double precision, real, real, real) (security definer), que grava
--  SÓ na tabela nova tab_entregador_localizacao (posição de GPS do entregador
--  durante a entrega). Não grava em tab_pedidos. O teste estático do write fence
--  exige que toda função que escreve em tabela de negócio esteja classificada;
--  é escritor do aplicativo do entregador, fora do escopo do PDB-I2D1 (mesmo
--  motivo de app_entrega_confirmar, da 292), então esta migration estende
--  excludedWriters com 1 entrada:
--    ${NOVO.replace(/"(name|reason)":/g, '"$1": ').replace(/,"/, ', "').replace("{", "{ ").replace(/}$/, " }")}
--
--  Só o literal do manifesto muda (de 58 para 59 excludedWriters);
--  o resto do corpo do probe é idêntico ao da 305. Não afeta
--  WRITE_FENCE_MANIFEST_HASH (só olha "entries", nenhuma entry tocada).
--
--  Pré-imagens aceitas (md5 de pg_proc.prosrc), demais = FAIL-CLOSED:
--    ${md5_305}  corpo do probe na 305 (literal anterior)
--    ${md5_307}  corpo desta migration (reaplicação idempotente)
--
--  Corpo final do probe: md5(prosrc) = ${md5_307}
--
--  Ordem: requer o probe da 305 e a 306 (app_entregador_localizacao_registrar).
--  Não altera tabelas, triggers, RLS, policies nem função de negócio — só o
--  corpo (read-only, STABLE) de app_db_release_write_coverage_probe().
--
--  Reversível: reaplicar a migration 305 por inteiro (corpo com
--  md5(prosrc) = ${md5_305}).
-- Rollback:
-- select 1; -- reverter = reaplicar a migration 305 (${ORIGEM}) por inteiro
-- ════════════════════════════════════════════════════════════

`;
writeFileSync(new URL(`../../supabase/migrations/${DESTINO}`, import.meta.url), cabecalho + corpo);
console.log(DESTINO, "305:", md5_305, "307:", md5_307);
// Conferência rápida: o corpo fora do literal é o mesmo da 305.
const tira = (s) => functionBodyIn(s, NOME).replace(/\$manifest\$[\s\S]*?\$manifest\$::jsonb/g, "_");
if (tira(corpo) !== tira(sql305)) throw new Error("corpo do probe mudou além do literal");
void readFileSync;
