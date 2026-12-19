import { readFileSync, readdirSync } from "node:fs";
import { it, expect, describe } from "vitest";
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

// Guarda estrutural da migration 159 (etapa B17): abort (RELEASING para
// ABORTING para FAILED), reopen (FAILED ou CANCELED para NORMAL) e o CHECK de
// event_type ampliado para 18 valores. Inclui também a prova estática do
// script de comportamento que acompanha a migration.

const ARQUIVO_159 = "159_maintenance_abort_reopen_orchestration.sql";
const { bruto: sql, limpo: sqlLimpo } = lerMigracao(ARQUIVO_159);
const migration153 = lerMigracao("153_maintenance_release_orchestration_core.sql");
const scriptDeComportamento = readFileSync(
  "supabase/tests/159_maintenance_abort_reopen_orchestration.behavior.sql",
  "utf8",
);
const scriptDeComportamentoLimpo = semComentariosSql(scriptDeComportamento);

const TIPOS_DE_EVENTO_ANTES = [
  "NOTICE_STARTED", "NOTICE_TICK", "FENCE_STARTED", "DRAIN_STARTED", "OPERATION_BEGUN",
  "OPERATION_DRAINED", "OPERATION_EXPIRED", "QUIESCENCE_REACHED", "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED", "SMOKE_STARTED", "RECOVERY_STARTED", "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED", "MAINTENANCE_FAILED", "MAINTENANCE_CANCELED", "ORCHESTRATION_STARTED",
];
const TIPOS_DE_EVENTO_DEPOIS = [...TIPOS_DE_EVENTO_ANTES, "MAINTENANCE_REOPENED"];

// As 16 transições estruturais do núcleo, que a 159 não pode alterar.
const TRANSICOES_ESTRUTURAIS = [
  ["NORMAL", "NOTICE"], ["NOTICE", "FENCING"], ["FENCING", "DRAINING"],
  ["DRAINING", "QUIESCENT"], ["QUIESCENT", "RELEASING"], ["RELEASING", "SMOKE"],
  ["SMOKE", "NORMAL"], ["SMOKE", "RECOVERING"], ["RECOVERING", "FAILED"],
  ["RELEASING", "ABORTING"], ["ABORTING", "FAILED"], ["FENCING", "FAILED"],
  ["DRAINING", "FAILED"], ["NORMAL", "CANCELED"], ["NOTICE", "CANCELED"],
  ["QUIESCENT", "FAILED"],
];

const NOMES = {
  transition: "app_maintenance_orchestration_transition_internal",
  guard: "app_maintenance_orchestration_binding_guard",
  barrier: "app_maintenance_cutover_barrier_internal",
  fail: "app_maintenance_orchestration_fail",
  success: "app_maintenance_orchestration_success",
  assertDeEscrita: "app_assert_business_write_allowed",
  abort: "app_maintenance_orchestration_abort",
  reopen: "app_maintenance_orchestration_reopen",
};
const FUNCOES_DO_NUCLEO_QUE_NAO_MUDAM = [
  NOMES.transition,
  NOMES.guard,
  NOMES.fail,
  NOMES.success,
  NOMES.assertDeEscrita,
];

const ARGUMENTOS_DO_ABORT = "integer, uuid, text, text, jsonb";
const ARGUMENTOS_DO_REOPEN = "text, integer, uuid, text, text, jsonb";
const PARAMETROS_DO_ABORT = [
  ["expected_version", "integer"], ["actor_user_id", "uuid"], ["actor_email", "text"],
  ["reason", "text"], ["metadata", "jsonb"],
];
const PARAMETROS_DO_REOPEN = [["expected_phase", "text"], ...PARAMETROS_DO_ABORT];
const CASOS_DE_ASSINATURA = [
  [NOMES.abort, ARGUMENTOS_DO_ABORT, PARAMETROS_DO_ABORT],
  [NOMES.reopen, ARGUMENTOS_DO_REOPEN, PARAMETROS_DO_REOPEN],
];

// --- recortes do SQL ---

