import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  exigir,
  lerMigracao,
  proibir,
  semComentariosSql,
  valoresDoIn,
} from "./testeMigracaoSql.js";
import {
  chamadasPerform,
  conferirAclServiceRole,
  conferirOwnerPostgres,
  conferirSecurityDefiner,
  conferirSemDml,
  conferirSequencia,
  conferirTransacaoUnica,
  criaOuSubstitui,
  extrairFuncao,
  nomesCriados,
  nomesSubstituidos,
  parametrosDe,
  posicao,
  prechecksEPostchecks,
  semDollarQuote,
  setDoUpdateAuxiliar,
} from "./testeManutencaoSql.js";

// Sentinela estrutural da migration 159 (B17): abort (RELEASING -> ABORTING ->
// FAILED), reopen (FAILED/CANCELED -> NORMAL) e o CHECK de event_type com 18
// valores, mais a prova estática do script de comportamento.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("159_maintenance_abort_reopen_orchestration.sql");
const bruto153 = lerMigracao("153_maintenance_release_orchestration_core.sql");
const comportamento = readFileSync(
  "supabase/tests/159_maintenance_abort_reopen_orchestration.behavior.sql",
  "utf8",
);
const comportamentoLimpo = semComentariosSql(comportamento);

const EVENT_TYPES_17 = [
  "NOTICE_STARTED",
  "NOTICE_TICK",
  "FENCE_STARTED",
  "DRAIN_STARTED",
  "OPERATION_BEGUN",
  "OPERATION_DRAINED",
  "OPERATION_EXPIRED",
  "QUIESCENCE_REACHED",
  "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED",
  "SMOKE_STARTED",
  "RECOVERY_STARTED",
  "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED",
  "MAINTENANCE_FAILED",
  "MAINTENANCE_CANCELED",
  "ORCHESTRATION_STARTED",
];
const EVENT_TYPES_18 = [...EVENT_TYPES_17, "MAINTENANCE_REOPENED"];

const STRUCTURAL_EDGES = [
  ["NORMAL", "NOTICE"],
  ["NOTICE", "FENCING"],
  ["FENCING", "DRAINING"],
  ["DRAINING", "QUIESCENT"],
  ["QUIESCENT", "RELEASING"],
  ["RELEASING", "SMOKE"],
  ["SMOKE", "NORMAL"],
  ["SMOKE", "RECOVERING"],
  ["RECOVERING", "FAILED"],
  ["RELEASING", "ABORTING"],
  ["ABORTING", "FAILED"],
  ["FENCING", "FAILED"],
  ["DRAINING", "FAILED"],
  ["NORMAL", "CANCELED"],
  ["NOTICE", "CANCELED"],
  ["QUIESCENT", "FAILED"],
];

const FN = {
  transition: "app_maintenance_orchestration_transition_internal",
  guard: "app_maintenance_orchestration_binding_guard",
  barrier: "app_maintenance_cutover_barrier_internal",
  fail: "app_maintenance_orchestration_fail",
  success: "app_maintenance_orchestration_success",
  writeAssert: "app_assert_business_write_allowed",
  abort: "app_maintenance_orchestration_abort",
  reopen: "app_maintenance_orchestration_reopen",
};
const CORE_INTOCADO = [FN.transition, FN.guard, FN.fail, FN.success, FN.writeAssert];

const ASSINATURA_ABORT = "integer, uuid, text, text, jsonb";
const ASSINATURA_REOPEN = "text, integer, uuid, text, text, jsonb";
const PARAMETROS_ABORT = [
  ["expected_version", "integer"],
  ["actor_user_id", "uuid"],
  ["actor_email", "text"],
  ["reason", "text"],
  ["metadata", "jsonb"],
];
const PARAMETROS_REOPEN = [["expected_phase", "text"], ...PARAMETROS_ABORT];
const CASOS = [
  [FN.abort, ASSINATURA_ABORT, PARAMETROS_ABORT],
  [FN.reopen, ASSINATURA_REOPEN, PARAMETROS_REOPEN],
];

const abort = extrairFuncao(sqlLimpo, FN.abort);
const reopen = extrairFuncao(sqlLimpo, FN.reopen);
const saltos = {
  abort: chamadasPerform(abort.corpo, FN.transition),
  reopen: chamadasPerform(reopen.corpo, FN.transition),
};
const { precheck, postcheck } = prechecksEPostchecks(sqlLimpo);
const transition153 = extrairFuncao(bruto153.limpo, FN.transition).corpo;
const foraDasFuncoes = sqlLimpo.replace(abort.bloco, "").replace(reopen.bloco, "");
const reTupla = ([de, para]) => new RegExp(`\\('${de}'\\s*,\\s*'${para}'\\)`, "i");

