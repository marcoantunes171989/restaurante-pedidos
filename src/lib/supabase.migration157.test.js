import { describe, expect, it } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  conferirTransacao,
  exigir,
  lerMigracao,
  proibir,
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
  fasesPermitidasNoFail,
  nomesCriados,
  nomesSubstituidos,
  ordemDeLocks,
  parametrosDe,
  posicao,
  primeiraChamada,
  semCorposDeFuncao,
  setDoUpdateAuxiliar,
} from "./testeManutencaoSql.js";

// Sentinela estrutural da migration 157 (B16): smoke, success e recover
// novos + fail ampliado para RECOVERING, tudo sobre o core da 153.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("157_maintenance_smoke_recovery_orchestration.sql");
const migration138 = lerMigracao("138_release_control_plane.sql").bruto;
const migration140 = lerMigracao("140_maintenance_state.sql").bruto;
const limpa153 = lerMigracao("153_maintenance_release_orchestration_core.sql").limpo;
const limpa154 = lerMigracao("154_maintenance_fence_drain_quiescence.sql").limpo;
const limpa155 = lerMigracao("155_maintenance_fence_drain_quiescence_reconciliation.sql").limpo;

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
  ...B16_EDGES.slice(0, 4),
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
  releaseStart: "app_maintenance_orchestration_release_start",
};
const FORA_DE_ESCOPO = [
  "app_maintenance_orchestration_start",
  "app_maintenance_orchestration_cancel",
  "app_maintenance_orchestration_fence",
  "app_maintenance_orchestration_drain_start",
  "app_maintenance_orchestration_quiesce",
  "app_maintenance_orchestration_quiescence_probe",
  "app_maintenance_orchestration_notice",
];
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
const RPCS_NOVAS = [FN.smoke, FN.success, FN.recover];
const BARREIRA_EXCLUSIVA = new RegExp(`${FN.barrier}\\(\\s*true\\s*\\)`, "i");

// As quatro funções tocadas pela 157 e o que cada uma entrega ao core.
const funcoes = Object.fromEntries(
  ["smoke", "success", "recover", "fail"].map((chave) => [chave, extrairFuncao(sqlLimpo, FN[chave])]),
);
const corpo = Object.fromEntries(Object.entries(funcoes).map(([chave, f]) => [chave, f.corpo]));
const chamada = Object.fromEntries(
  Object.entries(corpo).map(([chave, texto]) => [chave, primeiraChamada(texto, FN.transition)]),
);
const corposDas4 = Object.entries(corpo);
const foraDasFuncoes = Object.values(funcoes).reduce((texto, f) => texto.replace(f.bloco, ""), sqlLimpo);

const transition153 = extrairFuncao(limpa153, FN.transition).corpo;
const fail153 = extrairFuncao(limpa153, FN.fail).corpo;
const guard153 = extrairFuncao(limpa153, FN.guard).corpo;
const barrier155 = extrairFuncao(limpa155, FN.barrier).corpo;
const releaseStart154 = extrairFuncao(limpa154, FN.releaseStart).corpo;
const releaseStart155 = extrairFuncao(limpa155, FN.releaseStart).corpo;

const reTupla = ([de, para]) => new RegExp(`\\('${de}'\\s*,\\s*'${para}'\\)`, "i");
const rotuloDe = ([de, para]) => `${de} -> ${para}`;
const reCriaFuncao = (nome) => new RegExp(`create function public\\.${nome}`, "i");
const reTransition = new RegExp(`perform\\s+public\\.${FN.transition}`, "i");
const reBlocoSuccessClear =
  /if p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL' then([\s\S]*?)else([\s\S]*?)end if;/i;

// Colunas e valores do INSERT de evento feito pelo core.
function insertDeEvento(texto) {
  const achou = texto.match(
    /insert\s+into\s+public\.app_maintenance_events\s*\(([\s\S]*?)\)\s*values\s*\(([\s\S]*?)\)\s*;/i,
  );
  expect(achou, "INSERT de evento não encontrado").toBeTruthy();
  const separar = (lista) => lista.split(",").map((item) => item.replace(/\s+/g, " ").trim());
  return { colunas: separar(achou[1]), valores: separar(achou[2]) };
}

