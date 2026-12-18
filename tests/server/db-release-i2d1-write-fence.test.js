import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ORDER_WRITE_RPCS,
} from "../../server/db-release-write-fence-coverage.js";
import {
  FENCE_ONLY_PATHS,
  REGISTRY_REQUIRED_OPERATION_TYPES,
  REGISTRY_REQUIRED_PATHS,
  REQUIRED_PATH_IDS,
  WRITE_FENCE_ENTRIES,
  WRITE_FENCE_MANIFEST,
  WRITE_FENCE_MANIFEST_HASH,
  WRITE_FENCE_MANIFEST_SUMMARY,
  WRITE_FENCE_MANIFEST_VERSION,
  WRITE_PATHS,
  computeManifestHash,
  manifestCanonicalString,
} from "../../server/db-release-write-fence-manifest.js";
import {
  FENCE_REAPPLY_MIGRATION,
  PROBE_UPDATE_MIGRATION,
  PROD_EXACT_V2_MIGRATION,
  RUNTIME_MIGRATION,
  finalDefinition,
  functionBodyIn,
  guardOf,
  listMigrations,
  manifestLiteralIn,
  md5,
  parseFunctionDefs,
  readMigration,
  root,
  sha256,
  stripComments,
} from "./helpers/migration-sql.js";

// Snapshot INDEPENDENTE (git show do commit 8d2303a, ver fixtures/
// manifest-wfc2-162-historical.md) do manifesto WFC-2 de 78 entradas vigente
// quando a migration 162 foi escrita — não deriva do texto da própria 162.
const MANIFEST_WFC2_162_HISTORICAL = JSON.parse(
  readFileSync(new URL("./fixtures/manifest-wfc2-162-historical.json", import.meta.url), "utf8"),
);

// Snapshot do manifesto WFC-2 de 79 entradas embutido no literal da 164
// (vigente antes da 169 mover RPC:pub_criar_pedido_v2/12 para origin 169).
// Ver fixtures/manifest-wfc2-164-historical.md.
const MANIFEST_WFC2_164_HISTORICAL = JSON.parse(
  readFileSync(new URL("./fixtures/manifest-wfc2-164-historical.json", import.meta.url), "utf8"),
);

// Snapshot do manifesto WFC-2 de 79 entradas embutido no literal da 169
// (vigente antes da 240 corrigir os 9 md5/origin de 212_travas_nas_funcoes.sql
// e classificar os 41 excludedWriters novos). Ver fixtures/manifest-wfc2-169-historical.md.
const MANIFEST_WFC2_169_HISTORICAL = JSON.parse(
  readFileSync(new URL("./fixtures/manifest-wfc2-169-historical.json", import.meta.url), "utf8"),
);

const all = parseFunctionDefs();
// Pré-imagem = migrations ANTERIORES à 162 (não "todas exceto a 162": 166/169
// redefinem pub_criar_pedido_v2 depois e não fazem parte da pré-imagem).
const pre162 = parseFunctionDefs(listMigrations().filter((name) => name < RUNTIME_MIGRATION));
const sql162 = readMigration(RUNTIME_MIGRATION);
const sql163 = readMigration("163_app_alternar_loja_usuarios.sql");
const sql164 = readMigration(PROBE_UPDATE_MIGRATION);
const GUARD_LINES = /\n[ \t]*-- PDB-I2D1 write fence guard \(migration 162\)\n[ \t]*perform public\.app_assert_business_write_allowed\w*\([^)]*\);/;

const nargsOf = (id) => Number(id.split("/").pop());

/** Aridades (nº de argumentos top-level) das chamadas `name(...)` em um texto SQL. */
function callArities(text, name) {
  const arities = [];
  const re = new RegExp(`\\b${name}\\s*\\(`, "gi");
  while (re.exec(text) !== null) {
    let depth = 1;
    let index = re.lastIndex;
    let commas = 0;
    let hasContent = false;
    while (index < text.length && depth > 0) {
      const ch = text[index];
      if (ch === "(" || ch === "[") depth += 1;
      else if (ch === ")" || ch === "]") depth -= 1;
      else if (ch === "," && depth === 1) commas += 1;
      else if (!/\s/.test(ch)) hasContent = true;
      index += 1;
    }
    arities.push(hasContent ? commas + 1 : 0);
  }
  return arities;
}

