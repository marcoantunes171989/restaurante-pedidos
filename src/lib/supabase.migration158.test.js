import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { it, expect, describe } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  exigir,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";
import {
  conferirAclServiceRole,
  conferirOwnerPostgres,
  conferirSecurityDefiner,
  conferirSemDml,
  conferirTransacaoUnica,
  criaOuSubstitui,
  extrairFuncao,
  fasesPermitidasNoFail,
  nomesCriados,
  nomesSubstituidos,
  parametrosDe,
  posicao,
  prechecksEPostchecks,
  primeiraChamada,
  semCorposDeFuncao,
  semDollarQuote,
} from "./testeManutencaoSql.js";

// Guarda estrutural da migration 158 (reconciliação dos dois estados possíveis
// da 157): os corpos de smoke, success, recover e fail precisam ser idênticos
// aos da 157, e a própria 157 não pode ter mudado.

const CAMINHO_DA_157 = "supabase/migrations/157_maintenance_smoke_recovery_orchestration.sql";
const BLOB_GIT_DA_157 = "e887d2d1c67f37067344837d67f57c7ee509c6ca";
const SHA256_DA_157 = "eb7f5139acf81df40f7be36e296678121464d7b3e30ba2e1a524644fe5283a9c";

const ARQUIVO_158 = "158_maintenance_smoke_recovery_reconciliation.sql";
const { bruto: sql, limpo: sqlLimpo } = lerMigracao(ARQUIVO_158);
const { bruto: sqlDa157, limpo: sqlLimpoDa157 } = lerMigracao("157_maintenance_smoke_recovery_orchestration.sql");
const textoMigration138 = lerMigracao("138_release_control_plane.sql").bruto;
const sqlLimpoDa153 = lerMigracao("153_maintenance_release_orchestration_core.sql").limpo;

const TIPOS_DE_EVENTO_ESPERADOS = [
  "NOTICE_STARTED", "NOTICE_TICK", "FENCE_STARTED", "DRAIN_STARTED", "OPERATION_BEGUN",
  "OPERATION_DRAINED", "OPERATION_EXPIRED", "QUIESCENCE_REACHED", "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED", "SMOKE_STARTED", "RECOVERY_STARTED", "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED", "MAINTENANCE_FAILED", "MAINTENANCE_CANCELED", "ORCHESTRATION_STARTED",
];

const TRANSICOES_DA_B16 = [
  ["RELEASING", "SMOKE"], ["SMOKE", "NORMAL"], ["SMOKE", "RECOVERING"],
  ["RECOVERING", "FAILED"],
];

const TRANSICOES_ESTRUTURAIS = [
  ["NORMAL", "NOTICE"], ["NOTICE", "FENCING"], ["FENCING", "DRAINING"],
  ["DRAINING", "QUIESCENT"], ["QUIESCENT", "RELEASING"],
  ...TRANSICOES_DA_B16,
  ["RELEASING", "ABORTING"], ["ABORTING", "FAILED"], ["FENCING", "FAILED"],
  ["DRAINING", "FAILED"], ["NORMAL", "CANCELED"], ["NOTICE", "CANCELED"],
  ["QUIESCENT", "FAILED"],
];

const NOMES = {
  transition: "app_maintenance_orchestration_transition_internal",
  guard: "app_maintenance_orchestration_binding_guard",
  barrier: "app_maintenance_cutover_barrier_internal",
  smoke: "app_maintenance_orchestration_smoke",
  success: "app_maintenance_orchestration_success",
  recover: "app_maintenance_orchestration_recover",
  fail: "app_maintenance_orchestration_fail",
};
const FUNCOES_RESERVADAS_PARA_B17_A_B19 = [
  "app_maintenance_orchestration_abort", "app_maintenance_orchestration_reopen",
  "app_maintenance_orchestration_rehearsal", "app_maintenance_orchestration_readiness",
  "app_maintenance_orchestration_notice_tick",
];

const ARGUMENTOS_DAS_RPCS_PUBLICAS = "integer, uuid, text, text, jsonb";
const ARGUMENTOS_DO_FAIL = "text, integer, uuid, text, text, jsonb";
const PARAMETROS_DAS_RPCS_PUBLICAS = [
  ["expected_version", "integer"], ["actor_user_id", "uuid"], ["actor_email", "text"],
  ["reason", "text"], ["metadata", "jsonb"],
];
const PARAMETROS_DO_FAIL = [["expected_phase", "text"], ...PARAMETROS_DAS_RPCS_PUBLICAS];
const RPCS_PUBLICAS = [NOMES.smoke, NOMES.success, NOMES.recover];
const AS_QUATRO_FUNCOES = [...RPCS_PUBLICAS, NOMES.fail];
const AUXILIARES_INTERNOS = [NOMES.transition, NOMES.guard, NOMES.barrier];