const funcaoAbort = extrairFuncao(sqlLimpo, NOMES.abort);
const funcaoReopen = extrairFuncao(sqlLimpo, NOMES.reopen);
// Chamadas ao núcleo de transições feitas por cada função.
const chamadasAoNucleo = {
  abort: chamadasPerform(funcaoAbort.corpo, NOMES.transition),
  reopen: chamadasPerform(funcaoReopen.corpo, NOMES.transition),
};
const { precheck, postcheck } = prechecksEPostchecks(sqlLimpo);
const corpoDoNucleoNa153 = extrairFuncao(migration153.limpo, NOMES.transition).corpo;
const sqlSemAbortEReopen = sqlLimpo.replace(funcaoAbort.bloco, "").replace(funcaoReopen.bloco, "");
const padraoDaTransicao = ([de, para]) => new RegExp(`\\('${de}'\\s*,\\s*'${para}'\\)`, "i");

describe("migration 159: arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é a única migration 159", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
    expect(arquivosDaMigracao(159)).toEqual([ARQUIVO_159]);
  });

  it("transação única: um BEGIN, um COMMIT final e nenhum ROLLBACK", () => {
    exigir(sqlLimpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    conferirTransacaoUnica(sqlLimpo);
  });
});

describe("migration 159: abort e reopen existem uma única vez", () => {
  it.each([NOMES.abort, NOMES.reopen])("%s é criada uma única vez", (nome) => {
    expect(nomesCriados(sqlLimpo).filter((criada) => criada === nome)).toEqual([nome]);
    exigir(sqlLimpo, [new RegExp(`create\\s+function\\s+public\\.${nome}\\s*\\(`, "i")]);
  });

  it("o postcheck exige função única, sem overload", () => {
    exigir(postcheck, [/esperado exatamente 1 função %, zero overload/i]);
  });

  it("cria só abort e reopen, sem CREATE OR REPLACE", () => {
    expect(nomesCriados(sqlLimpo)).toEqual([NOMES.abort, NOMES.reopen]);
    expect(nomesSubstituidos(sqlLimpo)).toEqual([]);
  });
});

describe("migration 159: assinaturas, SECURITY DEFINER e permissões", () => {
  it.each(CASOS_DE_ASSINATURA)("%s tem a assinatura congelada e retorna void", (nome, assinatura, parametros) => {
    const { params, cabeca } = extrairFuncao(sqlLimpo, nome);
    expect(parametrosDe(params)).toEqual(parametros);
    exigir(cabeca, [/returns\s+void/i]);
    exigir(sqlLimpo, [`${nome}(${assinatura})`]);
  });

  it.each(CASOS_DE_ASSINATURA)("%s é SECURITY DEFINER com search_path=public", (nome) => {
    conferirSecurityDefiner(extrairFuncao(sqlLimpo, nome).cabeca);
  });

  it.each(CASOS_DE_ASSINATURA)("%s: dono postgres e ACL só para service_role", (nome, assinatura) => {
    conferirOwnerPostgres(sqlLimpo, nome, assinatura);
    conferirAclServiceRole(sqlLimpo, nome, assinatura);
  });
});