describe("manifesto WFC-2 — identidade determinística e versionamento", () => {
  it("versão + hash sha256 determinísticos, recomputáveis do próprio manifesto", () => {
    expect(WRITE_FENCE_MANIFEST_VERSION).toBe("WFC-2");
    expect(WRITE_FENCE_MANIFEST_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(computeManifestHash()).toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(sha256(manifestCanonicalString())).toBe(WRITE_FENCE_MANIFEST_HASH);
  });

  it("qualquer mudança de caminho/assinatura/corpo muda o hash (evidência antiga vira STALE)", () => {
    const mutate = (patch) => {
      const copy = structuredClone(WRITE_FENCE_MANIFEST);
      patch(copy);
      return computeManifestHash(copy);
    };
    expect(mutate((m) => m.entries.pop())).not.toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(mutate((m) => { m.entries[0].md5 = "0".repeat(32); })).not.toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(mutate((m) => { m.entries.find((e) => e.kind === "RPC").signature += ", text"; })).not.toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(mutate((m) => { m.version = "WFC-3"; })).not.toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(mutate(() => {})).toBe(WRITE_FENCE_MANIFEST_HASH);
  });

  it("o literal jsonb embutido no probe da 162 é IDÊNTICO ao manifesto HISTÓRICO (78 entradas, congelado)", () => {
    // A migration 162 é histórico imutável: seu literal jsonb foi escrito
    // quando o manifesto JS tinha 78 entradas (antes de RPC:app_alternar_
    // loja_usuarios/2 da migration 163). Comparar contra o WRITE_FENCE_MANIFEST
    // ATUAL (79 entradas, pós-163) seria comparar duas versões do manifesto
    // como se fossem contemporâneas — o que este teste evita de propósito.
    // A referência é INDEPENDENTE do texto da própria 162 (ver fixtures/
    // manifest-wfc2-162-historical.md — snapshot via `git show` do commit que
    // introduziu tanto a 162 quanto o manifesto JS de 78 entradas).
    const literal = manifestLiteralIn(sql162);
    expect(literal).toBeTruthy();
    expect(literal.entries).toHaveLength(78);
    expect(literal).toEqual(JSON.parse(JSON.stringify(MANIFEST_WFC2_162_HISTORICAL)));
  });

  it("contagem real do inventário (substitui os 22 do I2C2) e classificação", () => {
    expect(WRITE_FENCE_MANIFEST_SUMMARY).toMatchObject({
      totalEntries: 79,
      writePathCount: 73,
      rpcPathCount: 46,
      tablePathCount: 27,
      coreCount: 6,
      fenceOnlyCount: 66,
      registryRequiredCount: 7,
    });
    expect(REQUIRED_PATH_IDS).toHaveLength(79);
    expect(new Set(REQUIRED_PATH_IDS).size).toBe(79);
    expect(FENCE_ONLY_PATHS.length + REGISTRY_REQUIRED_PATHS.length).toBe(WRITE_PATHS.length);
    // só CHECKOUT e ONBOARDING participam do registry (vida longa); sem forçar os 5 tipos restantes
    expect(REGISTRY_REQUIRED_OPERATION_TYPES).toEqual(["CHECKOUT", "ONBOARDING"]);
  });
});

describe("cada entrada RPC/CORE recomputada do SQL real das migrations (sem drift)", () => {
  const rpcCore = WRITE_FENCE_ENTRIES.filter((entry) => entry.kind !== "TABLE");

  it("assinatura, fingerprint md5 do corpo e sentinela do guard batem com a ÚLTIMA definição", () => {
    for (const entry of rpcCore) {
      const def = finalDefinition(all, entry.name, nargsOf(entry.id));
      expect(def, entry.id).toBeTruthy();
      expect(def.types, entry.id).toBe(entry.signature);
      expect(md5(def.body), entry.id).toBe(entry.md5);
      expect(/security\s+definer/i.test(def.header), entry.id).toBe(true);
      if (entry.kind === "RPC") {
        const guard = guardOf(def.body);
        expect(guard.ok, `${entry.id}: ${guard.reason}`).toBe(true);
        expect(guard.guardStatement, entry.id).toBe(entry.guardStatement);
      }
    }
  });

  it("nenhuma sobrecarga extra: nº de definições distintas por nome == entradas do manifesto", () => {
    for (const name of new Set(rpcCore.map((entry) => entry.name))) {
      const inManifest = rpcCore.filter((entry) => entry.name === name).length;
      const distinct = new Set(all.filter((def) => def.name === name).map((def) => def.nargs));
      expect(distinct.size, name).toBeGreaterThanOrEqual(inManifest);
      for (const entry of rpcCore.filter((item) => item.name === name)) expect(distinct.has(nargsOf(entry.id)), entry.id).toBe(true);
    }
  });
});

describe("reescritas da 162: última definição anterior + EXATAMENTE uma chamada de guard", () => {
  // A 162 é histórico imutável: os alvos e md5 vêm do manifesto HISTÓRICO da
  // 162 (não do atual — a 169 reaplicou o guard de pub_criar_pedido_v2 sobre
  // o corpo da 166, mudando a entrada atual para origin 169).
  const targets = MANIFEST_WFC2_162_HISTORICAL.entries.filter((entry) => entry.origin === "162" && entry.kind === "RPC");

  it("24 funções reescritas (guard simples ou de callee)", () => {
    expect(targets).toHaveLength(24);
    expect(targets.filter((entry) => entry.guard === "CALLEE").map((entry) => entry.name).sort()).toEqual([
      "app_criar_categoria", "app_criar_loja", "app_pedido_marcar_pago", "cupom_consumir",
    ]);
  });

  it("removidas as 2 linhas do guard, o corpo é BYTE-A-BYTE a última definição pré-162 (nenhuma outra mudança)", () => {
    for (const entry of targets) {
      const nargs = nargsOf(entry.id);
      const post = finalDefinition(parseFunctionDefs([RUNTIME_MIGRATION]), entry.name, nargs);
      const pre = finalDefinition(pre162, entry.name, nargs);
      expect(post, entry.id).toBeTruthy();
      expect(pre.body, `${entry.id} pré-162 já tinha guard`).not.toMatch(/app_assert_business_write_allowed/);
      expect(post.body.match(new RegExp(GUARD_LINES.source, "g")) || [], entry.id).toHaveLength(1);
      expect(post.body.replace(GUARD_LINES, ""), entry.id).toBe(pre.body);
      expect(post.header.replace(/^create or replace/i, "create"), entry.id).toContain(pre.header.replace(/^create( or replace)?/i, "").trim().split("\n")[0].slice(0, 30));
      expect(md5(post.body), entry.id).toBe(entry.md5);
    }
  });

  it("pré-imagem (última definição pré-162) está pinada no precheck com o md5 real", () => {
    const json = sql162.match(/\$guard_targets\$([\s\S]*?)\$guard_targets\$/)[1];
    const preimage = JSON.parse(json);
    expect(preimage).toHaveLength(24);
    for (const entry of targets) {
      const item = preimage.find((row) => row.signature === `public.${entry.name}(${entry.signature})`);
      expect(item, entry.id).toBeTruthy();
      expect(item.preimage_md5, entry.id).toBe(md5(finalDefinition(pre162, entry.name, nargsOf(entry.id)).body));
    }
  });

  it("pré-imagem alternativa: SOMENTE pub_criar_pedido_v2 aceita também o corpo PROD-exact da 166, e o precheck compara as duas", () => {
    const json = sql162.match(/\$guard_targets\$([\s\S]*?)\$guard_targets\$/)[1];
    const preimage = JSON.parse(json);
    const withAlt = preimage.filter((row) => row.alt_preimage_md5);
    expect(withAlt.map((row) => row.signature)).toEqual([
      "public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)",
    ]);
    const def166 = finalDefinition(parseFunctionDefs([PROD_EXACT_V2_MIGRATION]), "pub_criar_pedido_v2", 12);
    expect(withAlt[0].alt_preimage_md5).toBe(md5(def166.body));
    expect(sql162).toMatch(/is distinct from \(v_target->>'preimage_md5'\)\s*\n\s*and md5\(replace\(v_src, E'\\r', ''\)\) is distinct from coalesce\(v_target->>'alt_preimage_md5', ''\) then/);
    expect(sql162).toMatch(/migration 169 DEVE ser\s*\n\s*--\s*aplicada na MESMA janela/);
  });

  it("guard ANTES de qualquer mutação de negócio em cada função reescrita", () => {
    for (const entry of targets) {
      const def = finalDefinition(parseFunctionDefs([RUNTIME_MIGRATION]), entry.name, nargsOf(entry.id));
      expect(guardOf(def.body), entry.id).toMatchObject({ ok: true });
    }
  });
});

describe("pedido público e RPCs internas de pedido — guardadas na definição FINAL", () => {
  const post = parseFunctionDefs([RUNTIME_MIGRATION]);

  it("pub_criar_pedido_v2 (público, anon/authenticated) e a legado 071: guard simples, SECURITY DEFINER, ACL intocada", () => {
    for (const [name, nargs] of [["pub_criar_pedido_v2", 12], ["pub_criar_pedido", 11]]) {
      const def = finalDefinition(post, name, nargs);
      expect(def.header).toMatch(/security definer/i);
      expect(guardOf(def.body)).toMatchObject({ ok: true, guardStatement: "perform public.app_assert_business_write_allowed(null, null);" });
    }
    // a 162 não concede nem revoga nada nas funções públicas: o CREATE OR REPLACE preserva a ACL
    expect(stripComments(sql162)).not.toMatch(/(grant|revoke)[^;]*function public\.pub_criar_pedido/i);
  });

  it("o guard é no-op fora de manutenção (NORMAL/NOTICE/CANCELED), então o cardápio público não fica inutilizado", () => {
    const assertFn = stripComments(finalDefinition(all, "app_assert_business_write_allowed", 2).body);
    expect(assertFn).toMatch(/if v_phase in \(\s*'NORMAL',\s*'NOTICE',\s*'CANCELED'\s*\) then\s+return;/);
    expect(assertFn).toContain("MAINTENANCE_FENCE_ACTIVE");
  });

  it("as 9 RPCs de pedido do I2C2 têm guard na última definição (162/169, ou 212 quando reaplica a mesma função por fora); marcar_pago usa o guard de callee do checkout", () => {
    expect(ORDER_WRITE_RPCS).toHaveLength(9);
    // 212_travas_nas_funcoes.sql (27/11, posterior à 162/169) reaplica
    // SET search_path a várias funções deste grupo, preservando o guard
    // de write fence que já estava no corpo (confirmado abaixo) — por
    // isso a definição FINAL de algumas é 212, não 162/169.
    const HARDENING_REAPPLY_MIGRATION = "212_travas_nas_funcoes.sql";
    for (const name of ORDER_WRITE_RPCS) {
      const def = all.filter((item) => item.name === name).at(-1);
      const esperado = name === "pub_criar_pedido_v2" ? FENCE_REAPPLY_MIGRATION : RUNTIME_MIGRATION;
      expect([esperado, HARDENING_REAPPLY_MIGRATION], name).toContain(def.file);
      expect(guardOf(def.body), name).toMatchObject({ ok: true });
    }
    const pago = finalDefinition(all, "app_pedido_marcar_pago", 3);
    expect(pago.body).toContain("app_assert_business_write_allowed_registry_callee_internal();");
  });
});

describe("callees de operações do registry — guard de callee (não quebra checkout/onboarding grandfathered)", () => {
  it("todo alvo chamado por função registry (151/152) usa o guard de callee; os demais usam o guard simples", () => {
    const registryFns = ["app_checkout_commit", "app_checkout_begin", "app_onboarding_criar_loja", "app_onboarding_criar_categoria", "app_onboarding_seed_formas_pagamento", "app_onboarding_salvar_emitente"];
    const registryText = registryFns
      .map((name) => stripComments(finalDefinition(pre162, name).body))
      .join("\n");
    for (const entry of WRITE_FENCE_ENTRIES.filter((e) => e.origin === "162" && e.kind === "RPC")) {
      const calledByRegistry = callArities(registryText, entry.name).includes(nargsOf(entry.id));
      expect(entry.guard === "CALLEE", entry.id).toBe(calledByRegistry);
    }
  });

  it("guard de callee: barreira compartilhada + assert; só admite FENCING/DRAINING com operação IN_FLIGHT CHECKOUT|ONBOARDING grandfathered", () => {
    const body = stripComments(finalDefinition(parseFunctionDefs([RUNTIME_MIGRATION]), "app_assert_business_write_allowed_registry_callee_internal", 0).body);
    expect(body).toMatch(/app_maintenance_cutover_barrier_internal\(false\)/);
    expect(body).toMatch(/app_assert_business_write_allowed\(null, null\)/);
    expect(body).toMatch(/v_phase in \('FENCING', 'DRAINING'\)/);
    expect(body).toMatch(/o\.operation_type in \('CHECKOUT', 'ONBOARDING'\)/);
    expect(body).toMatch(/o\.maintenance_epoch = v_epoch - 1/);
    expect(body).toMatch(/o\.started_at < v_fence_effective_at/);
    expect(body).toMatch(/if v_detail is distinct from 'MAINTENANCE_FENCE_ACTIVE' then\s+raise;/);
    expect(body).toMatch(/errcode = 'P0001', detail = 'MAINTENANCE_FENCE_ACTIVE'/);
  });
});

describe("triggers de tabela (escritores sem operação registrada)", () => {
  const tables = WRITE_FENCE_ENTRIES.filter((entry) => entry.kind === "TABLE");

  it("cada tabela do manifesto existe nas migrations e tem trigger BEFORE INSERT/UPDATE/DELETE statement-level na 162 (ou na 144)", () => {
    const createdTables = new Set();
    for (const file of listMigrations()) {
      for (const match of readMigration(file).matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z0-9_]+)"?/gi)) createdTables.add(match[1].toLowerCase());
    }
    for (const entry of tables) {
      expect(createdTables.has(entry.table), entry.table).toBe(true);
      const source = entry.origin === "162" ? sql162 : readMigration("144_maintenance_table_guard_triggers.sql");
      expect(source, entry.table).toMatch(new RegExp(
        `create trigger ${entry.trigger}\\s+before insert or update or delete on public\\.${entry.table}\\s+for each statement\\s+execute function public\\.${entry.triggerFunction}\\(\\);`,
      ));
    }
  });

  it("tabelas com trigger simples NÃO são escritas por funções do registry (não quebra operação grandfathered); a do registry usa trigger de callee", () => {
    const registryText = ["app_checkout_commit", "app_onboarding_criar_loja", "app_onboarding_criar_categoria", "app_onboarding_seed_formas_pagamento", "app_onboarding_salvar_emitente"]
      .map((name) => stripComments(finalDefinition(pre162, name).body).toLowerCase())
      .join("\n");
    for (const entry of tables.filter((item) => item.triggerFunction === "app_maintenance_business_write_trigger")) {
      expect(registryText, entry.table).not.toMatch(new RegExp(`(insert\\s+into|update|delete\\s+from)\\s+(public\\.)?${entry.table}\\b`));
    }
    const registryAware = tables.filter((item) => item.triggerFunction === "app_maintenance_business_write_registry_trigger");
    expect(registryAware.map((item) => item.table)).toEqual(["loja_fiscal_emitente"]);
    expect(registryText).toMatch(/loja_fiscal_emitente/);
  });
});