describe("migration 157 — existência e transação", () => {
  it("o arquivo existe, é legível e é a única 157", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(157)).toEqual(["157_maintenance_smoke_recovery_orchestration.sql"]);
  });

  it("é transacional: um BEGIN, um COMMIT final e nenhum ROLLBACK", () => {
    conferirTransacao(sql, sqlLimpo);
    conferirTransacaoUnica(sqlLimpo);
  });

  it.each(Array.from({ length: 17 }, (_, i) => 140 + i))(
    "a migration %i continua com exatamente 1 arquivo",
    (numero) => {
      expect(arquivosDaMigracao(numero)).toHaveLength(1);
    },
  );
});

describe("migration 157 — precheck/postcheck fail-closed", () => {
  it("o precheck vem antes do primeiro CREATE FUNCTION e o postcheck antes do COMMIT", () => {
    conferirSequencia(sql, [
      ["precheck 157", /precheck 157/i],
      ["create smoke", reCriaFuncao(FN.smoke)],
      ["postcheck 157", /postcheck 157/i],
      ["commit", /^\s*commit\s*;/im],
    ]);
  });

  it.each([
    ["state", /app_maintenance_state não existe/i],
    ["events", /app_maintenance_events não existe/i],
    ["release_runs", /app_release_runs não existe/i],
    ["transition_internal", new RegExp(`public\\.${FN.transition}\\([^)]*\\)\\s+não existe`, "i")],
    ["barrier", new RegExp(`${FN.barrier}\\(boolean\\) não existe`, "i")],
    ["binding_guard", new RegExp(`${FN.guard}\\(\\) não existe`, "i")],
    ["trigger do guard", /binding_guard_trg ausente/i],
    ["fail", new RegExp(`public\\.${FN.fail}\\([^)]*\\)\\s+não existe`, "i")],
  ])("o precheck exige a dependência real: %s", (_rotulo, mensagem) => {
    exigir(sqlLimpo, [mensagem]);
  });

  it("o precheck valida os 17 event_types e as 16 edges estruturais", () => {
    expect(STRUCTURAL_EDGES).toHaveLength(16);
    exigir(sqlLimpo, [
      /divergente do contrato canônico de 17 valores/i,
      /esperado validar 16 edges estruturais/i,
      /edge % -> % ausente em transition_internal/i,
    ]);
    for (const [de, para] of STRUCTURAL_EDGES) {
      exigir(sqlLimpo, [`('${de}'`, `'${para}'`]);
    }
  });

  it.each(B16_EDGES.map((aresta) => [rotuloDe(aresta), aresta]))(
    "o precheck comprova a edge B16 %s já existente no core",
    (_rotulo, aresta) => {
      exigir(sqlLimpo, [reTupla(aresta)]);
    },
  );

  it.each(RPCS_NOVAS)("o precheck bloqueia a colisão da RPC nova %s", (nome) => {
    exigir(sqlLimpo, [new RegExp(`public\\.${nome}\\([^)]*\\)\\s+já existe`, "i")]);
  });

  it("o precheck acusa colisão de nome e overload inesperado do fail", () => {
    exigir(sqlLimpo, [
      /colisão de nome — alguma RPC B16 já existe/i,
      /fail deveria ter exatamente 1 assinatura/i,
    ]);
  });

  it.each([
    ["owner postgres", /owner deveria ser postgres/i],
    ["SECURITY DEFINER", /deveria ser SECURITY DEFINER/i],
    ["search_path", /proconfig deveria conter search_path=public/i],
    ["retorno void", /return type deveria ser void/i],
    ["anon/authenticated sem EXECUTE", /anon\/authenticated NÃO deveriam ter EXECUTE/i],
    ["service_role com EXECUTE", /service_role deveria ter EXECUTE/i],
    ["PUBLIC sem EXECUTE", /PUBLIC NÃO deveria ter EXECUTE/i],
    ["barrier exclusiva", /deveria adquirir barrier exclusiva/i],
  ])("o postcheck valida: %s", (_rotulo, mensagem) => {
    exigir(sqlLimpo, [mensagem]);
  });
});