describe("migration 159: abort (RELEASING para ABORTING para FAILED)", () => {
  it("pega a barrier exclusiva antes do primeiro salto", () => {
    const posicaoDaBarreira = posicao(
      funcaoAbort.corpo,
      new RegExp(`${NOMES.barrier}\\(\\s*true\\s*\\)`, "i"),
      "barrier exclusiva",
    );
    const posicaoDoPrimeiroSalto = posicao(
      funcaoAbort.corpo,
      new RegExp(`perform\\s+public\\.${NOMES.transition}`, "i"),
      "primeiro salto",
    );
    expect(posicaoDoPrimeiroSalto).toBeGreaterThan(posicaoDaBarreira);
  });

  it("faz exatamente dois saltos no núcleo", () => {
    expect(chamadasAoNucleo.abort).toHaveLength(2);
  });

  it.each([
    [0, { 0: "'RELEASING'", 1: "p_expected_version", 2: "'ABORTING'", 3: "null", 4: "null", 8: "'MAINTENANCE_ABORTED'", 9: "'api'" }],
    [1, { 0: "'ABORTING'", 1: "p_expected_version + 1", 2: "'FAILED'", 3: "null", 4: "null", 8: "'MAINTENANCE_FAILED'", 9: "'api'" }],
  ])("o salto %i do abort passa os argumentos do contrato", (indice, esperado) => {
    for (const [posicaoDoArgumento, valor] of Object.entries(esperado)) {
      expect(chamadasAoNucleo.abort[indice][posicaoDoArgumento], `argumento ${posicaoDoArgumento}`).toBe(valor);
    }
  });

  it("a version sobe 2 por construção: só o núcleo incrementa", () => {
    expect(chamadasAoNucleo.abort).toHaveLength(2);
    proibir(funcaoAbort.corpo, [/version\s*=\s*version\s*\+\s*1/i]);
    exigir(corpoDoNucleoNa153, [/version\s*=\s*version\s*\+\s*1/i]);
  });

  it("grava aborted_at depois do segundo salto e abort_reason = p_reason", () => {
    const posicaoDoUltimoSalto = funcaoAbort.corpo.lastIndexOf(`perform public.${NOMES.transition}`);
    expect(posicaoDoUltimoSalto).toBeGreaterThan(-1);
    expect(
      posicao(funcaoAbort.corpo, /aborted_at\s*=\s*clock_timestamp\(\)/i, "aborted_at"),
    ).toBeGreaterThan(posicaoDoUltimoSalto);
    const trechoSet = setDoUpdateAuxiliar(funcaoAbort.corpo);
    exigir(trechoSet, [/aborted_at\s*=\s*clock_timestamp\(\)/i, /abort_reason\s*=\s*p_reason/i]);
    proibir(trechoSet, [/\bversion\s*=/i, /\bepoch\s*=/i, /result_code\s*=/i]);
  });

  it("não altera a epoch", () => {
    proibir(funcaoAbort.corpo, [/epoch\s*=\s*epoch\s*\+\s*1/i]);
  });

  it("confere a fase RELEASING, depois a version e por fim o vínculo, antes do primeiro salto", () => {
    conferirSequencia(funcaoAbort.corpo, [
      ["fase RELEASING", /v_phase is distinct from 'RELEASING'/i],
      ["version", /v_version is distinct from p_expected_version/i],
      ["binding", /v_release_id is null or v_target_sha is null/i],
      ["primeiro salto", new RegExp(`perform\\s+public\\.${NOMES.transition}`, "i")],
    ]);
  });
});