describe("descoberta ESTÁTICA do inventário: nenhum escritor de negócio sem classificação", () => {
  const CONTROL = /^(app_db_release_|app_backup_runs|app_schema_validation_results|app_maintenance_|app_release_|app_active_sessions|app_checkout_operation_)/;
  const TELEMETRY = new Set(["tab_user_sessions", "tab_access_events", "tab_access_page_stays"]);
  // Prospecção da plataforma (migration 319): lista de leads/fila/bloqueio da captação ativa. Não é dado de
  // negócio da loja (pedido, caixa, fiscal) e não precisa congelar na manutenção; escritas só por RPC de gestor.
  for (const t of ["tab_captacao_lead", "tab_captacao_bloqueio", "tab_captacao_config", "tab_captacao_modelo", "tab_captacao_fila"]) TELEMETRY.add(t);

  const tables = new Set();
  for (const file of listMigrations()) {
    for (const match of readMigration(file).matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z0-9_]+)"?/gi)) tables.add(match[1].toLowerCase());
  }
  const business = [...tables].filter((table) => !CONTROL.test(table) && !TELEMETRY.has(table));
  const dmlRe = new RegExp(`\\b(?:insert\\s+into|update|delete\\s+from|truncate(?:\\s+table)?)\\s+(?:only\\s+)?(?:public\\.)?"?(${business.join("|")})"?\\b`, "g");
  const guardedTables = new Set(WRITE_FENCE_ENTRIES.filter((entry) => entry.kind === "TABLE").map((entry) => entry.table));
  const excluded = new Set(WRITE_FENCE_MANIFEST.excludedWriters.map((item) => item.name));
  // Funil de vendas do CRM (migrations 331 a 333): tabelas novas com a trava de manutenção no próprio script. O probe do
  // banco já as aceita (escritor só em tabela guardada), então não mudam o manifesto. Sem a trava, continuam reprovando.
  const sqlCrm = readMigration("331_crm_funil_vendas.sql") + readMigration("332_crm_rotina.sql") + readMigration("333_crm_gestao.sql");
  for (const t of ["tab_crm_funil", "tab_crm_etapa", "tab_crm_motivo_perda", "tab_crm_oportunidade", "tab_crm_atividade", "tab_crm_historico", "tab_crm_automacao", "tab_crm_meta", "tab_crm_formulario"]) {
    const trava = new RegExp(`create trigger aaa_maintenance_guard_${t}\\s+before insert or update or delete on public\\.${t}\\s+for each statement\\s+execute function public\\.app_maintenance_business_write_trigger\\(\\);`);
    if (trava.test(sqlCrm)) guardedTables.add(t);
  }

  // Agente de vendas (migration 334): mesma regra, a trava de manutenção vem no próprio script.
  const sqlAgente = readMigration("334_agente_vendas.sql");
  for (const t of ["tab_agente_config", "tab_agente_lead", "tab_agente_agendamento"]) {
    const trava = new RegExp(`create trigger aaa_maintenance_guard_${t}\\s+before insert or update or delete on public\\.${t}\\s+for each statement\\s+execute function public\\.app_maintenance_business_write_trigger\\(\\);`);
    if (trava.test(sqlAgente)) guardedTables.add(t);
  }

  // Painel de Integrações (migration 342): mesma regra, a trava de manutenção vem no próprio script.
  const sqlIntegracoes = readMigration("342_integracoes_controle_consumo.sql");
  for (const t of ["tab_integracao_controle", "tab_integracao_controle_historico", "tab_integracao_preco"]) {
    const trava = new RegExp(`create trigger aaa_maintenance_guard_${t}\\s+before insert or update or delete on public\\.${t}\\s+for each statement\\s+execute function public\\.app_maintenance_business_write_trigger\\(\\);`);
    if (trava.test(sqlIntegracoes)) guardedTables.add(t);
  }

  // Limite de tentativas do login (migration 351): mesma regra.
  if (/create trigger aaa_maintenance_guard_tab_login_tentativas\s+before insert or update or delete on public\.tab_login_tentativas\s+for each statement\s+execute function public\.app_maintenance_business_write_trigger\(\);/.test(readMigration("351_login_limite_tentativas.sql"))) {
    guardedTables.add("tab_login_tentativas");
  }

  const finals = new Map();
  for (const def of all) finals.set(`${def.name}/${def.nargs}`, def);
  // função dropada/substituída por nargs diferente continua listada se existir definição sem DROP
  const dropped = new Set();
  for (const file of listMigrations()) {
    for (const match of readMigration(file).matchAll(/drop\s+function\s+(?:if\s+exists\s+)?(?:public\.)?"?([a-z0-9_]+)"?\s*\(([^)]*)\)/gi)) {
      dropped.add(`${match[1]}/${match[2].split(",").filter((part) => part.trim()).length}@${file}`);
    }
  }

  it("todo escritor descoberto está no manifesto (RPC), coberto por trigger de tabela ou explicitamente excluído", () => {
    const unclassified = [];
    let discovered = 0;
    for (const [key, def] of finals) {
      // overload removido por DROP FUNCTION em migration posterior não é caminho vivo
      if ([...dropped].some((item) => item.startsWith(`${key}@`) && item.split("@")[1] > def.file)) continue;
      const body = stripComments(def.body).toLowerCase();
      const written = [...body.matchAll(dmlRe)].map((match) => match[1]);
      if (written.length === 0) continue;
      discovered += 1;
      const inManifest = WRITE_FENCE_ENTRIES.some((entry) => entry.kind !== "TABLE" && entry.name === def.name && nargsOf(entry.id) === def.nargs);
      const tablesCovered = written.length > 0 && written.every((table) => guardedTables.has(table));
      if (!inManifest && !tablesCovered && !excluded.has(def.name)) unclassified.push(`${key} [${def.file}] -> ${[...new Set(written)].join(",")}`);
    }
    expect(discovered).toBeGreaterThan(40);
    expect(unclassified).toEqual([]);
  });

  it("os RPCs legados sobrescritos por DROP (pub_criar_pedido de 5/6/8/9/10 args) não são caminhos vivos", () => {
    for (const nargs of [6, 8, 9, 10]) {
      const legacy = all.filter((def) => def.name === "pub_criar_pedido" && def.nargs === nargs).at(-1);
      if (!legacy) continue;
      expect([...dropped].some((item) => item.startsWith(`pub_criar_pedido/${nargs}@`)), `pub_criar_pedido/${nargs}`).toBe(true);
    }
  });
});