describe("migration 159 — existência e transação", () => {
  it("existe, é legível e é a única 159", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(159)).toEqual(["159_maintenance_abort_reopen_orchestration.sql"]);
  });

  it("é transacional: um BEGIN, um COMMIT final e nenhum ROLLBACK", () => {
    exigir(sqlLimpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    conferirTransacaoUnica(sqlLimpo);
  });
});

describe("migration 159 — abort e reopen existem exatamente uma vez", () => {
  it.each([FN.abort, FN.reopen])("%s é criada uma única vez", (nome) => {
    expect(nomesCriados(sqlLimpo).filter((criada) => criada === nome)).toEqual([nome]);
    exigir(sqlLimpo, [new RegExp(`create\\s+function\\s+public\\.${nome}\\s*\\(`, "i")]);
  });

  it("o postcheck exige função única, sem overload", () => {
    exigir(postcheck, [/esperado exatamente 1 função %, zero overload/i]);
  });

  it("cria somente abort e reopen, sem CREATE OR REPLACE", () => {
    expect(nomesCriados(sqlLimpo)).toEqual([FN.abort, FN.reopen]);
    expect(nomesSubstituidos(sqlLimpo)).toEqual([]);
  });
});

describe("migration 159 — assinaturas, SECURITY DEFINER e ACL", () => {
  it.each(CASOS)("%s tem a assinatura congelada e retorna void", (nome, assinatura, parametros) => {
    const { params, cabeca } = extrairFuncao(sqlLimpo, nome);
    expect(parametrosDe(params)).toEqual(parametros);
    exigir(cabeca, [/returns\s+void/i]);
    exigir(sqlLimpo, [`${nome}(${assinatura})`]);
  });

  it.each(CASOS)("%s é SECURITY DEFINER com search_path=public", (nome) => {
    conferirSecurityDefiner(extrairFuncao(sqlLimpo, nome).cabeca);
  });

  it.each(CASOS)("%s: owner postgres e ACL só service_role", (nome, assinatura) => {
    conferirOwnerPostgres(sqlLimpo, nome, assinatura);
    conferirAclServiceRole(sqlLimpo, nome, assinatura);
  });
});

describe("migration 159 — abort RELEASING -> ABORTING -> FAILED", () => {
  it("adquire a barrier exclusiva antes do primeiro salto", () => {
    const barreira = posicao(abort.corpo, new RegExp(`${FN.barrier}\\(\\s*true\\s*\\)`, "i"), "barrier exclusiva");
    const primeiroSalto = posicao(abort.corpo, new RegExp(`perform\\s+public\\.${FN.transition}`, "i"), "primeiro salto");
    expect(primeiroSalto).toBeGreaterThan(barreira);
  });

  it("dá exatamente dois saltos no core", () => {
    expect(saltos.abort).toHaveLength(2);
  });

  it.each([
    [0, { 0: "'RELEASING'", 1: "p_expected_version", 2: "'ABORTING'", 3: "null", 4: "null", 8: "'MAINTENANCE_ABORTED'", 9: "'api'" }],
    [1, { 0: "'ABORTING'", 1: "p_expected_version + 1", 2: "'FAILED'", 3: "null", 4: "null", 8: "'MAINTENANCE_FAILED'", 9: "'api'" }],
  ])("salto %i do abort passa os argumentos do contrato", (indice, esperado) => {
    for (const [posicaoDoArgumento, valor] of Object.entries(esperado)) {
      expect(saltos.abort[indice][posicaoDoArgumento], `argumento ${posicaoDoArgumento}`).toBe(valor);
    }
  });

  it("o delta de version é +2 por construção: só o core incrementa", () => {
    expect(saltos.abort).toHaveLength(2);
    proibir(abort.corpo, [/version\s*=\s*version\s*\+\s*1/i]);
    exigir(transition153, [/version\s*=\s*version\s*\+\s*1/i]);
  });

  it("grava aborted_at depois do segundo salto e abort_reason = p_reason", () => {
    const ultimoSalto = abort.corpo.lastIndexOf(`perform public.${FN.transition}`);
    expect(ultimoSalto).toBeGreaterThan(-1);
    expect(posicao(abort.corpo, /aborted_at\s*=\s*clock_timestamp\(\)/i, "aborted_at")).toBeGreaterThan(
      ultimoSalto,
    );
    const set = setDoUpdateAuxiliar(abort.corpo);
    exigir(set, [/aborted_at\s*=\s*clock_timestamp\(\)/i, /abort_reason\s*=\s*p_reason/i]);
    proibir(set, [/\bversion\s*=/i, /\bepoch\s*=/i, /result_code\s*=/i]);
  });

  it("não altera o epoch", () => {
    proibir(abort.corpo, [/epoch\s*=\s*epoch\s*\+\s*1/i]);
  });

  it("checa a fase RELEASING, depois a version e por fim o binding, antes do primeiro salto", () => {
    conferirSequencia(abort.corpo, [
      ["fase RELEASING", /v_phase is distinct from 'RELEASING'/i],
      ["version", /v_version is distinct from p_expected_version/i],
      ["binding", /v_release_id is null or v_target_sha is null/i],
      ["primeiro salto", new RegExp(`perform\\s+public\\.${FN.transition}`, "i")],
    ]);
  });
});