describe("migration 159: reopen (FAILED ou CANCELED para NORMAL)", () => {
  it("aceita só FAILED e CANCELED e não chama o núcleo", () => {
    exigir(funcaoReopen.corpo, [/p_expected_phase not in \('FAILED',\s*'CANCELED'\)/i]);
    expect(chamadasAoNucleo.reopen).toHaveLength(0);
    proibir(funcaoReopen.corpo, [new RegExp(NOMES.transition, "i")]);
  });

  it("confere a fase esperada, depois a version e por fim o vínculo, antes do UPDATE", () => {
    conferirSequencia(funcaoReopen.corpo, [
      ["fase esperada", /v_phase is distinct from p_expected_phase/i],
      ["version", /v_version is distinct from p_expected_version/i],
      ["binding", /v_release_id is null or v_target_sha is null/i],
      ["update do estado", /update\s+public\.app_maintenance_state/i],
    ]);
  });

  it.each([
    ["destino NORMAL", /phase\s*=\s*'NORMAL'/i],
    ["epoch + 1 no estado", /epoch\s*=\s*epoch\s*\+\s*1/i],
    ["epoch + 1 no evento", /v_epoch\s*\+\s*1/i],
    ["version + 1", /version\s*=\s*version\s*\+\s*1/i],
    ["limpa release_id", /release_id\s*=\s*null/i],
    ["limpa target_sha", /target_sha\s*=\s*null/i],
    ["emite MAINTENANCE_REOPENED", /'MAINTENANCE_REOPENED'/],
    ["grava o evento", /insert\s+into\s+public\.app_maintenance_events/i],
  ])("reopen: %s", (_rotulo, padrao) => {
    exigir(funcaoReopen.corpo, [padrao]);
  });

  it("o evento de reopen tem release_id nulo, epoch+1, tipo e origem corretos", () => {
    const insercao = funcaoReopen.corpo.match(
      /insert\s+into\s+public\.app_maintenance_events\s*\(([\s\S]*?)\)\s*values\s*\(([\s\S]*?)\)\s*;/i,
    );
    expect(insercao, "INSERT de evento em reopen não encontrado").toBeTruthy();
    const separarPorVirgula = (lista) => lista.split(",").map((item) => item.replace(/\s+/g, " ").trim());
    const colunas = separarPorVirgula(insercao[1]);
    const valores = separarPorVirgula(insercao[2]);
    const valorDaColuna = (coluna) => {
      const indice = colunas.indexOf(coluna);
      expect(indice, `coluna ${coluna} no INSERT de evento`).toBeGreaterThan(-1);
      return valores[indice];
    };
    expect(valorDaColuna("release_id")).toBe("null");
    expect(valorDaColuna("maintenance_epoch")).toMatch(/v_epoch\s*\+\s*1/i);
    expect(valorDaColuna("event_type")).toBe("'MAINTENANCE_REOPENED'");
    expect(valorDaColuna("source")).toBe("'api'");
  });
});

describe("migration 159: CHECK de event_type com 18 valores e núcleo intacto", () => {
  it("o CHECK novo lista exatamente os 18 valores, na ordem", () => {
    expect(TIPOS_DE_EVENTO_ANTES).toHaveLength(17);
    expect(TIPOS_DE_EVENTO_DEPOIS).toHaveLength(18);
    exigir(sql, [/17 -> 18 valores/i, "'MAINTENANCE_REOPENED'", ...TIPOS_DE_EVENTO_ANTES.map((tipo) => `'${tipo}'`)]);
    exigir(precheck, [/divergente do contrato canônico de 17 valores/i]);
    exigir(postcheck, [/divergente do contrato canônico de 18 valores/i]);
    const trechoDoCheck = sqlLimpo.slice(
      posicao(sqlLimpo, /add constraint app_maintenance_events_event_type_check/i, "CHECK substituto"),
    );
    expect(valoresDoIn(trechoDoCheck, "app_maintenance_events_event_type_check")).toEqual(TIPOS_DE_EVENTO_DEPOIS);
  });

  it("as 16 transições do transition_internal seguem intactas", () => {
    expect(TRANSICOES_ESTRUTURAIS).toHaveLength(16);
    for (const bloco of [precheck, postcheck]) {
      exigir(bloco, [/esperado validar 16 edges estruturais/i, ...TRANSICOES_ESTRUTURAIS.map(padraoDaTransicao)]);
    }
    exigir(sqlLimpo, [/não deveria conter FAILED->NORMAL nem CANCELED->NORMAL/i]);
  });

  it("o binding_guard não é substituído e o marcador B17 segue na 153, no precheck e no postcheck", () => {
    proibir(sqlLimpo, [criaOuSubstitui(NOMES.guard)]);
    exigir(migration153.bruto, [/FUTURE B17 REOPEN CLEAR/]);
    exigir(precheck, [/FUTURE B17 REOPEN CLEAR/i]);
    exigir(postcheck, [/FUTURE B17 REOPEN CLEAR/i]);
  });

  it("o transition_internal não é substituído", () => {
    proibir(sqlLimpo, [criaOuSubstitui(NOMES.transition)]);
  });

  it("o fail não é ampliado para RELEASING, ABORTING nem SMOKE", () => {
    proibir(sqlLimpo, [criaOuSubstitui(NOMES.fail)]);
    exigir(postcheck, [/fail não deveria ser ampliado para RELEASING\/ABORTING\/SMOKE/i]);
    exigir(precheck, [/fail não deveria aceitar RELEASING\/ABORTING\/SMOKE/i]);
  });
});