describe("migration 164 — atualização incremental do probe (manifesto 79 entradas, RPC 163 incluída)", () => {
  it("existe exatamente uma migration 164_* e seu nome bate com PROBE_UPDATE_MIGRATION", () => {
    const matches = listMigrations().filter((name) => name.startsWith("164_"));
    expect(matches).toHaveLength(1);
    expect(matches[0]).toBe(PROBE_UPDATE_MIGRATION);
  });

  it("hashes históricos (conteúdo LF-normalizado, NÃO os bytes originais) das migrations 162 e 163", () => {
    // sha256(readMigration(...)) é calculado sobre o texto já normalizado para
    // LF por readMigration/lf — portanto comprova integridade do conteúdo
    // normalizado, não identidade byte a byte do arquivo original em disco.
    // 162 revisada em 2026-11-14 (ainda não aplicada em nenhum ambiente):
    // precheck passou a aceitar a pré-imagem PROD-exact da 166 só para
    // pub_criar_pedido_v2 (alt_preimage_md5). Hash anterior:
    // 6cd6c5565c6ad7ae5b076733513be433d971bc0c6189239dc45fa1db3e9975d6.
    expect(sha256(sql162)).toBe("772ab945bb889570e5c8cea54fa88dc0c936bc62c2baac7e0ed120d76f0e7321");
    expect(sha256(sql163)).toBe("574880830ec0e84f5bc069748f2148985c116a5b157093b391604c377186c6c9");
  });

  it("o literal jsonb da 164 é IDÊNTICO ao manifesto HISTÓRICO pré-169: 79 entradas, sem IDs duplicados", () => {
    const literal = manifestLiteralIn(sql164);
    expect(literal).toBeTruthy();
    expect(literal.entries).toHaveLength(79);
    const ids = literal.entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(literal).toEqual(MANIFEST_WFC2_164_HISTORICAL);
  });

  it("RPC:app_alternar_loja_usuarios/2 presente no literal da 164, origin 163; fingerprint/recomputação do SQL real cobertos pela suíte de entradas RPC/CORE", () => {
    const literal = manifestLiteralIn(sql164);
    const entry = literal.entries.find((item) => item.id === "RPC:app_alternar_loja_usuarios/2");
    expect(entry).toBeTruthy();
    expect(entry.signature).toBe("bigint, boolean");
    expect(entry.origin).toBe("163");
    // md5 do corpo real + guard: já verificado, para TODAS as entradas RPC/CORE
    // (inclusive esta), pelo describe "cada entrada RPC/CORE recomputada do SQL
    // real das migrations (sem drift)".
    expect(WRITE_FENCE_ENTRIES.some((item) => item.id === "RPC:app_alternar_loja_usuarios/2")).toBe(true);
  });

  it("corpo da função probe: 162 e 164 têm cada um EXATAMENTE um literal $manifest$...$manifest$::jsonb; normalizando SOMENTE esse literal, os corpos batem", () => {
    // Comparação restrita ao corpo da FUNÇÃO (via functionBodyIn), não ao
    // arquivo .sql inteiro — não é identidade byte a byte dos dois arquivos.
    const body162 = functionBodyIn(sql162, "app_db_release_write_coverage_probe");
    const body164 = functionBodyIn(sql164, "app_db_release_write_coverage_probe");
    expect(body162).toBeTruthy();
    expect(body164).toBeTruthy();

    const manifestLiteralRe = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const occurrences162 = body162.match(manifestLiteralRe) || [];
    const occurrences164 = body164.match(manifestLiteralRe) || [];
    expect(occurrences162).toHaveLength(1);
    expect(occurrences164).toHaveLength(1);

    const normalize = (body) => body.replace(manifestLiteralRe, "__MANIFEST_LITERAL__");
    expect(normalize(body164)).toBe(normalize(body162));
  });

  it("assinatura, retorno jsonb, plpgsql, stable, security definer, search_path = public preservados", () => {
    const header = sql164.slice(
      sql164.indexOf("function public.app_db_release_write_coverage_probe()"),
      sql164.indexOf("as $$"),
    );
    expect(header).toMatch(/returns\s+jsonb/i);
    expect(header).toMatch(/language\s+plpgsql/i);
    expect(header).toMatch(/\bstable\b/i);
    expect(header).toMatch(/security\s+definer/i);
    expect(header).toMatch(/set\s+search_path\s*=\s*public\b/i);
  });

  it("REVOKE ALL + GRANT EXECUTE somente para service_role, OWNER postgres; sem GRANT para anon/authenticated", () => {
    const fnRef = "function public.app_db_release_write_coverage_probe()";
    expect(sql164).toMatch(new RegExp(`revoke all on ${fnRef.replace(/[().]/g, "\\$&")} from public, anon, authenticated, service_role;`));
    expect(sql164).toMatch(new RegExp(`grant execute on ${fnRef.replace(/[().]/g, "\\$&")} to service_role;`));
    expect(sql164).toMatch(new RegExp(`alter ${fnRef.replace(/[().]/g, "\\$&")} owner to postgres;`));
    expect(sql164).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("cabeçalho PROPOSTA, NÃO EXECUTADA presente", () => {
    expect(sql164).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
  });

  it("postcheck final extraído com regex ancorada no fim do arquivo; falha explícita se a captura não existir (nunca match(...)[1] direto)", () => {
    const postcheckRe = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/;
    const match = postcheckRe.exec(sql164);
    expect(match, "postcheck da 164 não encontrado pela regex ancorada no final do arquivo").toBeTruthy();
    expect(match[1], "regex casou mas sem grupo capturado").toBeTruthy();
  });

  it("postcheck: manifestVersion WFC-2, manifestHash de 64 hex igual ao hash do manifesto histórico pré-169, e rejeição fail-closed da RPC 163 ausente/não verificada", () => {
    const postcheckRe = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/;
    const match = postcheckRe.exec(sql164);
    if (!match || !match[1]) throw new Error("postcheck da 164 não encontrado: regex ancorada não casou ou não capturou grupo");
    const postcheck = match[1];

    expect(postcheck).toMatch(/manifestVersion['"]?\s*is distinct from\s*'WFC-2'/);
    expect(postcheck).toMatch(/raise exception 'postcheck 164: manifestVersion inesperado/);

    const pinnedHashMatch = postcheck.match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/);
    expect(pinnedHashMatch, "hash pinado de 64 hex não encontrado no postcheck").toBeTruthy();
    expect(pinnedHashMatch[1]).toBe(computeManifestHash(MANIFEST_WFC2_164_HISTORICAL));
    expect(postcheck).toMatch(/raise exception 'postcheck 164: manifestHash não bate com o manifesto JS atual/);

    expect(postcheck).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:app_alternar_loja_usuarios\/2"\]'::jsonb/);
    expect(postcheck).toMatch(/raise exception 'postcheck 164: RPC:app_alternar_loja_usuarios\/2 ausente no catálogo/);

    expect(postcheck).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:app_alternar_loja_usuarios\/2:%'/);
    expect(postcheck).toMatch(/raise exception 'postcheck 164: RPC:app_alternar_loja_usuarios\/2 não verificado pelo probe/);
  });
});

describe("migration 169 — guard da 162 reaplicado sobre o corpo PROD-exact da 166 (+ probe)", () => {
  const sql169 = readMigration(FENCE_REAPPLY_MIGRATION);
  const ID = "RPC:pub_criar_pedido_v2/12";
  const GUARD_169 = /\n[ \t]*-- PDB-I2D1 write fence guard \(migration 169[^\n]*\n[ \t]*perform public\.app_assert_business_write_allowed\(null, null\);/;
  const def166 = finalDefinition(parseFunctionDefs([PROD_EXACT_V2_MIGRATION]), "pub_criar_pedido_v2", 12);
  const def169 = finalDefinition(parseFunctionDefs([FENCE_REAPPLY_MIGRATION]), "pub_criar_pedido_v2", 12);
  const current = WRITE_FENCE_ENTRIES.find((entry) => entry.id === ID);
  const hist162 = MANIFEST_WFC2_162_HISTORICAL.entries.find((entry) => entry.id === ID);

  it("existe exatamente uma migration 169_* e ela é a última definição de pub_criar_pedido_v2/12", () => {
    expect(listMigrations().filter((name) => name.startsWith("169_"))).toEqual([FENCE_REAPPLY_MIGRATION]);
    expect(finalDefinition(all, "pub_criar_pedido_v2", 12).file).toBe(FENCE_REAPPLY_MIGRATION);
  });

  it("removidas as 2 linhas do guard, o corpo é BYTE-A-BYTE o da 166 (nenhuma outra mudança)", () => {
    expect(def166 && def169).toBeTruthy();
    expect(def166.body).not.toMatch(/app_assert_business_write_allowed/);
    expect(def169.body.match(new RegExp(GUARD_169.source, "g")) || []).toHaveLength(1);
    expect(def169.body.replace(GUARD_169, "")).toBe(def166.body);
    expect(def169.header).toBe(def166.header);
  });

  it("guard simples ANTES de qualquer mutação, SECURITY DEFINER, md5 = entrada atual do manifesto (origin 169)", () => {
    expect(guardOf(def169.body)).toMatchObject({ ok: true, guardStatement: "perform public.app_assert_business_write_allowed(null, null);" });
    expect(def169.header).toMatch(/security definer/i);
    expect(current.origin).toBe("169");
    expect(md5(def169.body)).toBe(current.md5);
  });

  it("precheck pina exatamente as 3 pré-imagens aceitas (166, 162 e a própria 169) e falha fechado nas demais", () => {
    const pre = sql169.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    expect(list.sort()).toEqual([md5(def166.body), hist162.md5, current.md5].sort());
    expect(pre).toMatch(/pré-imagem desconhecida[\s\S]*fail-closed/);
    expect(pre).toMatch(/sobrecarga inesperada/);
  });

  it("ACL de pub_criar_pedido_v2 reafirmada idêntica à 166 (owner postgres; anon/authenticated/service_role/postgres)", () => {
    const acl = (sql) => (stripComments(sql).match(/(alter|revoke|grant)[^;]*function public\.pub_criar_pedido_v2\([^;]*;/gi) || []).map((s) => s.replace(/\s+/g, " "));
    expect(acl(sql169)).toEqual(acl(readMigration(PROD_EXACT_V2_MIGRATION)));
  });

  it("literal do probe na 169 é IDÊNTICO ao manifesto HISTÓRICO da própria 169 (congelado) e difere do da 164 só em md5/origin da v2", () => {
    // 169 é histórico imutável (como a 162 e a 164): a referência é o snapshot
    // congelado de QUANDO ELA FOI ESCRITA (fixtures/manifest-wfc2-169-historical.json),
    // não o manifesto JS atual — que a partir da migration 240 reflete a
    // correção dos 9 md5/origin de 212_travas_nas_funcoes.sql e os 41
        // excludedWriters novos (ver migration 240 e docs/dev/plano-write-fence-inventario-completo.md).
    const literal = manifestLiteralIn(sql169);
    expect(literal).toEqual(MANIFEST_WFC2_169_HISTORICAL);
    const strip = (m) => ({ ...m, entries: m.entries.map((entry) => (entry.id === ID ? { ...entry, md5: null, origin: null } : entry)) });
    expect(strip(literal)).toEqual(strip(MANIFEST_WFC2_164_HISTORICAL));
  });

  it("corpo do probe na 169 == corpo da 164, normalizando somente o literal; ACL do probe preservada", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql169)).toBe(norm(sql164));
    expect(sql169).toMatch(/revoke all on function public\.app_db_release_write_coverage_probe\(\) from public, anon, authenticated, service_role;/);
    expect(sql169).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql169).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("postcheck pina md5 final, o manifestHash HISTÓRICO da própria 169 e verificação da v2 pelo probe; cabeçalho PROPOSTA", () => {
    const post = /do \$\$\n([\s\S]*)\nend \$\$;\s*commit;\s*$/.exec(sql169);
    expect(post, "postcheck da 169 não encontrado").toBeTruthy();
    expect(post[1]).toContain(`'${current.md5}'`);
    // Hash pinado no SQL da 169 é o hash do manifesto de QUANDO ELA FOI ESCRITA
    // (79 entradas, antes da correção da 240) — não o WRITE_FENCE_MANIFEST_HASH
    // atual, que já reflete a 240.
    expect(post[1].match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/)[1]).toBe(computeManifestHash(MANIFEST_WFC2_169_HISTORICAL));
    expect(post[1]).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:pub_criar_pedido_v2\/12"\]'::jsonb/);
    expect(post[1]).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:pub_criar_pedido_v2\/12:%'/);
    expect(sql169).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
  });
});

// Os literais até a 327 não têm os escritores do iFood (entraram na 346).
const MANIFESTO_ATE_327 = { ...WRITE_FENCE_MANIFEST, excludedWriters: WRITE_FENCE_MANIFEST.excludedWriters.filter((w) => !w.name.startsWith("app_ifood_")) };

describe("migration 240 — inventário completo do write fence (9 md5/origin de 212 + 41 excludedWriters)", () => {
  const sql240 = readMigration("240_write_fence_inventario_completo.sql");
  const sql169 = readMigration(FENCE_REAPPLY_MIGRATION);
  const ID_ALTERNAR = "RPC:app_alternar_loja_usuarios/2";
  const DRIFTED_212 = [
    "RPC:app_alternar_loja_usuarios/2", "RPC:app_atualizar_loja/2", "RPC:app_criar_pedido/9",
    "RPC:app_pedido_atualizar_itens/2", "RPC:app_pedido_atualizar_status/3", "RPC:app_pedido_marcar_pago/3",
    "RPC:app_pedido_transferir_mesa/2", "RPC:cupom_consumir/7", "RPC:cupom_consumir/8",
  ];

  it("existe exatamente uma migration 240_* e é a última definição do probe (as duas de pedido do I2C2 continuam lendo .at(-1) dinamicamente)", () => {
    expect(listMigrations().filter((name) => name.startsWith("240_"))).toEqual(["240_write_fence_inventario_completo.sql"]);
    expect(functionBodyIn(sql240, "app_db_release_write_coverage_probe")).toBeTruthy();
  });

  it("corpo do probe da 240 == corpo da 169 fora do literal (só o manifesto muda)", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql240)).toBe(norm(sql169));
    expect(sql240).toMatch(/revoke all on function public\.app_db_release_write_coverage_probe\(\) from public, anon, authenticated, service_role;/);
    expect(sql240).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql240).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("literal da 240 é IDÊNTICO ao MANIFESTO_ATE_327 atual, exceto os excludedWriters novos da 256, da 262, da 264, da 280 e da 287", () => {
    const literal = manifestLiteralIn(sql240);
    const FUTURE_WRITERS = [
      "app_atualizar_disponibilidade_dias",
      "app_convenio_gerar_fechamento", "app_convenio_dar_baixa", "app_convenio_registrar_boleto",
      "app_convenio_boleto_confirmar_pagamento", "app_convenio_titulo_vincular_nota",
      "app_convenio_fechamentos_mesclar",
      "app_autorizador_caixa_salvar", "app_autorizador_caixa_excluir",
      "pub_cancelar_pedido", "app_entregador_salvar", "app_pedido_despachar", "app_entregador_vincular_usuario", "app_entrega_confirmar",
      "app_caixa_cancelar_conta",
      "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar",
    ];
    const liveSemExcludedWriterDa245 = {
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter(
        (writer) => !FUTURE_WRITERS.includes(writer.name),
      ),
    };
    expect(literal).toEqual(liveSemExcludedWriterDa245);
  });

  it("strip() da 240 contra a 169: só os 9 md5/origin de 212 e os excludedWriters mudaram de propósito", () => {
    const literal = manifestLiteralIn(sql240);
    const literal169 = manifestLiteralIn(sql169);
    const strip = (m) => ({
      ...m,
      entries: m.entries.map((entry) => (DRIFTED_212.includes(entry.id) ? { ...entry, md5: null, origin: null } : entry)),
      excludedWriters: null,
    });
    expect(strip(literal)).toEqual(strip(literal169));
    expect(literal.entries).toHaveLength(literal169.entries.length);
    expect(literal.excludedWriters.length).toBe(literal169.excludedWriters.length + 41);
  });

  it("precheck pina as 2 pré-imagens aceitas do probe (169 e a própria 240) e exige app_alternar_loja_usuarios já com o corpo da 212", () => {
    const pre = sql240.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    const bodyProbe169 = functionBodyIn(sql169, "app_db_release_write_coverage_probe");
    const bodyProbe240 = functionBodyIn(sql240, "app_db_release_write_coverage_probe");
    expect(list.sort()).toEqual([md5(bodyProbe169), md5(bodyProbe240)].sort());
    expect(pre).toMatch(/pré-imagem desconhecida[\s\S]*fail-closed/);
    const entryAlternar = WRITE_FENCE_ENTRIES.find((entry) => entry.id === ID_ALTERNAR);
    expect(pre).toContain(`'${entryAlternar.md5}'`);
    expect(entryAlternar.origin).toBe("212");
  });

  it("postcheck pina WRITE_FENCE_MANIFEST_HASH atual e verificação de app_alternar_loja_usuarios/2 pelo probe; cabeçalho PROPOSTA", () => {
    const post = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/.exec(sql240.replace(/\ncommit;\s*$/, ""));
    expect(post, "postcheck da 240 não encontrado").toBeTruthy();
    expect(post[1].match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/)[1]).toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(post[1]).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:app_alternar_loja_usuarios\/2"\]'::jsonb/);
    expect(post[1]).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:app_alternar_loja_usuarios\/2:%'/);
    expect(sql240).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql240).toMatch(/--\s*Escopo-release: hml/);
  });
});

describe("migration 256 — mais 1 excludedWriter do write fence (app_atualizar_disponibilidade_dias, da migration 255)", () => {
  const sql245 = readMigration("256_write_fence_disponibilidade_dias_produto.sql");
  const sql240 = readMigration("240_write_fence_inventario_completo.sql");
  const NEW_EXCLUDED_WRITER = "app_atualizar_disponibilidade_dias";

  it("existe exatamente uma migration 256_* e é a última definição do probe (as duas de pedido do I2C2 continuam lendo .at(-1) dinamicamente)", () => {
    expect(listMigrations().filter((name) => name.startsWith("256_"))).toEqual(["256_write_fence_disponibilidade_dias_produto.sql"]);
    expect(functionBodyIn(sql245, "app_db_release_write_coverage_probe")).toBeTruthy();
  });

  it("corpo do probe da 256 == corpo da 240 fora do literal (só o manifesto muda)", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql245)).toBe(norm(sql240));
    expect(sql245).toMatch(/revoke all on function public\.app_db_release_write_coverage_probe\(\) from public, anon, authenticated, service_role;/);
    expect(sql245).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql245).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("literal da 256 é IDÊNTICO ao MANIFESTO_ATE_327 atual, exceto os excludedWriters novos da 262, da 264, da 280 e da 287", () => {
    const literal = manifestLiteralIn(sql245);
    const CONVENIO_WRITERS = [
      "app_convenio_gerar_fechamento", "app_convenio_dar_baixa", "app_convenio_registrar_boleto",
      "app_convenio_boleto_confirmar_pagamento", "app_convenio_titulo_vincular_nota",
      "app_convenio_fechamentos_mesclar",
      "app_autorizador_caixa_salvar", "app_autorizador_caixa_excluir",
      "pub_cancelar_pedido", "app_entregador_salvar", "app_pedido_despachar", "app_entregador_vincular_usuario", "app_entrega_confirmar",
      "app_caixa_cancelar_conta",
      "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar",
    ];
    const liveSemExcludedWritersDa262 = {
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter(
        (writer) => !CONVENIO_WRITERS.includes(writer.name),
      ),
    };
    expect(literal).toEqual(liveSemExcludedWritersDa262);
  });

  it("strip() da 256 contra a 240: só o excludedWriters mudou (mais 1 escritor, nenhuma entry tocada)", () => {
    const literal = manifestLiteralIn(sql245);
    const literal240 = manifestLiteralIn(sql240);
    const strip = (m) => ({ ...m, excludedWriters: null });
    expect(strip(literal)).toEqual(strip(literal240));
    expect(literal.entries).toEqual(literal240.entries);
    expect(literal.excludedWriters.length).toBe(literal240.excludedWriters.length + 1);
    expect(literal.excludedWriters.some((writer) => writer.name === NEW_EXCLUDED_WRITER)).toBe(true);
    expect(literal240.excludedWriters.some((writer) => writer.name === NEW_EXCLUDED_WRITER)).toBe(false);
  });

  it("precheck pina as 2 pré-imagens aceitas do probe (240 e a própria 256) e exige app_atualizar_disponibilidade_dias (da 255) já existente", () => {
    const pre = sql245.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    const bodyProbe240 = functionBodyIn(sql240, "app_db_release_write_coverage_probe");
    const bodyProbe245 = functionBodyIn(sql245, "app_db_release_write_coverage_probe");
    expect(list.sort()).toEqual([md5(bodyProbe240), md5(bodyProbe245)].sort());
    expect(pre).toMatch(/pré-imagem desconhecida[\s\S]*fail-closed/);
    expect(pre).toContain("app_atualizar_disponibilidade_dias(bigint, jsonb)");
  });

  it("postcheck pina WRITE_FENCE_MANIFEST_HASH atual e verificação de app_alternar_loja_usuarios/2 pelo probe; cabeçalho PROPOSTA", () => {
    const post = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/.exec(sql245.replace(/\ncommit;\s*$/, ""));
    expect(post, "postcheck da 256 não encontrado").toBeTruthy();
    expect(post[1].match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/)[1]).toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(post[1]).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:app_alternar_loja_usuarios\/2"\]'::jsonb/);
    expect(post[1]).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:app_alternar_loja_usuarios\/2:%'/);
    expect(sql245).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql245).toMatch(/--\s*Escopo-release: hml/);
  });
});