describe("migration 159 — reopen FAILED/CANCELED -> NORMAL", () => {
  it("aceita só FAILED/CANCELED e não chama o core", () => {
    exigir(reopen.corpo, [/p_expected_phase not in \('FAILED',\s*'CANCELED'\)/i]);
    expect(saltos.reopen).toHaveLength(0);
    proibir(reopen.corpo, [new RegExp(FN.transition, "i")]);
  });

  it("checa a fase esperada, depois a version e por fim o binding, antes do UPDATE", () => {
    conferirSequencia(reopen.corpo, [
      ["fase esperada", /v_phase is distinct from p_expected_phase/i],
      ["version", /v_version is distinct from p_expected_version/i],
      ["binding", /v_release_id is null or v_target_sha is null/i],
      ["update do state", /update\s+public\.app_maintenance_state/i],
    ]);
  });

  it.each([
    ["destino NORMAL", /phase\s*=\s*'NORMAL'/i],
    ["epoch + 1 no state", /epoch\s*=\s*epoch\s*\+\s*1/i],
    ["epoch + 1 no evento", /v_epoch\s*\+\s*1/i],
    ["version + 1", /version\s*=\s*version\s*\+\s*1/i],
    ["limpa release_id", /release_id\s*=\s*null/i],
    ["limpa target_sha", /target_sha\s*=\s*null/i],
    ["emite MAINTENANCE_REOPENED", /'MAINTENANCE_REOPENED'/],
    ["grava o evento", /insert\s+into\s+public\.app_maintenance_events/i],
  ])("reopen: %s", (_rotulo, padrao) => {
    exigir(reopen.corpo, [padrao]);
  });

  it("o evento de reopen tem release_id NULL, epoch+1, tipo e source corretos", () => {
    const achou = reopen.corpo.match(
      /insert\s+into\s+public\.app_maintenance_events\s*\(([\s\S]*?)\)\s*values\s*\(([\s\S]*?)\)\s*;/i,
    );
    expect(achou, "INSERT de evento em reopen não encontrado").toBeTruthy();
    const separar = (lista) => lista.split(",").map((item) => item.replace(/\s+/g, " ").trim());
    const colunas = separar(achou[1]);
    const valores = separar(achou[2]);
    const valorDe = (coluna) => {
      const indice = colunas.indexOf(coluna);
      expect(indice, `coluna ${coluna} no INSERT de evento`).toBeGreaterThan(-1);
      return valores[indice];
    };
    expect(valorDe("release_id")).toBe("null");
    expect(valorDe("maintenance_epoch")).toMatch(/v_epoch\s*\+\s*1/i);
    expect(valorDe("event_type")).toBe("'MAINTENANCE_REOPENED'");
    expect(valorDe("source")).toBe("'api'");
  });
});

describe("migration 159 — CHECK de event_type com 18 valores e core intacto", () => {
  it("o CHECK novo traz exatamente os 18 valores, na ordem", () => {
    expect(EVENT_TYPES_17).toHaveLength(17);
    expect(EVENT_TYPES_18).toHaveLength(18);
    exigir(sql, [/17 -> 18 valores/i, "'MAINTENANCE_REOPENED'", ...EVENT_TYPES_17.map((tipo) => `'${tipo}'`)]);
    exigir(precheck, [/divergente do contrato canônico de 17 valores/i]);
    exigir(postcheck, [/divergente do contrato canônico de 18 valores/i]);
    const recorte = sqlLimpo.slice(
      posicao(sqlLimpo, /add constraint app_maintenance_events_event_type_check/i, "CHECK substituto"),
    );
    expect(valoresDoIn(recorte, "app_maintenance_events_event_type_check")).toEqual(EVENT_TYPES_18);
  });

  it("as 16 edges do transition_internal continuam intactas", () => {
    expect(STRUCTURAL_EDGES).toHaveLength(16);
    for (const bloco of [precheck, postcheck]) {
      exigir(bloco, [/esperado validar 16 edges estruturais/i, ...STRUCTURAL_EDGES.map(reTupla)]);
    }
    exigir(sqlLimpo, [/não deveria conter FAILED->NORMAL nem CANCELED->NORMAL/i]);
  });

  it("o binding_guard não foi substituído e o marcador B17 segue em 153, pré e pós-check", () => {
    proibir(sqlLimpo, [criaOuSubstitui(FN.guard)]);
    exigir(bruto153.bruto, [/FUTURE B17 REOPEN CLEAR/]);
    exigir(precheck, [/FUTURE B17 REOPEN CLEAR/i]);
    exigir(postcheck, [/FUTURE B17 REOPEN CLEAR/i]);
  });

  it("o transition_internal não foi substituído", () => {
    proibir(sqlLimpo, [criaOuSubstitui(FN.transition)]);
  });

  it("o fail não foi ampliado para RELEASING/ABORTING/SMOKE", () => {
    proibir(sqlLimpo, [criaOuSubstitui(FN.fail)]);
    exigir(postcheck, [/fail não deveria ser ampliado para RELEASING\/ABORTING\/SMOKE/i]);
    exigir(precheck, [/fail não deveria aceitar RELEASING\/ABORTING\/SMOKE/i]);
  });
});

