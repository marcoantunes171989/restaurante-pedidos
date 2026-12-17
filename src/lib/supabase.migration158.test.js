import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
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

// Sentinela estrutural da migration 158 (reconciliação dual-state da 157):
// os corpos de smoke/success/recover/fail precisam ser os mesmos da 157, que
// por sua vez não pode ter mudado.
const CAMINHO_157 = "supabase/migrations/157_maintenance_smoke_recovery_orchestration.sql";
const BLOB_157 = "e887d2d1c67f37067344837d67f57c7ee509c6ca";
const SHA256_157 = "eb7f5139acf81df40f7be36e296678121464d7b3e30ba2e1a524644fe5283a9c";

const { bruto: sql, limpo: sqlLimpo } = lerMigracao("158_maintenance_smoke_recovery_reconciliation.sql");
const { bruto: sql157, limpo: limpa157 } = lerMigracao("157_maintenance_smoke_recovery_orchestration.sql");
const migration138 = lerMigracao("138_release_control_plane.sql").bruto;
const limpa153 = lerMigracao("153_maintenance_release_orchestration_core.sql").limpo;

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

const B16_EDGES = [
  ["RELEASING", "SMOKE"],
  ["SMOKE", "NORMAL"],
  ["SMOKE", "RECOVERING"],
  ["RECOVERING", "FAILED"],
];

const STRUCTURAL_EDGES = [
  ["NORMAL", "NOTICE"],
  ["NOTICE", "FENCING"],
  ["FENCING", "DRAINING"],
  ["DRAINING", "QUIESCENT"],
  ["QUIESCENT", "RELEASING"],
  ...B16_EDGES,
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
  smoke: "app_maintenance_orchestration_smoke",
  success: "app_maintenance_orchestration_success",
  recover: "app_maintenance_orchestration_recover",
  fail: "app_maintenance_orchestration_fail",
};
const B17_B19 = [
  "app_maintenance_orchestration_abort",
  "app_maintenance_orchestration_reopen",
  "app_maintenance_orchestration_rehearsal",
  "app_maintenance_orchestration_readiness",
  "app_maintenance_orchestration_notice_tick",
];

const ASSINATURA_PUBLICA = "integer, uuid, text, text, jsonb";
const ASSINATURA_FAIL = "text, integer, uuid, text, text, jsonb";
const PARAMETROS_PUBLICOS = [
  ["expected_version", "integer"],
  ["actor_user_id", "uuid"],
  ["actor_email", "text"],
  ["reason", "text"],
  ["metadata", "jsonb"],
];
const PARAMETROS_FAIL = [["expected_phase", "text"], ...PARAMETROS_PUBLICOS];
const PUBLICAS = [FN.smoke, FN.success, FN.recover];
const QUATRO = [...PUBLICAS, FN.fail];
const HELPERS_INTERNOS = [FN.transition, FN.guard, FN.barrier];

const reTupla = ([de, para]) => new RegExp(`\\('${de}'\\s*,\\s*'${para}'\\)`, "i");
const lf = (texto) => texto.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

const novas = Object.fromEntries(QUATRO.map((nome) => [nome, extrairFuncao(sqlLimpo, nome)]));
const antigas = Object.fromEntries(QUATRO.map((nome) => [nome, extrairFuncao(limpa157, nome)]));
const chamadas = Object.fromEntries(
  QUATRO.map((nome) => [nome, primeiraChamada(novas[nome].corpo, FN.transition)]),
);
const transition153 = extrairFuncao(limpa153, FN.transition).corpo;
const { precheck, postcheck } = prechecksEPostchecks(sqlLimpo);
const sqlDeApply = semCorposDeFuncao(sqlLimpo);
const foraDasFuncoes = QUATRO.reduce((texto, nome) => texto.replace(novas[nome].bloco, ""), sqlLimpo);

// COMMENT ON FUNCTION executável (fora de corpos e blocos DO), por nome.
function comentariosDeFuncao(texto) {
  const achados = semDollarQuote(texto).matchAll(
    /comment\s+on\s+function\s+public\.(\w+)\s*\(([^)]*)\)\s+is\s+'((?:[^']|'')*)'\s*;/gi,
  );
  return Object.fromEntries([...achados].map((par) => [par[1], par[3].replace(/''/g, "'")]));
}
const comentarios158 = comentariosDeFuncao(sql);
const comentarios157 = comentariosDeFuncao(sql157);