describe("migration 262 — mais 5 excludedWriters do write fence (Convênio: app_convenio_*, das migrations 258-261)", () => {
  const sql262 = readMigration("262_write_fence_convenio_excludedwriters.sql");
  const sql256 = readMigration("256_write_fence_disponibilidade_dias_produto.sql");
  const NEW_EXCLUDED_WRITERS = [
    "app_convenio_gerar_fechamento", "app_convenio_dar_baixa", "app_convenio_registrar_boleto",
    "app_convenio_boleto_confirmar_pagamento", "app_convenio_titulo_vincular_nota",
  ];

  it("existe exatamente uma migration 262_* e é a última definição do probe (as duas de pedido do I2C2 continuam lendo .at(-1) dinamicamente)", () => {
    expect(listMigrations().filter((name) => name.startsWith("262_"))).toEqual(["262_write_fence_convenio_excludedwriters.sql"]);
    expect(functionBodyIn(sql262, "app_db_release_write_coverage_probe")).toBeTruthy();
  });

  it("corpo do probe da 262 == corpo da 256 fora do literal (só o manifesto muda)", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql262)).toBe(norm(sql256));
    expect(sql262).toMatch(/revoke all on function public\.app_db_release_write_coverage_probe\(\) from public, anon, authenticated, service_role;/);
    expect(sql262).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql262).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("literal da 262 é IDÊNTICO ao MANIFESTO_ATE_327 atual, exceto os excludedWriters novos da 264, da 280 e da 287", () => {
    const literal = manifestLiteralIn(sql262);
    const liveSemExcludedWriterDa264 = {
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter(
        (writer) => !["app_convenio_fechamentos_mesclar", "app_autorizador_caixa_salvar", "app_autorizador_caixa_excluir", "pub_cancelar_pedido", "app_entregador_salvar", "app_pedido_despachar", "app_entregador_vincular_usuario", "app_entrega_confirmar", "app_caixa_cancelar_conta", "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar"].includes(writer.name),
      ),
    };
    expect(literal).toEqual(liveSemExcludedWriterDa264);
  });

  it("strip() da 262 contra a 256: só o excludedWriters mudou (mais 5 escritores, nenhuma entry tocada)", () => {
    const literal = manifestLiteralIn(sql262);
    const literal256 = manifestLiteralIn(sql256);
    const strip = (m) => ({ ...m, excludedWriters: null });
    expect(strip(literal)).toEqual(strip(literal256));
    expect(literal.entries).toEqual(literal256.entries);
    expect(literal.excludedWriters.length).toBe(literal256.excludedWriters.length + 5);
    for (const name of NEW_EXCLUDED_WRITERS) {
      expect(literal.excludedWriters.some((writer) => writer.name === name)).toBe(true);
      expect(literal256.excludedWriters.some((writer) => writer.name === name)).toBe(false);
    }
  });

  it("precheck pina as 2 pré-imagens aceitas do probe (256 e a própria 262) e exige as 5 RPCs do Convênio (258-261) já existentes", () => {
    const pre = sql262.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    const bodyProbe256 = functionBodyIn(sql256, "app_db_release_write_coverage_probe");
    const bodyProbe262 = functionBodyIn(sql262, "app_db_release_write_coverage_probe");
    expect(list.sort()).toEqual([md5(bodyProbe256), md5(bodyProbe262)].sort());
    expect(pre).toMatch(/pré-imagem desconhecida[\s\S]*fail-closed/);
    expect(pre).toContain("app_convenio_gerar_fechamento(bigint, bigint[])");
    expect(pre).toContain("app_convenio_dar_baixa(bigint)");
    expect(pre).toContain("app_convenio_registrar_boleto(bigint, text, text, text, text, date)");
    expect(pre).toContain("app_convenio_boleto_confirmar_pagamento(bigint)");
    expect(pre).toContain("app_convenio_titulo_vincular_nota(bigint, uuid)");
  });

  it("postcheck pina WRITE_FENCE_MANIFEST_HASH atual e verificação de app_alternar_loja_usuarios/2 pelo probe; cabeçalho PROPOSTA", () => {
    const post = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/.exec(sql262.replace(/\ncommit;\s*$/, ""));
    expect(post, "postcheck da 262 não encontrado").toBeTruthy();
    expect(post[1].match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/)[1]).toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(post[1]).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:app_alternar_loja_usuarios\/2"\]'::jsonb/);
    expect(post[1]).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:app_alternar_loja_usuarios\/2:%'/);
    expect(sql262).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql262).toMatch(/--\s*Escopo-release: hml/);
  });
});