describe("migration 157 — precheck estrutural das colunas", () => {
  it.each([
    "smoke_started_at",
    "completed_at",
    "recovering_at",
    "timeout_at",
    "release_started_at",
  ])("a migration 140 declara %s como timestamptz null", (coluna) => {
    exigir(migration140, [new RegExp(`${coluna}\\s+timestamptz\\s+null`, "i")]);
  });

  it("a migration 140 declara result_code text null", () => {
    exigir(migration140, [/result_code\s+text\s+null/i]);
  });

  it.each([
    "smoke_started_at",
    "completed_at",
    "recovering_at",
    "timeout_at",
    "release_started_at",
    "result_code",
    "release_id",
    "target_sha",
    "version",
    "epoch",
    "phase",
  ])("o precheck confere via pg_attribute a coluna %s antes do CREATE FUNCTION", (coluna) => {
    const inicio = posicao(sqlLimpo, /precheck 157/i, "precheck 157");
    const criacao = posicao(sqlLimpo, reCriaFuncao(FN.smoke), "create smoke");
    exigir(sqlLimpo, [`'${coluna}'`]);
    const conferida = posicao(sqlLimpo, new RegExp(`'${coluna}'`, "i"), `checagem de ${coluna}`);
    expect(conferida).toBeGreaterThan(inicio);
    expect(conferida).toBeLessThan(criacao);
  });

  it("acusa drift de colunas do state", () => {
    exigir(sqlLimpo, [/ausente em app_maintenance_state \(migration 140 ausente\/drift\)/i]);
  });

  it("não altera tabela nem coluna: o precheck é somente leitura", () => {
    proibir(sqlLimpo, [/alter\s+table/i, /add\s+column/i, /drop\s+column/i]);
  });
});

describe("migration 157 — precheck de catálogo de app_release_runs", () => {
  it.each([
    ["id", /id\s+uuid\s+primary key/i],
    ["status", /status\s+text\s+not null/i],
    ["target_sha", /target_sha\s+text\s+not null/i],
  ])("a migration 138 declara o tipo real de %s", (_coluna, declaracao) => {
    exigir(migration138, [declaracao]);
  });

  it("o precheck lê id/status/target_sha por pg_attribute e format_type antes do CREATE FUNCTION", () => {
    conferirSequencia(sqlLimpo, [
      ["precheck 157", /precheck 157/i],
      ["to_regclass de release_runs", /v_release_reloid\s*:=\s*to_regclass\('public\.app_release_runs'\)/i],
      ["pg_attribute da release", /attrelid = v_release_reloid and a\.attname = v_col/i],
      ["create smoke", reCriaFuncao(FN.smoke)],
    ]);
    const reloid = posicao(
      sqlLimpo,
      /v_release_reloid\s*:=\s*to_regclass\('public\.app_release_runs'\)/i,
      "to_regclass",
    );
    const criacao = posicao(sqlLimpo, reCriaFuncao(FN.smoke), "create smoke");
    for (const [coluna, tipo] of [
      ["id", "uuid"],
      ["status", "text"],
      ["target_sha", "text"],
    ]) {
      const tupla = posicao(sqlLimpo, reTupla([coluna, tipo]), `tupla ${coluna}/${tipo}`);
      expect(tupla).toBeGreaterThan(reloid);
      expect(tupla).toBeLessThan(criacao);
    }
    exigir(sqlLimpo, [
      /coluna % ausente em app_release_runs \(migration 138 ausente\/drift\)/i,
      /coluna app_release_runs\.% deveria ser %, encontrado %/i,
    ]);
  });
});