const padraoDaTupla = ([primeiro, segundo]) => new RegExp(`\\('${primeiro}'\\s*,\\s*'${segundo}'\\)`, "i");
const normalizarQuebrasDeLinha = (texto) => texto.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

// Versões novas (158) e antigas (157) das quatro funções.
const funcoesNa158 = Object.fromEntries(AS_QUATRO_FUNCOES.map((nome) => [nome, extrairFuncao(sqlLimpo, nome)]));
const funcoesNa157 = Object.fromEntries(AS_QUATRO_FUNCOES.map((nome) => [nome, extrairFuncao(sqlLimpoDa157, nome)]));
const chamadasAoNucleo = Object.fromEntries(
  AS_QUATRO_FUNCOES.map((nome) => [nome, primeiraChamada(funcoesNa158[nome].corpo, NOMES.transition)]),
);
const corpoDoNucleoNa153 = extrairFuncao(sqlLimpoDa153, NOMES.transition).corpo;
const { precheck, postcheck } = prechecksEPostchecks(sqlLimpo);
const textoDoApply = semCorposDeFuncao(sqlLimpo);
const sqlSemAsFuncoes = AS_QUATRO_FUNCOES.reduce((texto, nome) => texto.replace(funcoesNa158[nome].bloco, ""), sqlLimpo);

/** COMMENT ON FUNCTION executável (fora de corpos e blocos DO), indexado pelo nome da função. */
function comentariosDasFuncoes(texto) {
  const encontrados = semDollarQuote(texto).matchAll(
    /comment\s+on\s+function\s+public\.(\w+)\s*\(([^)]*)\)\s+is\s+'((?:[^']|'')*)'\s*;/gi,
  );
  return Object.fromEntries([...encontrados].map((trecho) => [trecho[1], trecho[3].replace(/''/g, "'")]));
}
const comentariosDa158 = comentariosDasFuncoes(sql);
const comentariosDa157 = comentariosDasFuncoes(sqlDa157);

describe("migration 158: a 157 é imutável", () => {
  it("o arquivo da 157 não mudou: sem diff, e blob e SHA256 (com LF) batem com o contrato", () => {
    execFileSync("git", ["diff", "--exit-code", "--", CAMINHO_DA_157], { stdio: ["ignore", "pipe", "pipe"] });

    const blobAtual = execFileSync("git", ["rev-parse", `HEAD:${CAMINHO_DA_157}`], {
      encoding: "utf8",
    }).trim();
    expect(blobAtual).toBe(BLOB_GIT_DA_157);

    const calcularSha256 = (conteudo) => createHash("sha256").update(conteudo).digest("hex");
    expect(calcularSha256(execFileSync("git", ["cat-file", "-p", BLOB_GIT_DA_157]))).toBe(SHA256_DA_157);
    expect(calcularSha256(normalizarQuebrasDeLinha(sqlDa157))).toBe(SHA256_DA_157);
  });
});

describe("migration 158: arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é a única migration 158", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
    expect(arquivosDaMigracao(158)).toEqual([ARQUIVO_158]);
  });

  it("transação única: um BEGIN, um COMMIT final e nenhum ROLLBACK", () => {
    exigir(sqlLimpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    conferirTransacaoUnica(sqlLimpo);
  });
});