describe("migration 264 — mais 1 excludedWriter do write fence (Convênio: app_convenio_fechamentos_mesclar, da migration 263)", () => {
  const sql264 = readMigration("264_write_fence_convenio_mesclar_excludedwriter.sql");
  const sql262 = readMigration("262_write_fence_convenio_excludedwriters.sql");
  const NEW_EXCLUDED_WRITER = "app_convenio_fechamentos_mesclar";

  it("existe exatamente uma migration 264_* e é a última definição do probe (as duas de pedido do I2C2 continuam lendo .at(-1) dinamicamente)", () => {
    expect(listMigrations().filter((name) => name.startsWith("264_"))).toEqual(["264_write_fence_convenio_mesclar_excludedwriter.sql"]);
    expect(functionBodyIn(sql264, "app_db_release_write_coverage_probe")).toBeTruthy();
  });

  it("corpo do probe da 264 == corpo da 262 fora do literal (só o manifesto muda)", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql264)).toBe(norm(sql262));
    expect(sql264).toMatch(/revoke all on function public\.app_db_release_write_coverage_probe\(\) from public, anon, authenticated, service_role;/);
    expect(sql264).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql264).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("literal da 264 é IDÊNTICO ao MANIFESTO_ATE_327 atual, exceto os excludedWriters novos da 280 e da 287", () => {
    const literal = manifestLiteralIn(sql264);
    const liveSemExcludedWritersDa280 = {
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter(
        (writer) => !["app_autorizador_caixa_salvar", "app_autorizador_caixa_excluir", "pub_cancelar_pedido", "app_entregador_salvar", "app_pedido_despachar", "app_entregador_vincular_usuario", "app_entrega_confirmar", "app_caixa_cancelar_conta", "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar"].includes(writer.name),
      ),
    };
    expect(literal).toEqual(liveSemExcludedWritersDa280);
  });

  it("strip() da 264 contra a 262: só o excludedWriters mudou (mais 1 escritor, nenhuma entry tocada)", () => {
    const literal = manifestLiteralIn(sql264);
    const literal262 = manifestLiteralIn(sql262);
    const strip = (m) => ({ ...m, excludedWriters: null });
    expect(strip(literal)).toEqual(strip(literal262));
    expect(literal.entries).toEqual(literal262.entries);
    expect(literal.excludedWriters.length).toBe(literal262.excludedWriters.length + 1);
    expect(literal.excludedWriters.some((writer) => writer.name === NEW_EXCLUDED_WRITER)).toBe(true);
    expect(literal262.excludedWriters.some((writer) => writer.name === NEW_EXCLUDED_WRITER)).toBe(false);
  });

  it("precheck pina as 2 pré-imagens aceitas do probe (262 e a própria 264) e exige app_convenio_fechamentos_mesclar (da 263) já existente", () => {
    const pre = sql264.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    const bodyProbe262 = functionBodyIn(sql262, "app_db_release_write_coverage_probe");
    const bodyProbe264 = functionBodyIn(sql264, "app_db_release_write_coverage_probe");
    expect(list.sort()).toEqual([md5(bodyProbe262), md5(bodyProbe264)].sort());
    expect(pre).toMatch(/pré-imagem desconhecida[\s\S]*fail-closed/);
    expect(pre).toContain("app_convenio_fechamentos_mesclar(bigint, bigint[])");
  });

  it("postcheck pina WRITE_FENCE_MANIFEST_HASH atual e verificação de app_alternar_loja_usuarios/2 pelo probe; cabeçalho PROPOSTA", () => {
    const post = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/.exec(sql264.replace(/\ncommit;\s*$/, ""));
    expect(post, "postcheck da 264 não encontrado").toBeTruthy();
    expect(post[1].match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/)[1]).toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(post[1]).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:app_alternar_loja_usuarios\/2"\]'::jsonb/);
    expect(post[1]).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:app_alternar_loja_usuarios\/2:%'/);
    expect(sql264).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql264).toMatch(/--\s*Escopo-release: hml/);
  });
});

describe("migration 280 — mais 2 excludedWriters do write fence (Autorizadores do caixa: app_autorizador_caixa_salvar e app_autorizador_caixa_excluir, da migration 276)", () => {
  const sql280 = readMigration("280_write_fence_autorizadores_caixa_excludedwriters.sql");
  const sql264 = readMigration("264_write_fence_convenio_mesclar_excludedwriter.sql");
  const NEW_EXCLUDED_WRITERS = ["app_autorizador_caixa_salvar", "app_autorizador_caixa_excluir"];

  it("existe exatamente uma migration 280_* e é a última definição do probe (as duas de pedido do I2C2 continuam lendo .at(-1) dinamicamente)", () => {
    expect(listMigrations().filter((name) => name.startsWith("280_"))).toEqual(["280_write_fence_autorizadores_caixa_excludedwriters.sql"]);
    expect(functionBodyIn(sql280, "app_db_release_write_coverage_probe")).toBeTruthy();
  });

  it("corpo do probe da 280 == corpo da 264 fora do literal (só o manifesto muda)", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql280)).toBe(norm(sql264));
    expect(sql280).toMatch(/revoke all on function public\.app_db_release_write_coverage_probe\(\) from public, anon, authenticated, service_role;/);
    expect(sql280).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql280).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("literal da 280 é IDÊNTICO ao MANIFESTO_ATE_327 atual, exceto o excludedWriter novo da 287", () => {
    const literal = manifestLiteralIn(sql280);
    const liveSemExcludedWriterDa287 = {
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter((writer) => !["pub_cancelar_pedido", "app_entregador_salvar", "app_pedido_despachar", "app_entregador_vincular_usuario", "app_entrega_confirmar", "app_caixa_cancelar_conta", "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar"].includes(writer.name)),
    };
    expect(literal).toEqual(liveSemExcludedWriterDa287);
  });

  it("strip() da 280 contra a 264: só o excludedWriters mudou (mais 2 escritores, nenhuma entry tocada)", () => {
    const literal = manifestLiteralIn(sql280);
    const literal264 = manifestLiteralIn(sql264);
    const strip = (m) => ({ ...m, excludedWriters: null });
    expect(strip(literal)).toEqual(strip(literal264));
    expect(literal.entries).toEqual(literal264.entries);
    expect(literal.excludedWriters.length).toBe(literal264.excludedWriters.length + 2);
    for (const name of NEW_EXCLUDED_WRITERS) {
      expect(literal.excludedWriters.some((writer) => writer.name === name)).toBe(true);
      expect(literal264.excludedWriters.some((writer) => writer.name === name)).toBe(false);
    }
  });

  it("precheck pina as 2 pré-imagens aceitas do probe (264 e a própria 280) e exige as 2 RPCs dos autorizadores (da 276) já existentes", () => {
    const pre = sql280.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    const bodyProbe264 = functionBodyIn(sql264, "app_db_release_write_coverage_probe");
    const bodyProbe280 = functionBodyIn(sql280, "app_db_release_write_coverage_probe");
    expect(list.sort()).toEqual([md5(bodyProbe264), md5(bodyProbe280)].sort());
    expect(pre).toMatch(/pré-imagem desconhecida[\s\S]*fail-closed/);
    expect(pre).toContain("app_autorizador_caixa_salvar(text, text, bigint, bigint, text, text, boolean)");
    expect(pre).toContain("app_autorizador_caixa_excluir(bigint)");
  });

  it("postcheck pina WRITE_FENCE_MANIFEST_HASH atual e verificação de app_alternar_loja_usuarios/2 pelo probe; cabeçalho PROPOSTA", () => {
    const post = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/.exec(sql280.replace(/\ncommit;\s*$/, ""));
    expect(post, "postcheck da 280 não encontrado").toBeTruthy();
    expect(post[1].match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/)[1]).toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(post[1]).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:app_alternar_loja_usuarios\/2"\]'::jsonb/);
    expect(post[1]).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:app_alternar_loja_usuarios\/2:%'/);
    expect(sql280).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql280).toMatch(/--\s*Escopo-release: hml/);
  });
});