describe("migration 159 — zero DML em app_release_runs e zero API/UI", () => {
  it("não há UPDATE/INSERT/DELETE em app_release_runs, no arquivo nem nos corpos", () => {
    conferirSemDml([sqlLimpo, abort.corpo, reopen.corpo], "app_release_runs");
  });

  it.each([/api\/maintenance/i, /MaintenanceAdmin/i, /App\.jsx/i])(
    "nenhuma API/UI criada (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );

  it("sem segredo e sem arquivo de API/UI de abort/reopen em src", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
    expect(readdirSync("src").filter((nome) => /abort|reopen/i.test(nome))).toEqual([]);
  });

  it.each(CORE_INTOCADO)("não substitui o core existente %s", (nome) => {
    proibir(sqlLimpo, [criaOuSubstitui(nome)]);
  });

  it("não faz DML fora dos corpos das funções", () => {
    proibir(foraDasFuncoes, [/^\s*insert\s+into/im, /^\s*update\s+public\./im, /^\s*delete\s+from/im]);
  });
});

describe("behavioral 159 — segurança estática", () => {
  const nivelZero = semDollarQuote(comportamentoLimpo);
  const corposPlpgsql = [...comportamento.matchAll(/\$[a-zA-Z0-9_]*\$([\s\S]*?)\$[a-zA-Z0-9_]*\$/g)].map(
    (par) => par[1],
  );

  it("tem BEGIN, SAVEPOINTs com ROLLBACK TO, ROLLBACK final e nenhum COMMIT no topo", () => {
    const savepoints = nivelZero.match(/^\s*SAVEPOINT\s+\w+\s*;/gim) || [];
    const rollbackParcial = nivelZero.match(/^\s*ROLLBACK\s+TO\s+SAVEPOINT\s+\w+\s*;/gim) || [];
    const rollbackFinal = (nivelZero.match(/^\s*ROLLBACK\s*;/gim) || []).filter(
      (instrucao) => !/ROLLBACK\s+TO\s+SAVEPOINT/i.test(instrucao),
    );
    expect(nivelZero.match(/^\s*BEGIN\s*;/gim) || []).toHaveLength(1);
    expect(savepoints.length).toBeGreaterThanOrEqual(1);
    expect(rollbackParcial).toHaveLength(savepoints.length);
    expect(rollbackFinal).toHaveLength(1);
    expect(nivelZero.match(/^\s*COMMIT\s*;/gim) || []).toHaveLength(0);
  });

  it("nenhum controle de transação dentro do PL/pgSQL e nenhum COMMIT no arquivo", () => {
    for (const corpo of corposPlpgsql) {
      const semLinhaComentario = corpo.replace(/--.*$/gm, "");
      proibir(semLinhaComentario, [
        /^\s*COMMIT\s*;/im,
        /^\s*ROLLBACK\s*;/im,
        /^\s*ROLLBACK\s+TO\s+SAVEPOINT/im,
        /^\s*SAVEPOINT\s+/im,
      ]);
    }
    proibir(comportamentoLimpo, [/^\s*COMMIT\s*;/im]);
  });

  it.each(["A", "B", "C", "D", "E", "F", "G", "H"])("cobre o CENARIO %s", (letra) => {
    exigir(comportamento, [new RegExp(`CENARIO ${letra}`, "i")]);
  });

  it("cobre FALSE_PASS fail-closed e as RPCs envolvidas", () => {
    exigir(comportamento, [
      /FALSE_PASS/i,
      /app_maintenance_orchestration_abort/i,
      /app_maintenance_orchestration_reopen/i,
      /app_assert_business_write_allowed/i,
    ]);
  });
});