describe("migration 157 — topologia", () => {
  it("cria exatamente 3 funções novas (smoke, success, recover)", () => {
    expect(nomesCriados(sqlLimpo)).toEqual(RPCS_NOVAS);
  });

  it("faz CREATE OR REPLACE somente do fail", () => {
    expect(nomesSubstituidos(sqlLimpo)).toEqual([FN.fail]);
  });

  it.each([FN.transition, FN.guard, FN.barrier, ...FORA_DE_ESCOPO])(
    "não redefine %s",
    (nome) => {
      proibir(sqlLimpo, [criaOuSubstitui(nome)]);
    },
  );
});

describe("migration 157 — zero DDL estrutural, zero event type novo, zero edge nova", () => {
  it.each([
    "create\\s+table",
    "add\\s+column",
    "drop\\s+column",
    "create\\s+(unique\\s+)?index",
    "create\\s+policy",
    "add\\s+constraint",
    "drop\\s+constraint",
    "create\\s+trigger",
    "drop\\s+trigger",
  ])("não executa /%s/", (padrao) => {
    proibir(sqlLimpo, [new RegExp(padrao, "i")]);
  });

  it("mantém o contrato de event_type em exatamente 17 valores", () => {
    proibir(sqlLimpo, [/alter\s+table\s+public\.app_maintenance_events/i]);
    expect(EVENT_TYPES_17).toHaveLength(17);
    exigir(
      sqlLimpo,
      EVENT_TYPES_17.map((tipo) => `'${tipo}'`),
    );
  });

  it("o core da 153 já traz as 16 edges (4 B16) e a 157 não as reescreve", () => {
    expect(B16_EDGES).toHaveLength(4);
    exigir(transition153, STRUCTURAL_EDGES.map(reTupla));
    proibir(sqlLimpo, [criaOuSubstitui(FN.transition)]);
  });

  it.each(["SMOKE_PASSED", "SMOKE_FAILED", "RECOVERY_FAILED"])(
    "não inventa o event type %s",
    (tipo) => {
      proibir(sqlLimpo, [tipo]);
    },
  );
});

describe("migration 157 — assinaturas congeladas", () => {
  it.each(RPCS_NOVAS)("%s tem assinatura (integer, uuid, text, text, jsonb) -> void", (nome) => {
    const { params } = extrairFuncao(sqlLimpo, nome);
    expect(parametrosDe(params)).toEqual(PARAMETROS_PUBLICOS);
    exigir(sqlLimpo, [
      new RegExp(`create function public\\.${nome}\\s*\\([\\s\\S]*?\\)\\s*returns\\s+void`, "i"),
    ]);
  });

  it("fail continua com (text, integer, uuid, text, text, jsonb) -> void", () => {
    expect(parametrosDe(funcoes.fail.params)).toEqual(PARAMETROS_FAIL);
    exigir(sqlLimpo, [
      new RegExp(`create or replace function public\\.${FN.fail}\\s*\\([\\s\\S]*?\\)\\s*returns\\s+void`, "i"),
      `${FN.fail}(${ASSINATURA_FAIL})`,
    ]);
  });
});