describe("migration 287 — mais 1 excludedWriter do write fence (cardápio público: pub_cancelar_pedido, da migration 286)", () => {
  const sql287 = readMigration("287_write_fence_cancelamento_cliente_excludedwriter.sql");
  const sql280 = readMigration("280_write_fence_autorizadores_caixa_excludedwriters.sql");
  const sql286 = readMigration("286_cardapio_cancelar_pedido_e_etiquetas.sql");
  const NEW_EXCLUDED_WRITER = "pub_cancelar_pedido";

  it("existe exatamente uma migration 287_* e é a última definição do probe (as duas de pedido do I2C2 continuam lendo .at(-1) dinamicamente)", () => {
    expect(listMigrations().filter((name) => name.startsWith("287_"))).toEqual(["287_write_fence_cancelamento_cliente_excludedwriter.sql"]);
    expect(functionBodyIn(sql287, "app_db_release_write_coverage_probe")).toBeTruthy();
    expect(functionBodyIn(sql287, "app_db_release_write_coverage_probe")).toBeTruthy();
  });

  it("corpo do probe da 287 == corpo da 280 fora do literal (só o manifesto muda)", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql287)).toBe(norm(sql280));
    expect(sql287).toMatch(/revoke all on function public\.app_db_release_write_coverage_probe\(\) from public, anon, authenticated, service_role;/);
    expect(sql287).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql287).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("literal da 287 é IDÊNTICO ao MANIFESTO_ATE_327 atual, exceto os excludedWriters novos da 290", () => {
    const literal = manifestLiteralIn(sql287);
    expect(literal).toEqual({
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter((writer) => !["app_entregador_salvar", "app_pedido_despachar", "app_entregador_vincular_usuario", "app_entrega_confirmar", "app_caixa_cancelar_conta", "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar"].includes(writer.name)),
    });
  });

  it("strip() da 287 contra a 280: só o excludedWriters mudou (mais 1 escritor, nenhuma entry tocada)", () => {
    const literal = manifestLiteralIn(sql287);
    const literal280 = manifestLiteralIn(sql280);
    const strip = (m) => ({ ...m, excludedWriters: null });
    expect(strip(literal)).toEqual(strip(literal280));
    expect(literal.entries).toEqual(literal280.entries);
    expect(literal.excludedWriters.length).toBe(literal280.excludedWriters.length + 1);
    expect(literal.excludedWriters.some((writer) => writer.name === NEW_EXCLUDED_WRITER)).toBe(true);
    expect(literal280.excludedWriters.some((writer) => writer.name === NEW_EXCLUDED_WRITER)).toBe(false);
  });

  it("precheck pina as 2 pré-imagens aceitas do probe (280 e a própria 287) e exige a RPC de cancelamento (da 286) já existente", () => {
    const pre = sql287.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    const bodyProbe280 = functionBodyIn(sql280, "app_db_release_write_coverage_probe");
    const bodyProbe287 = functionBodyIn(sql287, "app_db_release_write_coverage_probe");
    expect(list.sort()).toEqual([md5(bodyProbe280), md5(bodyProbe287)].sort());
    expect(pre).toMatch(/pré-imagem desconhecida[\s\S]*fail-closed/);
    expect(pre).toContain("pub_cancelar_pedido(bigint, text, text)");
  });

  it("postcheck pina WRITE_FENCE_MANIFEST_HASH atual e verificação de app_alternar_loja_usuarios/2 pelo probe; cabeçalho PROPOSTA", () => {
    const post = /do \$\$\n([\s\S]*)\nend \$\$;\s*$/.exec(sql287.replace(/\ncommit;\s*$/, ""));
    expect(post, "postcheck da 287 não encontrado").toBeTruthy();
    expect(post[1].match(/manifestHash['"]?\s*is distinct from\s*'([0-9a-f]{64})'/)[1]).toBe(WRITE_FENCE_MANIFEST_HASH);
    expect(post[1]).toMatch(/missingPaths['"]?\)\s*@>\s*'\["RPC:app_alternar_loja_usuarios\/2"\]'::jsonb/);
    expect(post[1]).toMatch(/unverifiedPaths['"]?\)\s*as u\s*\n\s*where u like 'RPC:app_alternar_loja_usuarios\/2:%'/);
    expect(sql287).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql287).toMatch(/--\s*Escopo-release: hml/);
  });

  it("a função excluída é a da 286: pública, só cancela o próprio pedido do link enquanto 'recebido' e não pago", () => {
    const corpo = stripComments(functionBodyIn(sql286, "pub_cancelar_pedido")).toLowerCase();
    expect(corpo).toMatch(/v_pedido\.cliente_telefone is distinct from v_tel/);       // só o dono do pedido
    expect(corpo).toMatch(/v_pedido\.status <> 'recebido'/);                           // só antes do preparo
    expect(corpo).toMatch(/v_pedido\.status_pagamento = 'pago'/);                      // nunca pedido pago
    expect(corpo).toMatch(/!~\* '\^\\s\*externo'/);                                    // nunca pedido de mesa
    expect(corpo).toMatch(/app_limite_publico\('cancelar_pedido'/);                    // com limite de tentativas
    expect([...corpo.matchAll(/\bupdate\s+public\.([a-z_]+)/g)].map((m) => m[1])).toEqual(["tab_pedidos"]); // não escreve em mais nada
    expect(corpo).not.toMatch(/\b(insert\s+into|delete\s+from)\b/);
    expect(sql286).toMatch(/grant execute on function public\.pub_cancelar_pedido\(bigint, text, text\) to anon, authenticated;/);
  });
});

describe("migration 290 — mais 2 excludedWriters do write fence (entrega: app_entregador_salvar e app_pedido_despachar, da migration 289)", () => {
  const sql290 = readMigration("290_write_fence_entrega_despacho_excludedwriters.sql");
  const sql287 = readMigration("287_write_fence_cancelamento_cliente_excludedwriter.sql");
  const sql289 = readMigration("289_entrega_entregadores_e_despacho.sql");
  const NEW_EXCLUDED_WRITERS = ["app_entregador_salvar", "app_pedido_despachar"];

  it("existe exatamente uma migration 290_* e é a última definição do probe", () => {
    expect(listMigrations().filter((name) => name.startsWith("290_"))).toEqual(["290_write_fence_entrega_despacho_excludedwriters.sql"]);
    expect(functionBodyIn(sql290, "app_db_release_write_coverage_probe")).toBeTruthy();
  });

  it("corpo do probe da 290 == corpo da 287 fora do literal (só o manifesto muda)", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql290)).toBe(norm(sql287));
    expect(sql290).toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\) to service_role;/);
    expect(sql290).not.toMatch(/grant execute on function public\.app_db_release_write_coverage_probe\(\)[^;]*\b(anon|authenticated)\b/i);
  });

  it("literal da 290 é IDÊNTICO ao MANIFESTO_ATE_327 atual, exceto os excludedWriters novos da 293", () => {
    expect(manifestLiteralIn(sql290)).toEqual({
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter((writer) => !["app_entregador_vincular_usuario", "app_entrega_confirmar", "app_caixa_cancelar_conta", "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar"].includes(writer.name)),
    });
  });

  it("strip() da 290 contra a 287: só o excludedWriters mudou (mais 2 escritores, nenhuma entry tocada)", () => {
    const literal = manifestLiteralIn(sql290);
    const literal287 = manifestLiteralIn(sql287);
    expect({ ...literal, excludedWriters: null }).toEqual({ ...literal287, excludedWriters: null });
    expect(literal.excludedWriters.length).toBe(literal287.excludedWriters.length + 2);
    for (const name of NEW_EXCLUDED_WRITERS) {
      expect(literal.excludedWriters.some((writer) => writer.name === name)).toBe(true);
      expect(literal287.excludedWriters.some((writer) => writer.name === name)).toBe(false);
    }
  });

  it("precheck pina as 2 pré-imagens (287 e a própria 290) e exige as funções da 289", () => {
    const pre = sql290.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    expect(list.sort()).toEqual([md5(functionBodyIn(sql287, "app_db_release_write_coverage_probe")), md5(functionBodyIn(sql290, "app_db_release_write_coverage_probe"))].sort());
    expect(pre).toContain("app_entregador_salvar(text, text, bigint, bigint, boolean)");
    expect(pre).toContain("app_pedido_despachar(text, bigint)");
  });

  it("postcheck pina o hash do manifesto atual; cabeçalho PROPOSTA e escopo HML", () => {
    expect(sql290).toContain(WRITE_FENCE_MANIFEST_HASH);
    expect(sql290).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql290).toMatch(/--\s*Escopo-release: hml/);
  });

  it("as funções excluídas são as da 289: despacho só de pedido de entrega pronto, da mesma loja, sem mudar status nem pagamento", () => {
    const desp = stripComments(functionBodyIn(sql289, "app_pedido_despachar")).toLowerCase();
    expect(desp).toMatch(/v_pedido\.status <> 'finalizado'/);
    expect(desp).toMatch(/externo · entrega/);
    expect(desp).toMatch(/v_pedido\.loja_id is distinct from v_caller\.loja_id/);
    expect(desp).not.toMatch(/\bstatus\s*=/);
    expect(desp).not.toMatch(/status_pagamento\s*=/);
    expect([...desp.matchAll(/\bupdate\s+public\.([a-z_]+)/g)].map((m) => m[1])).toEqual(["tab_pedidos"]);
    const salvar = stripComments(functionBodyIn(sql289, "app_entregador_salvar")).toLowerCase();
    expect([...salvar.matchAll(/\b(?:update|insert\s+into)\s+public\.([a-z_]+)/g)].map((m) => m[1])).toEqual(["tab_entregadores", "tab_entregadores"]);
    expect(sql289).not.toMatch(/grant execute on function public\.app_(pedido_despachar|entregador_salvar)[^;]*\banon\b/i);
  });
});

describe("migration 293 — mais 2 excludedWriters do write fence (aplicativo do entregador, da migration 292)", () => {
  const sql293 = readMigration("293_write_fence_app_entregador_excludedwriters.sql");
  const sql290 = readMigration("290_write_fence_entrega_despacho_excludedwriters.sql");
  const sql292 = readMigration("292_entrega_app_do_entregador.sql");

  it("o corpo é o da 290 fora do literal", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql293)).toBe(norm(sql290));
  });

  it("literal da 293 é IDÊNTICO ao manifesto atual (exceto o excludedWriter novo da 305) e só acrescenta os 2 escritores", () => {
    const literal = manifestLiteralIn(sql293);
    expect(literal).toEqual({
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter((writer) => !["app_caixa_cancelar_conta", "app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar"].includes(writer.name)),
    });
    expect({ ...literal, excludedWriters: null }).toEqual({ ...manifestLiteralIn(sql290), excludedWriters: null });
    expect(literal.excludedWriters.length).toBe(manifestLiteralIn(sql290).excludedWriters.length + 2);
  });

  it("precheck pina as pré-imagens (290 e 293); cabeçalho PROPOSTA e escopo HML", () => {
    const pre = sql293.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    expect(list.sort()).toEqual([md5(functionBodyIn(sql290, "app_db_release_write_coverage_probe")), md5(functionBodyIn(sql293, "app_db_release_write_coverage_probe"))].sort());
    expect(sql293).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql293).toMatch(/--\s*Escopo-release: hml/);
  });

  it("confirmar a entrega: só o entregador do pedido, 5 tentativas, sem mudar status nem pagamento", () => {
    const c = stripComments(functionBodyIn(sql292, "app_entrega_confirmar")).toLowerCase();
    expect(c).toMatch(/v_pedido\.entregador_id is distinct from v_entregador\.id/);
    expect(c).toMatch(/codigo_tentativas, 0\) >= 5/);
    expect(c).not.toMatch(/\bset\s+status\s*=/); // só lê o status, nunca grava
    expect(c).not.toMatch(/\bset\s+status_pagamento\s*=/);
    expect([...c.matchAll(/\bupdate\s+public\.([a-z_]+)/g)].map((m) => m[1])).toEqual(["tab_pedidos", "tab_pedidos"]);
    const v = stripComments(functionBodyIn(sql292, "app_entregador_vincular_usuario")).toLowerCase();
    expect(v).toMatch(/v_usuario\.loja_id is distinct from v_entregador\.loja_id/);
    expect(sql292).not.toMatch(/grant execute on function public\.app_(entrega_confirmar|minhas_entregas|entregador_vincular_usuario)[^;]*\banon\b/i);
  });
});