describe("migration 159: sem DML em app_release_runs e sem API nem tela", () => {
  it("nenhum UPDATE/INSERT/DELETE em app_release_runs, no arquivo nem nos corpos", () => {
    conferirSemDml([sqlLimpo, funcaoAbort.corpo, funcaoReopen.corpo], "app_release_runs");
  });

  it.each([/api\/maintenance/i, /MaintenanceAdmin/i, /App\.jsx/i])(
    "nenhuma API ou tela é criada (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );

  it("sem segredo no arquivo e sem arquivo de API/tela de abort ou reopen em src", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
    expect(readdirSync("src").filter((nome) => /abort|reopen/i.test(nome))).toEqual([]);
  });

  it.each(FUNCOES_DO_NUCLEO_QUE_NAO_MUDAM)("não substitui a função do núcleo %s", (nome) => {
    proibir(sqlLimpo, [criaOuSubstitui(nome)]);
  });

  it("não faz DML fora dos corpos das funções", () => {
    proibir(sqlSemAbortEReopen, [/^\s*insert\s+into/im, /^\s*update\s+public\./im, /^\s*delete\s+from/im]);
  });
});

describe("script de comportamento da 159: segurança estática", () => {
  const textoDoNivelZero = semDollarQuote(scriptDeComportamentoLimpo);
  const corposPlpgsql = [...scriptDeComportamento.matchAll(/\$[a-zA-Z0-9_]*\$([\s\S]*?)\$[a-zA-Z0-9_]*\$/g)].map(
    (trecho) => trecho[1],
  );

  it("tem BEGIN, SAVEPOINTs com ROLLBACK TO, ROLLBACK final e nenhum COMMIT no nível principal", () => {
    const savepoints = textoDoNivelZero.match(/^\s*SAVEPOINT\s+\w+\s*;/gim) || [];
    const rollbacksParciais = textoDoNivelZero.match(/^\s*ROLLBACK\s+TO\s+SAVEPOINT\s+\w+\s*;/gim) || [];
    const rollbacksFinais = (textoDoNivelZero.match(/^\s*ROLLBACK\s*;/gim) || []).filter(
      (instrucao) => !/ROLLBACK\s+TO\s+SAVEPOINT/i.test(instrucao),
    );
    expect(textoDoNivelZero.match(/^\s*BEGIN\s*;/gim) || []).toHaveLength(1);
    expect(savepoints.length).toBeGreaterThanOrEqual(1);
    expect(rollbacksParciais).toHaveLength(savepoints.length);
    expect(rollbacksFinais).toHaveLength(1);
    expect(textoDoNivelZero.match(/^\s*COMMIT\s*;/gim) || []).toHaveLength(0);
  });

  it("nenhum controle de transação dentro do PL/pgSQL e nenhum COMMIT no arquivo", () => {
    for (const corpo of corposPlpgsql) {
      const semComentarioDeLinha = corpo.replace(/--.*$/gm, "");
      proibir(semComentarioDeLinha, [
        /^\s*COMMIT\s*;/im,
        /^\s*ROLLBACK\s*;/im,
        /^\s*ROLLBACK\s+TO\s+SAVEPOINT/im,
        /^\s*SAVEPOINT\s+/im,
      ]);
    }
    proibir(scriptDeComportamentoLimpo, [/^\s*COMMIT\s*;/im]);
  });

  it.each(["A", "B", "C", "D", "E", "F", "G", "H"])("cobre o CENARIO %s", (letra) => {
    exigir(scriptDeComportamento, [new RegExp(`CENARIO ${letra}`, "i")]);
  });

  it("cobre FALSE_PASS (falha fechada) e as RPCs envolvidas", () => {
    exigir(scriptDeComportamento, [
      /FALSE_PASS/i,
      /app_maintenance_orchestration_abort/i,
      /app_maintenance_orchestration_reopen/i,
      /app_assert_business_write_allowed/i,
    ]);
  });
});