describe("migration 157 — smoke RELEASING -> SMOKE", () => {
  it("adquire a barrier exclusiva (154, 1) antes do lock do singleton", () => {
    const barreira = posicao(corpo.smoke, BARREIRA_EXCLUSIVA, "barrier exclusiva");
    const lock = posicao(corpo.smoke, /for update;/i, "FOR UPDATE");
    expect(lock).toBeGreaterThan(barreira);
    proibir(corpo.smoke, [new RegExp(`${FN.barrier}\\(\\s*false\\s*\\)`, "i")]);
    exigir(barrier155, [/pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i]);
    exigir(sqlLimpo, [/pg_advisory_xact_lock\(154, 1\)/i]);
  });

  it("trava o singleton antes da release bound", () => {
    const leituraEstado = posicao(corpo.smoke, /from public\.app_maintenance_state/i, "singleton");
    const lockEstado = posicao(corpo.smoke, /for update;/i, "lock do singleton");
    const leituraRelease = posicao(corpo.smoke, /from public\.app_release_runs/i, "release");
    const lockRelease = corpo.smoke.lastIndexOf("for update;");
    expect(lockEstado).toBeGreaterThan(leituraEstado);
    expect(leituraRelease).toBeGreaterThan(lockEstado);
    expect(lockRelease).toBeGreaterThan(leituraRelease);
  });

  it("segue a ordem de lock do release_start (barrier exclusiva → singleton → release)", () => {
    const ordem154 = ordemDeLocks(releaseStart154, "release_start 154", FN.barrier);
    const ordem155 = ordemDeLocks(releaseStart155, "release_start 155", FN.barrier);
    const ordemSmoke = ordemDeLocks(corpo.smoke, "smoke 157", FN.barrier);
    expect(ordem154.barreiraPos).toBeLessThan(ordem154.posLockEstado);
    expect(ordem155.barreiraPos).toBeLessThan(ordem155.posLockEstado);
    expect(ordemSmoke.barreiraPos).toBeLessThan(ordemSmoke.posLockEstado);
    expect(ordemSmoke.posLockEstado).toBeLessThan(ordemSmoke.posLockRelease);
  });

  it.each(corposDas4)("%s não introduz caminho inverso release → state", (nome, texto) => {
    const release = texto.search(/from\s+public\.app_release_runs/i);
    if (release >= 0) {
      const estado = texto.search(/from\s+public\.app_maintenance_state/i);
      expect(estado, `${nome}: singleton precisa existir se há lock de release`).toBeGreaterThan(-1);
      expect(release, `${nome}: caminho inverso release→state`).toBeGreaterThan(estado);
    }
  });

  it.each(["success", "recover", "fail"])("%s não lê app_release_runs", (nome) => {
    proibir(corpo[nome], [/from\s+public\.app_release_runs/i]);
  });

  it("CAS fail-closed: a phase RELEASING é checada antes da version", () => {
    conferirSequencia(corpo.smoke, [
      ["phase RELEASING", /v_phase is distinct from 'RELEASING'/i],
      ["version", /v_version is distinct from p_expected_version/i],
    ]);
    exigir(corpo.smoke, [/detail = 'STATE_CONFLICT'/i, /detail = 'VERSION_CONFLICT'/i]);
  });

  it("exige binding completo e release_started_at antes da transition", () => {
    conferirSequencia(corpo.smoke, [
      ["binding", /v_release_id is null or v_target_sha is null/i],
      ["release_started_at", /v_release_started_at is null/i],
      ["transition", reTransition],
    ]);
    exigir(corpo.smoke, [/'Active orchestration binding required\.'/i]);
  });

  it("consulta a release bound sem UPDATE e recusa só CANCELED/BLOCKED", () => {
    exigir(corpo.smoke, [/from public\.app_release_runs/i, /v_release_status in \('CANCELED', 'BLOCKED'\)/i]);
    proibir(corpo.smoke, [
      /update\s+public\.app_release_runs/i,
      ...["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"].map(
        (status) => `'${status}'`,
      ),
    ]);
  });

  it("grava smoke_started_at depois da transition, sem segundo incremento de version", () => {
    const transicao = posicao(corpo.smoke, reTransition, "transition");
    expect(posicao(corpo.smoke, /smoke_started_at\s*=\s*clock_timestamp\(\)/i, "smoke_started_at")).toBeGreaterThan(
      transicao,
    );
    const set = setDoUpdateAuxiliar(corpo.smoke);
    exigir(set, [/smoke_started_at\s*=\s*clock_timestamp\(\)/i]);
    proibir(set, [
      /\bversion\s*=/i,
      /\bepoch\s*=/i,
      /\bphase\s*=/i,
      /\brelease_id\s*=/i,
      /\btarget_sha\s*=/i,
      /timeout_at\s*=/i,
    ]);
  });

  it("preserva o binding: não escreve release_id/target_sha e passa null/null ao core", () => {
    proibir(corpo.smoke, [/release_id\s*=/i, /target_sha\s*=/i]);
    expect(chamada.smoke.slice(3, 5)).toEqual(["null", "null"]);
  });
});