describe("migration 305 — mais 1 excludedWriter do write fence (caixa cancela conta com PIN do supervisor, da migration 304)", () => {
  const sql305 = readMigration("305_write_fence_caixa_cancelar_conta_excludedwriter.sql");
  const sql293 = readMigration("293_write_fence_app_entregador_excludedwriters.sql");
  const sql304 = readMigration("304_caixa_cancelar_com_pin_supervisor.sql");

  it("o corpo é o da 293 fora do literal", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql305)).toBe(norm(sql293));
  });

  it("literal da 305 é IDÊNTICO ao manifesto atual (exceto o excludedWriter novo da 307) e só acrescenta app_caixa_cancelar_conta", () => {
    const literal = manifestLiteralIn(sql305);
    expect(literal).toEqual({
      ...JSON.parse(JSON.stringify(MANIFESTO_ATE_327)),
      excludedWriters: MANIFESTO_ATE_327.excludedWriters.filter((writer) => !["app_entregador_localizacao_registrar", "app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais", "app_loja_liberacao_salvar"].includes(writer.name)),
    });
    expect({ ...literal, excludedWriters: null }).toEqual({ ...manifestLiteralIn(sql293), excludedWriters: null });
    expect(literal.excludedWriters.length).toBe(manifestLiteralIn(sql293).excludedWriters.length + 1);
    expect(literal.excludedWriters.at(-1)).toEqual({ name: "app_caixa_cancelar_conta", reason: "CAIXA_ESTOQUE_FORA_DO_ESCOPO_PDB_I2D1" });
  });

  it("precheck pina as pré-imagens (293 e 305); cabeçalho PROPOSTA e escopo HML", () => {
    const pre = sql305.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    expect(list.sort()).toEqual([md5(functionBodyIn(sql293, "app_db_release_write_coverage_probe")), md5(functionBodyIn(sql305, "app_db_release_write_coverage_probe"))].sort());
    expect(pre).toContain("app_caixa_cancelar_conta(text[], text, text)");
    expect(sql305).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql305).toMatch(/--\s*Escopo-release: hml/);
  });

  it("cancelar conta do caixa: PIN conferido no servidor, mesma loja, tudo ou nada, nunca pedido pago, só tab_pedidos", () => {
    const c = stripComments(functionBodyIn(sql304, "app_caixa_cancelar_conta")).toLowerCase();
    expect(c).toContain("app_caixa_conferir_supervisor(v_loja, p_pin)");
    expect(c).toContain("v_caller.loja_id is distinct from v_loja");
    expect(c).toContain("v_p.loja_id is distinct from v_loja");
    expect(c).toContain("status not in ('recebido', 'preparando', 'finalizado')");
    expect(c).toContain("status_pagamento = 'pago'");
    expect(c).toContain("for update");
    expect([...c.matchAll(/\b(?:update|insert\s+into|delete\s+from)\s+public\.([a-z_]+)/g)].map((m) => m[1])).toEqual(["tab_pedidos"]);
    expect(sql304).not.toMatch(/grant execute on function public\.app_caixa_[^;]*\banon\b/i);
  });
});

describe("migration 307 — mais 1 excludedWriter do write fence (GPS do entregador, da migration 306)", () => {
  const sql307 = readMigration("307_write_fence_localizacao_entregador_excludedwriter.sql");
  const sql305 = readMigration("305_write_fence_caixa_cancelar_conta_excludedwriter.sql");
  const sql306 = readMigration("306_entrega_localizacao_entregador.sql");

  it("o corpo do probe é o da 305 fora do literal", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql307)).toBe(norm(sql305));
  });

  it("literal da 307 é o manifesto atual menos os da 325 e só acrescenta app_entregador_localizacao_registrar", () => {
    const literal = manifestLiteralIn(sql307);
    const atual = JSON.parse(JSON.stringify(MANIFESTO_ATE_327));
    expect(literal).toEqual({ ...atual, excludedWriters: atual.excludedWriters.filter((w) => !/^app_(conta_|loja_liberacao_)/.test(w.name)) });
    expect({ ...literal, excludedWriters: null }).toEqual({ ...manifestLiteralIn(sql305), excludedWriters: null });
    expect(literal.excludedWriters.length).toBe(manifestLiteralIn(sql305).excludedWriters.length + 1);
    expect(literal.excludedWriters.at(-1)).toEqual({ name: "app_entregador_localizacao_registrar", reason: "ENTREGA_APP_ENTREGADOR_FORA_DO_ESCOPO_PDB_I2D1" });
  });

  it("precheck pina as pré-imagens (305 e 307); cabeçalho PROPOSTA e escopo HML", () => {
    const pre = sql307.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    expect(list.sort()).toEqual([md5(functionBodyIn(sql305, "app_db_release_write_coverage_probe")), md5(functionBodyIn(sql307, "app_db_release_write_coverage_probe"))].sort());
    expect(pre).toContain("app_entregador_localizacao_registrar(double precision, double precision, real, real, real)");
    expect(sql307).toMatch(/PROPOSTA,\s*NÃO EXECUTADA/);
    expect(sql307).toMatch(/--\s*Escopo-release: hml/);
  });

  it("GPS do entregador: só o entregador logado, só com entrega na rua, grava só a tabela nova (nunca tab_pedidos)", () => {
    const c = stripComments(functionBodyIn(sql306, "app_entregador_localizacao_registrar")).toLowerCase();
    expect(c).toContain("e.usuario_id = v_caller.id and e.ativo");
    expect(c).toContain("p.entregue_cliente_em is null");
    expect(c).toContain("sem_entrega_em_rota");
    expect([...c.matchAll(/\b(?:update|insert\s+into|delete\s+from)\s+public\.([a-z_]+)/g)].map((m) => m[1])).toEqual(["tab_entregador_localizacao", "tab_entregador_localizacao"]);
    expect(sql306).not.toMatch(/grant execute on function public\.app_entregador_localizacao_registrar[^;]*\banon\b/i);
    expect(sql306).not.toMatch(/grant execute on function public\.app_entregas_mapa[^;]*\banon\b/i);
    // O cliente só vê a posição entre a saída e a confirmação com o código.
    const pub = stripComments(functionBodyIn(sql306, "pub_entrega_localizacao")).toLowerCase();
    expect(pub).toContain("v_pedido.entregue_cliente_em is not null");
    expect(pub).toContain("l.registrado_em >= v_pedido.saiu_entrega_em");
    expect(pub).toContain("app_limite_publico('rastrear_entrega'");
  });
});

describe("migration 325 — 3 excludedWriters do write fence (pagamento parcial, da migration 324)", () => {
  const sql325 = readMigration("325_write_fence_pagamento_parcial_excludedwriters.sql");
  const sql307 = readMigration("307_write_fence_localizacao_entregador_excludedwriter.sql");

  it("o corpo do probe é o da 307 fora do literal", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql325)).toBe(norm(sql307));
  });

  it("literal é IDÊNTICO ao manifesto atual e só acrescenta os 3 escritores do pagamento parcial", () => {
    const literal = manifestLiteralIn(sql325);
    const atual = JSON.parse(JSON.stringify(MANIFESTO_ATE_327));
    expect(literal).toEqual({ ...atual, excludedWriters: atual.excludedWriters.filter((w) => w.name !== "app_loja_liberacao_salvar") });
    expect({ ...literal, excludedWriters: null }).toEqual({ ...manifestLiteralIn(sql307), excludedWriters: null });
    expect(literal.excludedWriters.slice(-3).map((w) => w.name)).toEqual(["app_conta_receber_parcial", "app_conta_estornar_parcial", "app_conta_fechar_com_parciais"]);
    expect(sql325).toMatch(/--\s*Escopo-release: hml/);
  });
});

describe("migration 327 — 1 excludedWriter do write fence (módulos por empresa, da migration 326)", () => {
  const sql327 = readMigration("327_write_fence_modulos_excludedwriter.sql");
  const sql325 = readMigration("325_write_fence_pagamento_parcial_excludedwriters.sql");

  it("redefine o probe com o mesmo corpo da 325 fora do literal", () => {
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql327)).toBe(norm(sql325));
  });

  it("literal é o manifesto até a 327; precheck pina as pré-imagens (325 e 327); escopo HML", () => {
    expect(manifestLiteralIn(sql327)).toEqual(JSON.parse(JSON.stringify(MANIFESTO_ATE_327)));
    const pre = sql327.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    expect(list.sort()).toEqual([md5(functionBodyIn(sql325, "app_db_release_write_coverage_probe")), md5(functionBodyIn(sql327, "app_db_release_write_coverage_probe"))].sort());
    expect(sql327).toMatch(/--\s*Escopo-release: hml/);
  });
});

describe("migration 346 — 4 excludedWriters do write fence (pedidos do iFood, da migration 345)", () => {
  const sql346 = readMigration("346_write_fence_ifood_excludedwriters.sql");
  const sql327 = readMigration("327_write_fence_modulos_excludedwriter.sql");

  it("é a última definição do probe, com o mesmo corpo fora do literal", () => {
    expect(all.filter((def) => def.name === "app_db_release_write_coverage_probe").at(-1).file).toBe("346_write_fence_ifood_excludedwriters.sql");
    const re = /\$manifest\$[\s\S]*?\$manifest\$::jsonb/g;
    const norm = (sql) => functionBodyIn(sql, "app_db_release_write_coverage_probe").replace(re, "__MANIFEST_LITERAL__");
    expect(norm(sql346)).toBe(norm(sql327));
  });

  it("literal é IDÊNTICO ao manifesto atual; precheck pina as pré-imagens; escopo HML; cada escritor tem a trava no corpo", () => {
    expect(manifestLiteralIn(sql346)).toEqual(JSON.parse(JSON.stringify(WRITE_FENCE_MANIFEST)));
    const pre = sql346.match(/do \$pre\$([\s\S]*?)\$pre\$;/)[1];
    const list = pre.match(/v_md5 not in \(([^)]*)\)/)[1].match(/[0-9a-f]{32}/g);
    expect(list.sort()).toEqual([md5(functionBodyIn(sql327, "app_db_release_write_coverage_probe")), md5(functionBodyIn(sql346, "app_db_release_write_coverage_probe"))].sort());
    expect(sql346).toMatch(/--\s*Escopo-release: hml/);
    for (const nome of ["app_ifood_criar_pedido", "app_ifood_cancelar", "app_ifood_vincular", "app_ifood_baixar"]) {
      expect(finalDefinition(all, nome).body, nome).toContain("perform public.app_assert_business_write_allowed(null, null);");
    }
  });
});

describe("superfície de API", () => {
  it("api/*.js continua dentro do limite de 12 Vercel Functions (hoje 11; plano Hobby)", () => {
    expect(readdirSync(resolve(root, "api")).filter((name) => name.endsWith(".js"))).toHaveLength(11);
  });
});