describe("migration 158 — a 157 é imutável", () => {
  it("o arquivo da 157 não mudou: diff vazio, blob e SHA256 (LF) do contrato", () => {
    execFileSync("git", ["diff", "--exit-code", "--", CAMINHO_157], { stdio: ["ignore", "pipe", "pipe"] });

    const blobAtual = execFileSync("git", ["rev-parse", `HEAD:${CAMINHO_157}`], {
      encoding: "utf8",
    }).trim();
    expect(blobAtual).toBe(BLOB_157);

    const sha256 = (conteudo) => createHash("sha256").update(conteudo).digest("hex");
    expect(sha256(execFileSync("git", ["cat-file", "-p", BLOB_157]))).toBe(SHA256_157);
    expect(sha256(lf(sql157))).toBe(SHA256_157);
  });
});

describe("migration 158 — existência e transação", () => {
  it("o arquivo existe, é legível e é a única 158", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(158)).toEqual(["158_maintenance_smoke_recovery_reconciliation.sql"]);
  });

  it("é transacional: um BEGIN, um COMMIT final e nenhum ROLLBACK", () => {
    exigir(sqlLimpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    conferirTransacaoUnica(sqlLimpo);
  });
});

describe("migration 158 — precheck do history da 157", () => {
  it("exige exatamente 1 history com o name da 157, antes do primeiro CREATE OR REPLACE", () => {
    exigir(precheck, [
      /supabase_migrations\.schema_migrations/i,
      /name = '157_maintenance_smoke_recovery_orchestration'/i,
      /esperado exatamente 1 history name=157_maintenance_smoke_recovery_orchestration/i,
      /v_history157 is distinct from 1/i,
    ]);
    const abreDo = posicao(sqlLimpo, /do\s+\$\$/i, "bloco DO");
    const criaFuncao = posicao(sqlLimpo, /create\s+or\s+replace\s+function/i, "create or replace");
    expect(criaFuncao).toBeGreaterThan(abreDo);
  });

  it.each([/20260917185644/, /\b1657\b/])("não fixa a version ruim do HML (%s)", (padrao) => {
    proibir(sqlLimpo, [padrao]);
    proibir(sql, [padrao]);
  });

  it.each([/idempotency_key/i, /\brollback\b/i, /created_by/i, /array_length\s*\(\s*statements/i])(
    "o precheck não carrega payload forense (%s)",
    (padrao) => {
      proibir(precheck, [padrao]);
    },
  );
});

describe("migration 158 — precheck estrutural", () => {
  it.each([
    ["state", /app_maintenance_state não existe/i],
    ["events", /app_maintenance_events não existe/i],
    ["release_runs", /app_release_runs não existe/i],
    ["transition_internal", new RegExp(`public\\.${FN.transition}\\([^)]*\\)\\s+não existe`, "i")],
    ["barrier", new RegExp(`${FN.barrier}\\(boolean\\) não existe`, "i")],
    ["binding_guard", new RegExp(`${FN.guard}\\(\\) não existe`, "i")],
    ["trigger do guard", /binding_guard_trg ausente/i],
    ["fail", /fail com assinatura canônica ausente ou incompatível/i],
  ])("valida a dependência: %s", (_rotulo, mensagem) => {
    exigir(precheck, [mensagem]);
  });

  it.each([
    ["id", /id\s+uuid\s+primary key/i, "uuid"],
    ["status", /status\s+text\s+not null/i, "text"],
    ["target_sha", /target_sha\s+text\s+not null/i, "text"],
  ])("app_release_runs.%s: o tipo da 138 casa com o checado no precheck", (coluna, declaracao, tipo) => {
    exigir(migration138, [declaracao]);
    exigir(precheck, [reTupla([coluna, tipo])]);
  });

  it("valida os 17 event types e as 16 edges, inclusive as 4 B16", () => {
    expect(EVENT_TYPES_17).toHaveLength(17);
    expect(STRUCTURAL_EDGES).toHaveLength(16);
    expect(B16_EDGES).toHaveLength(4);
    exigir(precheck, [
      /divergente do contrato canônico de 17 valores/i,
      /esperado validar 16 edges estruturais/i,
      /pg_advisory_xact_lock\(154, 1\)/i,
      ...EVENT_TYPES_17.map((tipo) => `'${tipo}'`),
      ...STRUCTURAL_EDGES.map(reTupla),
      ...B16_EDGES.map(reTupla),
    ]);
  });
});

describe("migration 158 — dual-state A/B fail-closed", () => {
  it("STATE A: 0/3 RPCs B16 com o fail antigo", () => {
    exigir(precheck, [
      /if v_rpc_present = 0 then/i,
      /STATE A exige fail antigo \(FENCING\/DRAINING\/QUIESCENT, sem RECOVERING\)/i,
      /v_fail_old/i,
      /FENCING.*DRAINING.*QUIESCENT/i,
    ]);
  });

  it("STATE B: 3/3 RPCs canônicas com o fail que aceita RECOVERING", () => {
    exigir(precheck, [
      /elsif v_rpc_present = 3 then/i,
      /STATE B exige fail final com RECOVERING/i,
      /marcadores semânticos incompatíveis com 157/i,
      ...PUBLICAS.map(
        (nome) =>
          new RegExp(
            `to_regprocedure\\(\\s*'public\\.${nome}\\(integer, uuid, text, text, jsonb\\)'\\s*\\)`,
            "i",
          ),
      ),
    ]);
  });

  it("estado misto (1 ou 2 das 3 RPCs) é rejeitado", () => {
    exigir(precheck, [/if v_rpc_present between 1 and 2 then/i, /estado misto bloqueado/i]);
  });

  it("overload inesperado e assinatura incompatível são rejeitados", () => {
    exigir(precheck, [
      /overload inesperado/i,
      /v_smoke_count > 1 or v_success_count > 1 or v_recover_count > 1 or v_fail_count > 1/i,
      /assinatura incompatível — smoke\/success\/recover STATE B/i,
      /fail com terceira semântica/i,
    ]);
  });
});

describe("migration 158 — topologia CREATE OR REPLACE", () => {
  it("substitui exatamente smoke, success, recover e fail, sem criar nenhuma função", () => {
    expect(nomesSubstituidos(sqlLimpo)).toEqual(QUATRO);
    expect(nomesCriados(sqlLimpo)).toEqual([]);
    for (const nome of QUATRO) {
      exigir(sqlLimpo, [new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${nome}\\s*\\(`, "i")]);
    }
  });

  it.each(PUBLICAS)("%s mantém (integer, uuid, text, text, jsonb) -> void", (nome) => {
    expect(parametrosDe(novas[nome].params)).toEqual(PARAMETROS_PUBLICOS);
    exigir(novas[nome].cabeca, [/returns\s+void/i]);
    exigir(sqlLimpo, [`${nome}(${ASSINATURA_PUBLICA})`]);
  });

  it("fail mantém (text, integer, uuid, text, text, jsonb) -> void", () => {
    expect(parametrosDe(novas[FN.fail].params)).toEqual(PARAMETROS_FAIL);
    exigir(novas[FN.fail].cabeca, [/returns\s+void/i]);
    exigir(sqlLimpo, [`${FN.fail}(${ASSINATURA_FAIL})`]);
  });
});

describe("migration 158 — corpos idênticos aos da 157", () => {
  it.each([
    [FN.smoke, "'RELEASING'", "'SMOKE'", "'SMOKE_STARTED'"],
    [FN.success, "'SMOKE'", "'NORMAL'", "'MAINTENANCE_COMPLETED'"],
    [FN.recover, "'SMOKE'", "'RECOVERING'", "'RECOVERY_STARTED'"],
    [FN.fail, null, "'FAILED'", "'MAINTENANCE_FAILED'"],
  ])("%s tem o mesmo corpo da 157 e a mesma transição", (nome, de, para, evento) => {
    expect(lf(novas[nome].corpo)).toBe(lf(antigas[nome].corpo));
    const args = chamadas[nome];
    if (de) expect(args[0]).toBe(de);
    expect(args[2]).toBe(para);
    expect(args[8]).toBe(evento);
    expect(args[9]).toBe("'api'");
  });

  it("o fail final aceita FENCING/DRAINING/QUIESCENT/RECOVERING", () => {
    const fases = fasesPermitidasNoFail(novas[FN.fail].corpo);
    for (const fase of ["FENCING", "DRAINING", "QUIESCENT", "RECOVERING"]) {
      exigir(fases, [`'${fase}'`]);
    }
  });

  it.each(QUATRO)("o COMMENT de %s é o mesmo da 157", (nome) => {
    expect(comentarios157[nome], `COMMENT canônico ausente na 157: ${nome}`).toBeTruthy();
    expect(comentarios158[nome], `COMMENT ausente na 158: ${nome}`).toBeTruthy();
    expect(comentarios158[nome]).toBe(comentarios157[nome]);
  });
});

describe("migration 158 — eventos, binding, version e epoch", () => {
  it.each([
    [FN.smoke, "'SMOKE_STARTED'"],
    [FN.recover, "'RECOVERY_STARTED'"],
    [FN.fail, "'MAINTENANCE_FAILED'"],
  ])("%s emite %s e preserva o binding (null/null)", (nome, evento) => {
    expect(chamadas[nome][8]).toBe(evento);
    expect(chamadas[nome].slice(3, 5)).toEqual(["null", "null"]);
  });

  it.each(PUBLICAS)("%s não escreve release_id nem target_sha", (nome) => {
    proibir(novas[nome].corpo, [/release_id\s*=/i, /target_sha\s*=/i]);
  });

  it("success emite MAINTENANCE_COMPLETED e só o core limpa o binding", () => {
    expect(chamadas[FN.success][8]).toBe("'MAINTENANCE_COMPLETED'");
    exigir(transition153, [/p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL'/i]);
  });

  it("fail aceita RECOVERING e não usa barrier", () => {
    exigir(fasesPermitidasNoFail(novas[FN.fail].corpo), [/'RECOVERING'/]);
    proibir(novas[FN.fail].corpo, [new RegExp(FN.barrier, "i")]);
  });

  it.each(QUATRO)("%s não incrementa version nem epoch fora do core", (nome) => {
    proibir(novas[nome].corpo, [/version\s*=\s*version\s*\+\s*1/i, /epoch\s*=\s*epoch\s*\+\s*1/i]);
  });
});

describe("migration 158 — zero DML de apply e zero escrita em app_release_runs", () => {
  it("não há UPDATE/INSERT/DELETE em app_release_runs, no arquivo nem nos corpos", () => {
    conferirSemDml([sqlLimpo, ...QUATRO.map((nome) => novas[nome].corpo)], "app_release_runs");
  });

  it("não há DML de apply fora dos corpos das funções", () => {
    proibir(foraDasFuncoes, [/^\s*insert\s+into/im, /^\s*update\s+public\./im, /^\s*delete\s+from/im]);
    proibir(sqlDeApply, [
      /insert\s+into\s+public\.app_maintenance_state/i,
      /insert\s+into\s+public\.app_maintenance_events/i,
      /insert\s+into\s+public\.app_maintenance_operations/i,
      /insert\s+into\s+public\.app_release_runs/i,
    ]);
    proibir(sqlLimpo, [/^\s*truncate\s+/im]);
  });

  it.each([/timeout_at\s*=/i, /pg_cron/i, /cron\./i, /scheduler/i, /pg_net/i])(
    "não cria writer de timeout nem scheduler (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );
});

describe("migration 158 — segurança, ACL e postcheck", () => {
  it.each(QUATRO)("%s: owner postgres, SECURITY DEFINER e search_path public", (nome) => {
    conferirSecurityDefiner(novas[nome].cabeca);
    conferirOwnerPostgres(sqlLimpo, nome, "[^)]*");
  });

  it.each(PUBLICAS)("%s: ACL só service_role", (nome) => {
    conferirAclServiceRole(sqlLimpo, nome, ASSINATURA_PUBLICA);
  });

  it("fail: ACL só service_role", () => {
    conferirAclServiceRole(sqlLimpo, FN.fail, ASSINATURA_FAIL);
  });

  it.each(HELPERS_INTERNOS)("o helper interno %s não ganha EXECUTE nem é recriado", (nome) => {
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
  ])("o postcheck prova: %s", (mensagem) => {
    exigir(postcheck, [new RegExp(mensagem, "i")]);
  });
});

describe("migration 158 — nada de edge, event, coluna ou escopo novo", () => {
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

  it("só toca as quatro funções B16", () => {
    expect(nomesSubstituidos(sqlLimpo)).toEqual(QUATRO);
  });

  it.each(B17_B19)("não implementa %s", (nome) => {
    proibir(sqlLimpo, [criaOuSubstitui(nome)]);
  });

  it.each([/api\/maintenance/i, /MaintenanceAdmin/i, /App\.jsx/i])(
    "API/UI intocadas (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );

  it("não carrega segredo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});