describe("migration 157 — success SMOKE -> NORMAL", () => {
  it("adquire a barrier exclusiva, trava com CAS SMOKE+version e exige binding", () => {
    exigir(corpo.success, [
      BARREIRA_EXCLUSIVA,
      /from public\.app_maintenance_state[\s\S]*for update;/i,
      /v_release_id is null or v_target_sha is null/i,
      /v_smoke_started_at is null/i,
    ]);
    conferirSequencia(corpo.success, [
      ["phase SMOKE", /v_phase is distinct from 'SMOKE'/i],
      ["version", /v_version is distinct from p_expected_version/i],
    ]);
  });

  it("MAINTENANCE_COMPLETED.release_id = NULL é o contrato SUCCESS_CLEAR do core", () => {
    const { colunas, valores } = insertDeEvento(transition153);
    const posicaoDaColuna = colunas.indexOf("release_id");
    expect(posicaoDaColuna, "coluna release_id no INSERT de evento").toBeGreaterThan(-1);
    expect(valores[posicaoDaColuna]).toBe("v_new_release_id");

    const limpeza = transition153.match(reBlocoSuccessClear);
    expect(limpeza, "SUCCESS_CLEAR SMOKE->NORMAL não encontrado").toBeTruthy();
    exigir(limpeza[1], [/v_new_release_id\s*:=\s*null/i]);
    exigir(limpeza[2], [/v_new_release_id\s*:=\s*v_release_id/i]);

    // A 157 dispara exatamente essa edge, sem passar binding próprio.
    expect(chamada.success[0]).toBe("'SMOKE'");
    expect(chamada.success[2]).toBe("'NORMAL'");
    expect(chamada.success[8]).toBe("'MAINTENANCE_COMPLETED'");
    expect(chamada.success.slice(3, 5)).toEqual(["null", "null"]);
  });

  it("o binding só é limpo pelo core, sem UPDATE manual de release_id/target_sha", () => {
    proibir(corpo.success, [/release_id\s*=/i, /target_sha\s*=/i, /from public\.app_release_runs/i]);
    exigir(transition153, [/p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL'/i]);
    const limpeza = transition153.match(reBlocoSuccessClear);
    expect(limpeza, "bloco SMOKE->NORMAL não encontrado em 153").toBeTruthy();
    exigir(limpeza[1], [/v_new_release_id\s*:=\s*null/i, /v_new_target_sha\s*:=\s*null/i]);
    exigir(guard153, [/OLD\.phase = 'SMOKE' and NEW\.phase = 'NORMAL'/i]);
  });

  it("grava completed_at depois da transition, sem segundo incremento de version", () => {
    const transicao = posicao(corpo.success, reTransition, "transition");
    expect(posicao(corpo.success, /completed_at\s*=\s*clock_timestamp\(\)/i, "completed_at")).toBeGreaterThan(
      transicao,
    );
    const set = setDoUpdateAuxiliar(corpo.success);
    exigir(set, [/completed_at\s*=\s*clock_timestamp\(\)/i]);
    proibir(set, [/\bversion\s*=/i, /\bepoch\s*=/i, /timeout_at\s*=/i]);
  });
});

describe("migration 157 — recover SMOKE -> RECOVERING", () => {
  it("adquire a barrier exclusiva, trava com CAS SMOKE+version e exige binding e smoke_started_at", () => {
    exigir(corpo.recover, [
      BARREIRA_EXCLUSIVA,
      /from public\.app_maintenance_state[\s\S]*for update;/i,
      /v_release_id is null or v_target_sha is null/i,
      /v_smoke_started_at is null/i,
    ]);
    conferirSequencia(corpo.recover, [
      ["phase SMOKE", /v_phase is distinct from 'SMOKE'/i],
      ["version", /v_version is distinct from p_expected_version/i],
    ]);
  });

  it("preserva o binding e grava recovering_at depois da transition, sem timeout_at", () => {
    proibir(corpo.recover, [
      /release_id\s*=/i,
      /target_sha\s*=/i,
      /timeout_at\s*=/i,
      /from public\.app_release_runs/i,
    ]);
    const transicao = posicao(corpo.recover, reTransition, "transition");
    expect(posicao(corpo.recover, /recovering_at\s*=\s*clock_timestamp\(\)/i, "recovering_at")).toBeGreaterThan(
      transicao,
    );
    const set = setDoUpdateAuxiliar(corpo.recover);
    exigir(set, [/recovering_at\s*=\s*clock_timestamp\(\)/i]);
    proibir(set, [/\bversion\s*=/i, /\bepoch\s*=/i, /timeout_at\s*=/i]);
  });
});

describe("migration 157 — chamadas ao transition_internal", () => {
  it.each([
    ["smoke", { total: 12, 0: "'RELEASING'", 1: "p_expected_version", 2: "'SMOKE'", 3: "null", 4: "null", 8: "'SMOKE_STARTED'", 9: "'api'" }],
    ["success", { total: 12, 0: "'SMOKE'", 1: "p_expected_version", 2: "'NORMAL'", 3: "null", 4: "null", 8: "'MAINTENANCE_COMPLETED'", 9: "'api'" }],
    ["recover", { total: 12, 0: "'SMOKE'", 2: "'RECOVERING'", 3: "null", 4: "null", 8: "'RECOVERY_STARTED'", 9: "'api'" }],
    ["fail", { 2: "'FAILED'", 3: "null", 4: "null", 8: "'MAINTENANCE_FAILED'", 9: "'api'" }],
  ])("%s passa os argumentos fixos do contrato", (nome, esperado) => {
    const { total, ...posicoes } = esperado;
    if (total) expect(chamada[nome]).toHaveLength(total);
    for (const [indice, valor] of Object.entries(posicoes)) {
      expect(chamada[nome][indice], `argumento ${indice} de ${nome}`).toBe(valor);
    }
  });

  it.each(corposDas4.map(([nome]) => [nome]))(
    "%s não emite NOTICE_TICK nem MAINTENANCE_ABORTED e não transita para ABORTING",
    (nome) => {
      proibir(corpo[nome], [/NOTICE_TICK/]);
      expect(chamada[nome][8]).not.toBe("'NOTICE_TICK'");
      expect(chamada[nome][8]).not.toBe("'MAINTENANCE_ABORTED'");
      expect(chamada[nome][2]).not.toBe("'ABORTING'");
    },
  );
});

describe("migration 157 — allowlist do fail", () => {
  it("a 153 restringia o fail a FENCING/DRAINING/QUIESCENT e a 157 acrescenta RECOVERING", () => {
    const antes = fasesPermitidasNoFail(fail153);
    const depois = fasesPermitidasNoFail(corpo.fail);
    for (const fase of ["FENCING", "DRAINING", "QUIESCENT"]) {
      exigir(antes, [new RegExp(`'${fase}'`, "i")]);
      exigir(depois, [new RegExp(`'${fase}'`, "i")]);
    }
    proibir(antes, [/'RECOVERING'/i]);
    exigir(depois, [/'RECOVERING'/i]);
  });

  it.each(["NORMAL", "NOTICE", "RELEASING", "SMOKE", "ABORTING", "FAILED", "CANCELED"])(
    "o fail não aceita a fase %s",
    (fase) => {
      proibir(fasesPermitidasNoFail(corpo.fail), [`'${fase}'`]);
    },
  );

  it("o fail continua sem barrier, sem aborted_at e sem tocar a release", () => {
    proibir(corpo.fail, [
      new RegExp(FN.barrier, "i"),
      /aborted_at\s*=/i,
      /abort_reason\s*=/i,
      /timeout_at\s*=/i,
      /update\s+public\.app_release_runs/i,
      /from public\.app_release_runs/i,
    ]);
  });
});

describe("migration 157 — version/epoch e app_release_runs", () => {
  it.each(corposDas4)("%s não incrementa version nem epoch fora do core", (_nome, texto) => {
    proibir(texto, [/version\s*=\s*version\s*\+\s*1/i, /epoch\s*=\s*epoch\s*\+\s*1/i]);
  });

  it("não há UPDATE/INSERT/DELETE em app_release_runs em todo o arquivo nem nos corpos", () => {
    conferirSemDml([sqlLimpo, ...corposDas4.map(([, texto]) => texto)], "app_release_runs");
  });

  it("success é a única edge que limpa o binding; as demais preservam via core", () => {
    const deAte = (nome) => [chamada[nome][0], chamada[nome][2]];
    expect(deAte("smoke")).toEqual(["'RELEASING'", "'SMOKE'"]);
    expect(deAte("recover")).toEqual(["'SMOKE'", "'RECOVERING'"]);
    expect(deAte("success")).toEqual(["'SMOKE'", "'NORMAL'"]);
    expect(chamada.fail[2]).toBe("'FAILED'");
    expect(transition153.match(/v_new_release_id\s*:=\s*null;/gi)).toHaveLength(1);
  });
});

describe("migration 157 — ACL e SECURITY DEFINER", () => {
  it.each(RPCS_NOVAS)("%s: owner postgres, definer, search_path e ACL só service_role", (nome) => {
    const assinatura = ASSINATURA_PUBLICA;
    conferirAclServiceRole(sqlLimpo, nome, assinatura);
    conferirSecurityDefiner(extrairFuncao(sqlLimpo, nome).cabeca);
    conferirOwnerPostgres(sqlLimpo, nome, assinatura);
  });

  it("o fail preserva owner postgres, definer, search_path e ACL só service_role", () => {
    conferirSecurityDefiner(funcoes.fail.cabeca);
    conferirOwnerPostgres(sqlLimpo, FN.fail, ASSINATURA_FAIL);
    conferirAclServiceRole(sqlLimpo, FN.fail, ASSINATURA_FAIL);
  });
});

describe("migration 157 — timeout/scheduler e contaminação B17/B18/B19", () => {
  it.each([/timeout_at\s*=/i, /pg_cron/i, /cron\./i, /scheduler/i, /pg_net/i])(
    "não cria writer de timeout nem scheduler (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );

  it.each(B17_B19)("não implementa %s", (nome) => {
    proibir(sqlLimpo, [criaOuSubstitui(nome)]);
  });
});

describe("migration 157 — zero DML de apply e escopo", () => {
  it("não referencia schema_migrations", () => {
    proibir(sqlLimpo, [/schema_migrations/i]);
  });

  it("não faz INSERT/UPDATE/DELETE fora dos corpos das funções", () => {
    proibir(foraDasFuncoes, [/^\s*insert\s+into/im, /^\s*update\s+public\./im, /^\s*delete\s+from/im]);
    proibir(semCorposDeFuncao(sqlLimpo), [/^\s*insert\s+into/im]);
  });

  it("não carrega segredo hardcoded nem verificação de super_admin", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
    proibir(sqlLimpo, [/super_admin/i]);
  });

  it("não cria chave de idempotência", () => {
    proibir(sqlLimpo, [/idempotency/i]);
  });

  it.each([/api\/maintenance/i, /MaintenanceAdmin/i, /App\.jsx/i])(
    "não referencia API/UI de manutenção (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );
});

// Contagem de chamadas por função (garante que cada RPC chama o core uma vez).
describe("migration 157 — cada RPC chama o core uma única vez", () => {
  it.each(corposDas4)("%s tem exatamente um perform de transition_internal", (_nome, texto) => {
    expect(chamadasPerform(texto, FN.transition)).toHaveLength(1);
  });
});