describe("migration 158: precheck do histórico da 157", () => {
  it("exige exatamente 1 registro com o nome da 157 no histórico, antes do primeiro CREATE OR REPLACE", () => {
    exigir(precheck, [
      /supabase_migrations\.schema_migrations/i,
      /name = '157_maintenance_smoke_recovery_orchestration'/i,
      /esperado exatamente 1 history name=157_maintenance_smoke_recovery_orchestration/i,
      /v_history157 is distinct from 1/i,
    ]);
    const posicaoDoBlocoDo = posicao(sqlLimpo, /do\s+\$\$/i, "bloco DO");
    const posicaoDoCreate = posicao(sqlLimpo, /create\s+or\s+replace\s+function/i, "create or replace");
    expect(posicaoDoCreate).toBeGreaterThan(posicaoDoBlocoDo);
  });

  it.each([/20260917185644/, /\b1657\b/])("não fixa a version defeituosa do HML (%s)", (padrao) => {
    proibir(sqlLimpo, [padrao]);
    proibir(sql, [padrao]);
  });

  it.each([/idempotency_key/i, /\brollback\b/i, /created_by/i, /array_length\s*\(\s*statements/i])(
    "o precheck não carrega dados forenses (%s)",
    (padrao) => {
      proibir(precheck, [padrao]);
    },
  );
});

describe("migration 158: precheck estrutural", () => {
  it.each([
    ["state", /app_maintenance_state não existe/i],
    ["events", /app_maintenance_events não existe/i],
    ["release_runs", /app_release_runs não existe/i],
    ["transition_internal", new RegExp(`public\\.${NOMES.transition}\\([^)]*\\)\\s+não existe`, "i")],
    ["barrier", new RegExp(`${NOMES.barrier}\\(boolean\\) não existe`, "i")],
    ["binding_guard", new RegExp(`${NOMES.guard}\\(\\) não existe`, "i")],
    ["trigger do guard", /binding_guard_trg ausente/i],
    ["fail", /fail com assinatura canônica ausente ou incompatível/i],
  ])("confere a dependência: %s", (_rotulo, mensagem) => {
    exigir(precheck, [mensagem]);
  });

  it.each([
    ["id", /id\s+uuid\s+primary key/i, "uuid"],
    ["status", /status\s+text\s+not null/i, "text"],
    ["target_sha", /target_sha\s+text\s+not null/i, "text"],
  ])("app_release_runs.%s: o tipo da 138 coincide com o conferido no precheck", (coluna, declaracao, tipo) => {
    exigir(textoMigration138, [declaracao]);
    exigir(precheck, [padraoDaTupla([coluna, tipo])]);
  });

  it("valida os 17 tipos de evento e as 16 transições, incluindo as 4 da B16", () => {
    expect(TIPOS_DE_EVENTO_ESPERADOS).toHaveLength(17);
    expect(TRANSICOES_ESTRUTURAIS).toHaveLength(16);
    expect(TRANSICOES_DA_B16).toHaveLength(4);
    exigir(precheck, [
      /divergente do contrato canônico de 17 valores/i,
      /esperado validar 16 edges estruturais/i,
      /pg_advisory_xact_lock\(154, 1\)/i,
      ...TIPOS_DE_EVENTO_ESPERADOS.map((tipo) => `'${tipo}'`),
      ...TRANSICOES_ESTRUTURAIS.map(padraoDaTupla),
      ...TRANSICOES_DA_B16.map(padraoDaTupla),
    ]);
  });
});

describe("migration 158: os dois estados possíveis (A e B)", () => {
  it("estado A: 0 das 3 RPCs da B16 e o fail antigo", () => {
    exigir(precheck, [
      /if v_rpc_present = 0 then/i,
      /STATE A exige fail antigo \(FENCING\/DRAINING\/QUIESCENT, sem RECOVERING\)/i,
      /v_fail_old/i,
      /FENCING.*DRAINING.*QUIESCENT/i,
    ]);
  });

  it("estado B: as 3 RPCs canônicas e o fail que aceita RECOVERING", () => {
    exigir(precheck, [
      /elsif v_rpc_present = 3 then/i,
      /STATE B exige fail final com RECOVERING/i,
      /marcadores semânticos incompatíveis com 157/i,
      ...RPCS_PUBLICAS.map(
        (nome) =>
          new RegExp(
            `to_regprocedure\\(\\s*'public\\.${nome}\\(integer, uuid, text, text, jsonb\\)'\\s*\\)`,
            "i",
          ),
      ),
    ]);
  });

  it("estado misto (1 ou 2 das 3 RPCs) é recusado", () => {
    exigir(precheck, [/if v_rpc_present between 1 and 2 then/i, /estado misto bloqueado/i]);
  });

  it("overload inesperado e assinatura incompatível são recusados", () => {
    exigir(precheck, [
      /overload inesperado/i,
      /v_smoke_count > 1 or v_success_count > 1 or v_recover_count > 1 or v_fail_count > 1/i,
      /assinatura incompatível — smoke\/success\/recover STATE B/i,
      /fail com terceira semântica/i,
    ]);
  });
});

describe("migration 158: todas as funções com CREATE OR REPLACE", () => {
  it("substitui exatamente smoke, success, recover e fail, sem criar função nova", () => {
    expect(nomesSubstituidos(sqlLimpo)).toEqual(AS_QUATRO_FUNCOES);
    expect(nomesCriados(sqlLimpo)).toEqual([]);
    for (const nome of AS_QUATRO_FUNCOES) {
      exigir(sqlLimpo, [new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${nome}\\s*\\(`, "i")]);
    }
  });

  it.each(RPCS_PUBLICAS)("%s mantém (integer, uuid, text, text, jsonb) e retorna void", (nome) => {
    expect(parametrosDe(funcoesNa158[nome].params)).toEqual(PARAMETROS_DAS_RPCS_PUBLICAS);
    exigir(funcoesNa158[nome].cabeca, [/returns\s+void/i]);
    exigir(sqlLimpo, [`${nome}(${ARGUMENTOS_DAS_RPCS_PUBLICAS})`]);
  });

  it("fail mantém (text, integer, uuid, text, text, jsonb) e retorna void", () => {
    expect(parametrosDe(funcoesNa158[NOMES.fail].params)).toEqual(PARAMETROS_DO_FAIL);
    exigir(funcoesNa158[NOMES.fail].cabeca, [/returns\s+void/i]);
    exigir(sqlLimpo, [`${NOMES.fail}(${ARGUMENTOS_DO_FAIL})`]);
  });
});

describe("migration 158: corpos idênticos aos da 157", () => {
  it.each([
    [NOMES.smoke, "'RELEASING'", "'SMOKE'", "'SMOKE_STARTED'"],
    [NOMES.success, "'SMOKE'", "'NORMAL'", "'MAINTENANCE_COMPLETED'"],
    [NOMES.recover, "'SMOKE'", "'RECOVERING'", "'RECOVERY_STARTED'"],
    [NOMES.fail, null, "'FAILED'", "'MAINTENANCE_FAILED'"],
  ])("%s tem o mesmo corpo da 157 e a mesma transição", (nome, faseDeOrigem, faseDeDestino, evento) => {
    expect(normalizarQuebrasDeLinha(funcoesNa158[nome].corpo)).toBe(
      normalizarQuebrasDeLinha(funcoesNa157[nome].corpo),
    );
    const argumentos = chamadasAoNucleo[nome];
    if (faseDeOrigem) expect(argumentos[0]).toBe(faseDeOrigem);
    expect(argumentos[2]).toBe(faseDeDestino);
    expect(argumentos[8]).toBe(evento);
    expect(argumentos[9]).toBe("'api'");
  });

  it("o fail final aceita FENCING, DRAINING, QUIESCENT e RECOVERING", () => {
    const fasesAceitas = fasesPermitidasNoFail(funcoesNa158[NOMES.fail].corpo);
    for (const fase of ["FENCING", "DRAINING", "QUIESCENT", "RECOVERING"]) {
      exigir(fasesAceitas, [`'${fase}'`]);
    }
  });

  it.each(AS_QUATRO_FUNCOES)("o COMMENT de %s é o mesmo da 157", (nome) => {
    expect(comentariosDa157[nome], `COMMENT canônico ausente na 157: ${nome}`).toBeTruthy();
    expect(comentariosDa158[nome], `COMMENT ausente na 158: ${nome}`).toBeTruthy();
    expect(comentariosDa158[nome]).toBe(comentariosDa157[nome]);
  });
});

describe("migration 158: eventos, vínculo com a release, version e epoch", () => {
  it.each([
    [NOMES.smoke, "'SMOKE_STARTED'"],
    [NOMES.recover, "'RECOVERY_STARTED'"],
    [NOMES.fail, "'MAINTENANCE_FAILED'"],
  ])("%s emite %s e preserva o vínculo (null/null)", (nome, evento) => {
    expect(chamadasAoNucleo[nome][8]).toBe(evento);
    expect(chamadasAoNucleo[nome].slice(3, 5)).toEqual(["null", "null"]);
  });

  it.each(RPCS_PUBLICAS)("%s não escreve release_id nem target_sha", (nome) => {
    proibir(funcoesNa158[nome].corpo, [/release_id\s*=/i, /target_sha\s*=/i]);
  });

  it("success emite MAINTENANCE_COMPLETED e só o núcleo limpa o vínculo", () => {
    expect(chamadasAoNucleo[NOMES.success][8]).toBe("'MAINTENANCE_COMPLETED'");
    exigir(corpoDoNucleoNa153, [/p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL'/i]);
  });

  it("fail aceita RECOVERING e não usa a barrier", () => {
    exigir(fasesPermitidasNoFail(funcoesNa158[NOMES.fail].corpo), [/'RECOVERING'/]);
    proibir(funcoesNa158[NOMES.fail].corpo, [new RegExp(NOMES.barrier, "i")]);
  });

  it.each(AS_QUATRO_FUNCOES)("%s não soma à version nem à epoch fora do núcleo", (nome) => {
    proibir(funcoesNa158[nome].corpo, [/version\s*=\s*version\s*\+\s*1/i, /epoch\s*=\s*epoch\s*\+\s*1/i]);
  });
});

describe("migration 158: nenhum DML no apply e nenhuma escrita em app_release_runs", () => {
  it("sem UPDATE/INSERT/DELETE em app_release_runs, no arquivo nem nos corpos", () => {
    conferirSemDml([sqlLimpo, ...AS_QUATRO_FUNCOES.map((nome) => funcoesNa158[nome].corpo)], "app_release_runs");
  });

  it("sem DML de apply fora dos corpos das funções", () => {
    proibir(sqlSemAsFuncoes, [/^\s*insert\s+into/im, /^\s*update\s+public\./im, /^\s*delete\s+from/im]);
    proibir(textoDoApply, [
      /insert\s+into\s+public\.app_maintenance_state/i,
      /insert\s+into\s+public\.app_maintenance_events/i,
      /insert\s+into\s+public\.app_maintenance_operations/i,
      /insert\s+into\s+public\.app_release_runs/i,
    ]);
    proibir(sqlLimpo, [/^\s*truncate\s+/im]);
  });

  it.each([/timeout_at\s*=/i, /pg_cron/i, /cron\./i, /scheduler/i, /pg_net/i])(
    "não cria gravador de timeout nem agendador (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );
});

describe("migration 158: segurança, permissões e postcheck", () => {
  it.each(AS_QUATRO_FUNCOES)("%s: dono postgres, SECURITY DEFINER e search_path public", (nome) => {
    conferirSecurityDefiner(funcoesNa158[nome].cabeca);
    conferirOwnerPostgres(sqlLimpo, nome, "[^)]*");
  });

  it.each(RPCS_PUBLICAS)("%s: ACL só para service_role", (nome) => {
    conferirAclServiceRole(sqlLimpo, nome, ARGUMENTOS_DAS_RPCS_PUBLICAS);
  });

  it("fail: ACL só para service_role", () => {
    conferirAclServiceRole(sqlLimpo, NOMES.fail, ARGUMENTOS_DO_FAIL);
  });

  it.each(AUXILIARES_INTERNOS)("o auxiliar interno %s não ganha EXECUTE nem é recriado", (nome) => {
    proibir(sqlLimpo, [new RegExp(`grant execute on function public\\.${nome}`, "i"), criaOuSubstitui(nome)]);
  });

  it.each([
    "helper interno não deveria ter EXECUTE para anon\\/authenticated\\/service_role",
    "esperado exatamente 1 função %, zero overload",
    "fail deveria permitir FENCING\\/DRAINING\\/QUIESCENT\\/RECOVERING",
    "smoke deveria emitir SMOKE_STARTED",
    "success deveria emitir MAINTENANCE_COMPLETED",
    "recover deveria emitir RECOVERY_STARTED",
    "17 valores",
    "16 edges estruturais",
    "owner deveria ser postgres",
    "deveria ser SECURITY DEFINER",
    "search_path=public",
    "return type deveria ser void",
  ])("o postcheck confere: %s", (mensagem) => {
    exigir(postcheck, [new RegExp(mensagem, "i")]);
  });
});

describe("migration 158: nada de transição, evento, coluna ou escopo novo", () => {
  it.each([
    "create\\s+table",
    "add\\s+column",
    "drop\\s+column",
    "alter\\s+table",
    "add\\s+constraint",
    "drop\\s+constraint",
    "create\\s+trigger",
  ])("não executa /%s/", (padrao) => {
    proibir(sqlLimpo, [new RegExp(padrao, "i")]);
  });

  it("mexe só nas quatro funções da B16", () => {
    expect(nomesSubstituidos(sqlLimpo)).toEqual(AS_QUATRO_FUNCOES);
  });

  it.each(FUNCOES_RESERVADAS_PARA_B17_A_B19)("não implementa %s", (nome) => {
    proibir(sqlLimpo, [criaOuSubstitui(nome)]);
  });

  it.each([/api\/maintenance/i, /MaintenanceAdmin/i, /App\.jsx/i])(
    "API e tela de manutenção ficam intocadas (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );

  it("não traz segredo escrito no arquivo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});
