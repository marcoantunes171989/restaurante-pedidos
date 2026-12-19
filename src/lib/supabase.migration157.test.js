import { it, expect, describe } from "vitest";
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

// Guarda estrutural da migration 157 (etapa B16): RPCs novas de smoke, success
// e recover, mais o fail ampliado para aceitar RECOVERING, tudo montado sobre
// o núcleo de transições da 153.

const ARQUIVO_157 = "157_maintenance_smoke_recovery_orchestration.sql";
const { bruto: sql, limpo: sqlLimpo } = lerMigracao(ARQUIVO_157);
const textoMigration138 = lerMigracao("138_release_control_plane.sql").bruto;
const textoMigration140 = lerMigracao("140_maintenance_state.sql").bruto;
const sqlLimpoDa153 = lerMigracao("153_maintenance_release_orchestration_core.sql").limpo;
const sqlLimpoDa154 = lerMigracao("154_maintenance_fence_drain_quiescence.sql").limpo;
const sqlLimpoDa155 = lerMigracao("155_maintenance_fence_drain_quiescence_reconciliation.sql").limpo;

// Contrato de event_type com 17 valores (nenhum tipo novo nesta migration).
const TIPOS_DE_EVENTO_ESPERADOS = [
  "NOTICE_STARTED", "NOTICE_TICK", "FENCE_STARTED", "DRAIN_STARTED", "OPERATION_BEGUN",
  "OPERATION_DRAINED", "OPERATION_EXPIRED", "QUIESCENCE_REACHED", "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED", "SMOKE_STARTED", "RECOVERY_STARTED", "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED", "MAINTENANCE_FAILED", "MAINTENANCE_CANCELED", "ORCHESTRATION_STARTED",
];

// Transições da B16 que o núcleo da 153 já contém.
const TRANSICOES_DA_B16 = [
  ["RELEASING", "SMOKE"], ["SMOKE", "NORMAL"], ["SMOKE", "RECOVERING"],
  ["RECOVERING", "FAILED"],
];

// As 16 transições estruturais do núcleo (de -> para).
const TRANSICOES_ESTRUTURAIS = [
  ["NORMAL", "NOTICE"], ["NOTICE", "FENCING"], ["FENCING", "DRAINING"],
  ["DRAINING", "QUIESCENT"], ["QUIESCENT", "RELEASING"],
  ...TRANSICOES_DA_B16.slice(0, 4),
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
  releaseStart: "app_maintenance_orchestration_release_start",
};
const FUNCOES_DE_OUTRAS_ETAPAS = [
  "app_maintenance_orchestration_start",
  "app_maintenance_orchestration_cancel",
  "app_maintenance_orchestration_fence", "app_maintenance_orchestration_drain_start",
  "app_maintenance_orchestration_quiesce", "app_maintenance_orchestration_quiescence_probe",
  "app_maintenance_orchestration_notice",
];
const FUNCOES_RESERVADAS_PARA_B17_A_B19 = [
  "app_maintenance_orchestration_abort", "app_maintenance_orchestration_reopen",
  "app_maintenance_orchestration_rehearsal", "app_maintenance_orchestration_readiness",
  "app_maintenance_orchestration_notice_tick",
];

const ARGUMENTOS_DAS_RPCS_NOVAS = "integer, uuid, text, text, jsonb";
const ARGUMENTOS_DO_FAIL = "text, integer, uuid, text, text, jsonb";
const PARAMETROS_DAS_RPCS_NOVAS = [
  ["expected_version", "integer"], ["actor_user_id", "uuid"], ["actor_email", "text"],
  ["reason", "text"], ["metadata", "jsonb"],
];
const PARAMETROS_DO_FAIL = [["expected_phase", "text"], ...PARAMETROS_DAS_RPCS_NOVAS];
const RPCS_NOVAS = [NOMES.smoke, NOMES.success, NOMES.recover];
const BARREIRA_EXCLUSIVA = new RegExp(`${NOMES.barrier}\\(\\s*true\\s*\\)`, "i");

// --- recortes das quatro funções tocadas pela 157 ---

const funcoesDaMigration = Object.fromEntries(
  ["smoke", "success", "recover", "fail"].map((chave) => [chave, extrairFuncao(sqlLimpo, NOMES[chave])]),
);
const corpos = Object.fromEntries(
  Object.entries(funcoesDaMigration).map(([chave, funcao]) => [chave, funcao.corpo]),
);
// Argumentos da primeira chamada ao núcleo de transições, por função.
const chamadasAoNucleo = Object.fromEntries(
  Object.entries(corpos).map(([chave, texto]) => [chave, primeiraChamada(texto, NOMES.transition)]),
);
const corposDasQuatroFuncoes = Object.entries(corpos);
const sqlSemAsFuncoes = Object.values(funcoesDaMigration).reduce(
  (texto, funcao) => texto.replace(funcao.bloco, ""),
  sqlLimpo,
);

// Corpos de referência das migrations anteriores.
const corpoDoNucleoNa153 = extrairFuncao(sqlLimpoDa153, NOMES.transition).corpo;
const corpoDoFailNa153 = extrairFuncao(sqlLimpoDa153, NOMES.fail).corpo;
const corpoDoGuardNa153 = extrairFuncao(sqlLimpoDa153, NOMES.guard).corpo;
const corpoDaBarreiraNa155 = extrairFuncao(sqlLimpoDa155, NOMES.barrier).corpo;
const corpoDoReleaseStartNa154 = extrairFuncao(sqlLimpoDa154, NOMES.releaseStart).corpo;
const corpoDoReleaseStartNa155 = extrairFuncao(sqlLimpoDa155, NOMES.releaseStart).corpo;

// --- helpers ---

const padraoDaTransicao = ([de, para]) => new RegExp(`\\('${de}'\\s*,\\s*'${para}'\\)`, "i");
const rotuloDaTransicao = ([de, para]) => `${de} -> ${para}`;
const padraoCriaFuncao = (nome) => new RegExp(`create function public\\.${nome}`, "i");
const CHAMADA_AO_NUCLEO = new RegExp(`perform\\s+public\\.${NOMES.transition}`, "i");
const BLOCO_SUCCESS_CLEAR =
  /if p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL' then([\s\S]*?)else([\s\S]*?)end if;/i;

/** Colunas e valores do INSERT de evento feito pelo núcleo. */
function lerInsertDeEvento(texto) {
  const trecho = texto.match(
    /insert\s+into\s+public\.app_maintenance_events\s*\(([\s\S]*?)\)\s*values\s*\(([\s\S]*?)\)\s*;/i,
  );
  expect(trecho, "INSERT de evento não encontrado").toBeTruthy();
  const separarPorVirgula = (lista) => lista.split(",").map((item) => item.replace(/\s+/g, " ").trim());
  return { colunas: separarPorVirgula(trecho[1]), valores: separarPorVirgula(trecho[2]) };
}

describe("migration 157: arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é a única migration 157", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
    expect(arquivosDaMigracao(157)).toEqual([ARQUIVO_157]);
  });

  it("transação única: um BEGIN, um COMMIT final e nenhum ROLLBACK", () => {
    conferirTransacao(sql, sqlLimpo);
    conferirTransacaoUnica(sqlLimpo);
  });

  it.each(Array.from({ length: 17 }, (_, indice) => 140 + indice))(
    "a migration %i continua com um único arquivo",
    (numero) => {
      expect(arquivosDaMigracao(numero)).toHaveLength(1);
    },
  );
});

describe("migration 157: precheck e postcheck que abortam a transação", () => {
  it("precheck antes do primeiro CREATE FUNCTION e postcheck antes do COMMIT", () => {
    conferirSequencia(sql, [
      ["precheck 157", /precheck 157/i],
      ["create smoke", padraoCriaFuncao(NOMES.smoke)],
      ["postcheck 157", /postcheck 157/i],
      ["commit", /^\s*commit\s*;/im],
    ]);
  });

  it.each([
    ["state", /app_maintenance_state não existe/i],
    ["events", /app_maintenance_events não existe/i],
    ["release_runs", /app_release_runs não existe/i],
    ["transition_internal", new RegExp(`public\\.${NOMES.transition}\\([^)]*\\)\\s+não existe`, "i")],
    ["barrier", new RegExp(`${NOMES.barrier}\\(boolean\\) não existe`, "i")],
    ["binding_guard", new RegExp(`${NOMES.guard}\\(\\) não existe`, "i")],
    ["trigger do guard", /binding_guard_trg ausente/i],
    ["fail", new RegExp(`public\\.${NOMES.fail}\\([^)]*\\)\\s+não existe`, "i")],
  ])("o precheck exige a dependência real: %s", (_rotulo, mensagem) => {
    exigir(sqlLimpo, [mensagem]);
  });

  it("o precheck valida os 17 tipos de evento e as 16 transições estruturais", () => {
    expect(TRANSICOES_ESTRUTURAIS).toHaveLength(16);
    exigir(sqlLimpo, [
      /divergente do contrato canônico de 17 valores/i,
      /esperado validar 16 edges estruturais/i,
      /edge % -> % ausente em transition_internal/i,
    ]);
    for (const [de, para] of TRANSICOES_ESTRUTURAIS) {
      exigir(sqlLimpo, [`('${de}'`, `'${para}'`]);
    }
  });

  it.each(TRANSICOES_DA_B16.map((transicao) => [rotuloDaTransicao(transicao), transicao]))(
    "o precheck comprova que o núcleo já tem a transição da B16 %s",
    (_rotulo, transicao) => {
      exigir(sqlLimpo, [padraoDaTransicao(transicao)]);
    },
  );

  it.each(RPCS_NOVAS)("o precheck barra colisão com a RPC nova %s", (nome) => {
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
  ])("o postcheck confere: %s", (_rotulo, mensagem) => {
    exigir(sqlLimpo, [mensagem]);
  });
});

describe("migration 157: precheck das colunas de app_maintenance_state", () => {
  it.each([
    "smoke_started_at", "completed_at", "recovering_at", "timeout_at", "release_started_at",
  ])("a migration 140 declara %s como timestamptz null", (coluna) => {
    exigir(textoMigration140, [new RegExp(`${coluna}\\s+timestamptz\\s+null`, "i")]);
  });

  it("a migration 140 declara result_code text null", () => {
    exigir(textoMigration140, [/result_code\s+text\s+null/i]);
  });

  it.each([
    "smoke_started_at", "completed_at", "recovering_at", "timeout_at", "release_started_at",
    "result_code", "release_id", "target_sha", "version", "epoch", "phase",
  ])("o precheck confere a coluna %s via pg_attribute antes do CREATE FUNCTION", (coluna) => {
    const inicioDoPrecheck = posicao(sqlLimpo, /precheck 157/i, "precheck 157");
    const posicaoDoCreate = posicao(sqlLimpo, padraoCriaFuncao(NOMES.smoke), "create smoke");
    exigir(sqlLimpo, [`'${coluna}'`]);
    const posicaoDaChecagem = posicao(sqlLimpo, new RegExp(`'${coluna}'`, "i"), `checagem de ${coluna}`);
    expect(posicaoDaChecagem).toBeGreaterThan(inicioDoPrecheck);
    expect(posicaoDaChecagem).toBeLessThan(posicaoDoCreate);
  });

  it("acusa divergência de colunas do estado", () => {
    exigir(sqlLimpo, [/ausente em app_maintenance_state \(migration 140 ausente\/drift\)/i]);
  });

  it("o precheck é só leitura: não altera tabela nem coluna", () => {
    proibir(sqlLimpo, [/alter\s+table/i, /add\s+column/i, /drop\s+column/i]);
  });
});

describe("migration 157: precheck do catálogo de app_release_runs", () => {
  it.each([
    ["id", /id\s+uuid\s+primary key/i],
    ["status", /status\s+text\s+not null/i],
    ["target_sha", /target_sha\s+text\s+not null/i],
  ])("a migration 138 declara o tipo real de %s", (_coluna, declaracao) => {
    exigir(textoMigration138, [declaracao]);
  });

  it("o precheck lê id/status/target_sha por pg_attribute e format_type antes do CREATE FUNCTION", () => {
    conferirSequencia(sqlLimpo, [
      ["precheck 157", /precheck 157/i],
      ["to_regclass de release_runs", /v_release_reloid\s*:=\s*to_regclass\('public\.app_release_runs'\)/i],
      ["pg_attribute da release", /attrelid = v_release_reloid and a\.attname = v_col/i],
      ["create smoke", padraoCriaFuncao(NOMES.smoke)],
    ]);
    const posicaoDoReloid = posicao(
      sqlLimpo,
      /v_release_reloid\s*:=\s*to_regclass\('public\.app_release_runs'\)/i,
      "to_regclass",
    );
    const posicaoDoCreate = posicao(sqlLimpo, padraoCriaFuncao(NOMES.smoke), "create smoke");
    for (const [coluna, tipo] of [
      ["id", "uuid"], ["status", "text"], ["target_sha", "text"],
    ]) {
      const posicaoDaTupla = posicao(sqlLimpo, padraoDaTransicao([coluna, tipo]), `tupla ${coluna}/${tipo}`);
      expect(posicaoDaTupla).toBeGreaterThan(posicaoDoReloid);
      expect(posicaoDaTupla).toBeLessThan(posicaoDoCreate);
    }
    exigir(sqlLimpo, [
      /coluna % ausente em app_release_runs \(migration 138 ausente\/drift\)/i,
      /coluna app_release_runs\.% deveria ser %, encontrado %/i,
    ]);
  });
});

describe("migration 157: quais funções são criadas", () => {
  it("cria exatamente 3 funções novas (smoke, success, recover)", () => {
    expect(nomesCriados(sqlLimpo)).toEqual(RPCS_NOVAS);
  });

  it("faz CREATE OR REPLACE apenas do fail", () => {
    expect(nomesSubstituidos(sqlLimpo)).toEqual([NOMES.fail]);
  });

  it.each([NOMES.transition, NOMES.guard, NOMES.barrier, ...FUNCOES_DE_OUTRAS_ETAPAS])(
    "não redefine %s",
    (nome) => {
      proibir(sqlLimpo, [criaOuSubstitui(nome)]);
    },
  );
});

describe("migration 157: sem DDL estrutural, sem tipo de evento novo e sem transição nova", () => {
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

  it("o contrato de event_type segue com exatamente 17 valores", () => {
    proibir(sqlLimpo, [/alter\s+table\s+public\.app_maintenance_events/i]);
    expect(TIPOS_DE_EVENTO_ESPERADOS).toHaveLength(17);
    exigir(
      sqlLimpo,
      TIPOS_DE_EVENTO_ESPERADOS.map((tipo) => `'${tipo}'`),
    );
  });

  it("o núcleo da 153 já traz as 16 transições (4 da B16) e a 157 não as reescreve", () => {
    expect(TRANSICOES_DA_B16).toHaveLength(4);
    exigir(corpoDoNucleoNa153, TRANSICOES_ESTRUTURAIS.map(padraoDaTransicao));
    proibir(sqlLimpo, [criaOuSubstitui(NOMES.transition)]);
  });

  it.each(["SMOKE_PASSED", "SMOKE_FAILED", "RECOVERY_FAILED"])(
    "não inventa o tipo de evento %s",
    (tipo) => {
      proibir(sqlLimpo, [tipo]);
    },
  );
});

describe("migration 157: assinaturas congeladas", () => {
  it.each(RPCS_NOVAS)("%s tem assinatura (integer, uuid, text, text, jsonb) e retorna void", (nome) => {
    const { params } = extrairFuncao(sqlLimpo, nome);
    expect(parametrosDe(params)).toEqual(PARAMETROS_DAS_RPCS_NOVAS);
    exigir(sqlLimpo, [
      new RegExp(`create function public\\.${nome}\\s*\\([\\s\\S]*?\\)\\s*returns\\s+void`, "i"),
    ]);
  });

  it("o fail continua com (text, integer, uuid, text, text, jsonb) e retorna void", () => {
    expect(parametrosDe(funcoesDaMigration.fail.params)).toEqual(PARAMETROS_DO_FAIL);
    exigir(sqlLimpo, [
      new RegExp(`create or replace function public\\.${NOMES.fail}\\s*\\([\\s\\S]*?\\)\\s*returns\\s+void`, "i"),
      `${NOMES.fail}(${ARGUMENTOS_DO_FAIL})`,
    ]);
  });
});

describe("migration 157: smoke (RELEASING para SMOKE)", () => {
  it("pega a barrier exclusiva (154, 1) antes de travar o registro único do estado", () => {
    const posicaoDaBarreira = posicao(corpos.smoke, BARREIRA_EXCLUSIVA, "barrier exclusiva");
    const posicaoDoLock = posicao(corpos.smoke, /for update;/i, "FOR UPDATE");
    expect(posicaoDoLock).toBeGreaterThan(posicaoDaBarreira);
    proibir(corpos.smoke, [new RegExp(`${NOMES.barrier}\\(\\s*false\\s*\\)`, "i")]);
    exigir(corpoDaBarreiraNa155, [/pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i]);
    exigir(sqlLimpo, [/pg_advisory_xact_lock\(154, 1\)/i]);
  });

  it("trava o estado antes da release vinculada", () => {
    const posicaoDaLeituraDoEstado = posicao(corpos.smoke, /from public\.app_maintenance_state/i, "estado");
    const posicaoDoLockDoEstado = posicao(corpos.smoke, /for update;/i, "lock do estado");
    const posicaoDaLeituraDaRelease = posicao(corpos.smoke, /from public\.app_release_runs/i, "release");
    const posicaoDoLockDaRelease = corpos.smoke.lastIndexOf("for update;");
    expect(posicaoDoLockDoEstado).toBeGreaterThan(posicaoDaLeituraDoEstado);
    expect(posicaoDaLeituraDaRelease).toBeGreaterThan(posicaoDoLockDoEstado);
    expect(posicaoDoLockDaRelease).toBeGreaterThan(posicaoDaLeituraDaRelease);
  });

  it("segue a mesma ordem de locks do release_start: barrier exclusiva, estado, release", () => {
    const ordemNa154 = ordemDeLocks(corpoDoReleaseStartNa154, "release_start 154", NOMES.barrier);
    const ordemNa155 = ordemDeLocks(corpoDoReleaseStartNa155, "release_start 155", NOMES.barrier);
    const ordemDoSmoke = ordemDeLocks(corpos.smoke, "smoke 157", NOMES.barrier);
    expect(ordemNa154.barreiraPos).toBeLessThan(ordemNa154.posLockEstado);
    expect(ordemNa155.barreiraPos).toBeLessThan(ordemNa155.posLockEstado);
    expect(ordemDoSmoke.barreiraPos).toBeLessThan(ordemDoSmoke.posLockEstado);
    expect(ordemDoSmoke.posLockEstado).toBeLessThan(ordemDoSmoke.posLockRelease);
  });

  it.each(corposDasQuatroFuncoes)("%s não cria caminho inverso release para estado", (nome, texto) => {
    const posicaoDaRelease = texto.search(/from\s+public\.app_release_runs/i);
    if (posicaoDaRelease >= 0) {
      const posicaoDoEstado = texto.search(/from\s+public\.app_maintenance_state/i);
      expect(posicaoDoEstado, `${nome}: o estado precisa ser lido se há lock de release`).toBeGreaterThan(-1);
      expect(posicaoDaRelease, `${nome}: caminho inverso release→estado`).toBeGreaterThan(posicaoDoEstado);
    }
  });

  it.each(["success", "recover", "fail"])("%s não lê app_release_runs", (nome) => {
    proibir(corpos[nome], [/from\s+public\.app_release_runs/i]);
  });

  it("compare-and-set que falha fechado: confere a fase RELEASING antes da version", () => {
    conferirSequencia(corpos.smoke, [
      ["phase RELEASING", /v_phase is distinct from 'RELEASING'/i],
      ["version", /v_version is distinct from p_expected_version/i],
    ]);
    exigir(corpos.smoke, [/detail = 'STATE_CONFLICT'/i, /detail = 'VERSION_CONFLICT'/i]);
  });

  it("exige vínculo completo e release_started_at antes de chamar o núcleo", () => {
    conferirSequencia(corpos.smoke, [
      ["binding", /v_release_id is null or v_target_sha is null/i],
      ["release_started_at", /v_release_started_at is null/i],
      ["transition", CHAMADA_AO_NUCLEO],
    ]);
    exigir(corpos.smoke, [/'Active orchestration binding required\.'/i]);
  });

  it("consulta a release vinculada sem UPDATE e recusa só CANCELED e BLOCKED", () => {
    exigir(corpos.smoke, [/from public\.app_release_runs/i, /v_release_status in \('CANCELED', 'BLOCKED'\)/i]);
    proibir(corpos.smoke, [
      /update\s+public\.app_release_runs/i,
      ...["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"].map(
        (status) => `'${status}'`,
      ),
    ]);
  });

  it("grava smoke_started_at depois do núcleo, sem somar de novo à version", () => {
    const posicaoDoNucleo = posicao(corpos.smoke, CHAMADA_AO_NUCLEO, "transition");
    expect(
      posicao(corpos.smoke, /smoke_started_at\s*=\s*clock_timestamp\(\)/i, "smoke_started_at"),
    ).toBeGreaterThan(posicaoDoNucleo);
    const trechoSet = setDoUpdateAuxiliar(corpos.smoke);
    exigir(trechoSet, [/smoke_started_at\s*=\s*clock_timestamp\(\)/i]);
    proibir(trechoSet, [
      /\bversion\s*=/i,
      /\bepoch\s*=/i,
      /\bphase\s*=/i,
      /\brelease_id\s*=/i,
      /\btarget_sha\s*=/i,
      /timeout_at\s*=/i,
    ]);
  });

  it("preserva o vínculo: não escreve release_id/target_sha e passa null/null ao núcleo", () => {
    proibir(corpos.smoke, [/release_id\s*=/i, /target_sha\s*=/i]);
    expect(chamadasAoNucleo.smoke.slice(3, 5)).toEqual(["null", "null"]);
  });
});

describe("migration 157: success (SMOKE para NORMAL)", () => {
  it("pega a barrier exclusiva, trava com compare-and-set de SMOKE e version e exige o vínculo", () => {
    exigir(corpos.success, [
      BARREIRA_EXCLUSIVA,
      /from public\.app_maintenance_state[\s\S]*for update;/i,
      /v_release_id is null or v_target_sha is null/i,
      /v_smoke_started_at is null/i,
    ]);
    conferirSequencia(corpos.success, [
      ["phase SMOKE", /v_phase is distinct from 'SMOKE'/i],
      ["version", /v_version is distinct from p_expected_version/i],
    ]);
  });

  it("MAINTENANCE_COMPLETED com release_id nulo é o contrato SUCCESS_CLEAR do núcleo", () => {
    const { colunas, valores } = lerInsertDeEvento(corpoDoNucleoNa153);
    const posicaoDaColuna = colunas.indexOf("release_id");
    expect(posicaoDaColuna, "coluna release_id no INSERT de evento").toBeGreaterThan(-1);
    expect(valores[posicaoDaColuna]).toBe("v_new_release_id");

    const limpeza = corpoDoNucleoNa153.match(BLOCO_SUCCESS_CLEAR);
    expect(limpeza, "SUCCESS_CLEAR SMOKE->NORMAL não encontrado").toBeTruthy();
    exigir(limpeza[1], [/v_new_release_id\s*:=\s*null/i]);
    exigir(limpeza[2], [/v_new_release_id\s*:=\s*v_release_id/i]);

    // A 157 dispara exatamente essa transição, sem passar vínculo próprio.
    expect(chamadasAoNucleo.success[0]).toBe("'SMOKE'");
    expect(chamadasAoNucleo.success[2]).toBe("'NORMAL'");
    expect(chamadasAoNucleo.success[8]).toBe("'MAINTENANCE_COMPLETED'");
    expect(chamadasAoNucleo.success.slice(3, 5)).toEqual(["null", "null"]);
  });

  it("só o núcleo limpa o vínculo: sem UPDATE manual de release_id/target_sha", () => {
    proibir(corpos.success, [/release_id\s*=/i, /target_sha\s*=/i, /from public\.app_release_runs/i]);
    exigir(corpoDoNucleoNa153, [/p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL'/i]);
    const limpeza = corpoDoNucleoNa153.match(BLOCO_SUCCESS_CLEAR);
    expect(limpeza, "bloco SMOKE->NORMAL não encontrado em 153").toBeTruthy();
    exigir(limpeza[1], [/v_new_release_id\s*:=\s*null/i, /v_new_target_sha\s*:=\s*null/i]);
    exigir(corpoDoGuardNa153, [/OLD\.phase = 'SMOKE' and NEW\.phase = 'NORMAL'/i]);
  });

  it("grava completed_at depois do núcleo, sem somar de novo à version", () => {
    const posicaoDoNucleo = posicao(corpos.success, CHAMADA_AO_NUCLEO, "transition");
    expect(posicao(corpos.success, /completed_at\s*=\s*clock_timestamp\(\)/i, "completed_at")).toBeGreaterThan(
      posicaoDoNucleo,
    );
    const trechoSet = setDoUpdateAuxiliar(corpos.success);
    exigir(trechoSet, [/completed_at\s*=\s*clock_timestamp\(\)/i]);
    proibir(trechoSet, [/\bversion\s*=/i, /\bepoch\s*=/i, /timeout_at\s*=/i]);
  });
});

describe("migration 157: recover (SMOKE para RECOVERING)", () => {
  it("pega a barrier exclusiva, trava com compare-and-set de SMOKE e version e exige vínculo e smoke_started_at", () => {
    exigir(corpos.recover, [
      BARREIRA_EXCLUSIVA,
      /from public\.app_maintenance_state[\s\S]*for update;/i,
      /v_release_id is null or v_target_sha is null/i,
      /v_smoke_started_at is null/i,
    ]);
    conferirSequencia(corpos.recover, [
      ["phase SMOKE", /v_phase is distinct from 'SMOKE'/i],
      ["version", /v_version is distinct from p_expected_version/i],
    ]);
  });

  it("preserva o vínculo e grava recovering_at depois do núcleo, sem timeout_at", () => {
    proibir(corpos.recover, [
      /release_id\s*=/i,
      /target_sha\s*=/i,
      /timeout_at\s*=/i,
      /from public\.app_release_runs/i,
    ]);
    const posicaoDoNucleo = posicao(corpos.recover, CHAMADA_AO_NUCLEO, "transition");
    expect(posicao(corpos.recover, /recovering_at\s*=\s*clock_timestamp\(\)/i, "recovering_at")).toBeGreaterThan(
      posicaoDoNucleo,
    );
    const trechoSet = setDoUpdateAuxiliar(corpos.recover);
    exigir(trechoSet, [/recovering_at\s*=\s*clock_timestamp\(\)/i]);
    proibir(trechoSet, [/\bversion\s*=/i, /\bepoch\s*=/i, /timeout_at\s*=/i]);
  });
});

describe("migration 157: chamadas ao núcleo de transições", () => {
  it.each([
    ["smoke", { total: 12, 0: "'RELEASING'", 1: "p_expected_version", 2: "'SMOKE'", 3: "null", 4: "null", 8: "'SMOKE_STARTED'", 9: "'api'" }],
    ["success", { total: 12, 0: "'SMOKE'", 1: "p_expected_version", 2: "'NORMAL'", 3: "null", 4: "null", 8: "'MAINTENANCE_COMPLETED'", 9: "'api'" }],
    ["recover", { total: 12, 0: "'SMOKE'", 2: "'RECOVERING'", 3: "null", 4: "null", 8: "'RECOVERY_STARTED'", 9: "'api'" }],
    ["fail", { 2: "'FAILED'", 3: "null", 4: "null", 8: "'MAINTENANCE_FAILED'", 9: "'api'" }],
  ])("%s passa os argumentos fixos do contrato", (nome, esperado) => {
    const { total, ...argumentosPorPosicao } = esperado;
    if (total) expect(chamadasAoNucleo[nome]).toHaveLength(total);
    for (const [indice, valor] of Object.entries(argumentosPorPosicao)) {
      expect(chamadasAoNucleo[nome][indice], `argumento ${indice} de ${nome}`).toBe(valor);
    }
  });

  it.each(corposDasQuatroFuncoes.map(([nome]) => [nome]))(
    "%s não emite NOTICE_TICK nem MAINTENANCE_ABORTED e não transita para ABORTING",
    (nome) => {
      proibir(corpos[nome], [/NOTICE_TICK/]);
      expect(chamadasAoNucleo[nome][8]).not.toBe("'NOTICE_TICK'");
      expect(chamadasAoNucleo[nome][8]).not.toBe("'MAINTENANCE_ABORTED'");
      expect(chamadasAoNucleo[nome][2]).not.toBe("'ABORTING'");
    },
  );
});

describe("migration 157: fases aceitas pelo fail", () => {
  it("na 153 o fail aceitava FENCING, DRAINING e QUIESCENT; a 157 acrescenta RECOVERING", () => {
    const fasesAntes = fasesPermitidasNoFail(corpoDoFailNa153);
    const fasesDepois = fasesPermitidasNoFail(corpos.fail);
    for (const fase of ["FENCING", "DRAINING", "QUIESCENT"]) {
      exigir(fasesAntes, [new RegExp(`'${fase}'`, "i")]);
      exigir(fasesDepois, [new RegExp(`'${fase}'`, "i")]);
    }
    proibir(fasesAntes, [/'RECOVERING'/i]);
    exigir(fasesDepois, [/'RECOVERING'/i]);
  });

  it.each(["NORMAL", "NOTICE", "RELEASING", "SMOKE", "ABORTING", "FAILED", "CANCELED"])(
    "o fail não aceita a fase %s",
    (fase) => {
      proibir(fasesPermitidasNoFail(corpos.fail), [`'${fase}'`]);
    },
  );

  it("o fail continua sem barrier, sem aborted_at e sem tocar a release", () => {
    proibir(corpos.fail, [
      new RegExp(NOMES.barrier, "i"),
      /aborted_at\s*=/i,
      /abort_reason\s*=/i,
      /timeout_at\s*=/i,
      /update\s+public\.app_release_runs/i,
      /from public\.app_release_runs/i,
    ]);
  });
});

describe("migration 157: version, epoch e app_release_runs", () => {
  it.each(corposDasQuatroFuncoes)("%s não soma à version nem à epoch fora do núcleo", (_nome, texto) => {
    proibir(texto, [/version\s*=\s*version\s*\+\s*1/i, /epoch\s*=\s*epoch\s*\+\s*1/i]);
  });

  it("nenhum UPDATE/INSERT/DELETE em app_release_runs, no arquivo ou nos corpos", () => {
    conferirSemDml([sqlLimpo, ...corposDasQuatroFuncoes.map(([, texto]) => texto)], "app_release_runs");
  });

  it("success é a única transição que limpa o vínculo; as demais preservam via núcleo", () => {
    const deAte = (nome) => [chamadasAoNucleo[nome][0], chamadasAoNucleo[nome][2]];
    expect(deAte("smoke")).toEqual(["'RELEASING'", "'SMOKE'"]);
    expect(deAte("recover")).toEqual(["'SMOKE'", "'RECOVERING'"]);
    expect(deAte("success")).toEqual(["'SMOKE'", "'NORMAL'"]);
    expect(chamadasAoNucleo.fail[2]).toBe("'FAILED'");
    expect(corpoDoNucleoNa153.match(/v_new_release_id\s*:=\s*null;/gi)).toHaveLength(1);
  });
});

describe("migration 157: permissões e SECURITY DEFINER", () => {
  it.each(RPCS_NOVAS)("%s: dono postgres, definer, search_path e ACL só para service_role", (nome) => {
    const assinatura = ARGUMENTOS_DAS_RPCS_NOVAS;
    conferirAclServiceRole(sqlLimpo, nome, assinatura);
    conferirSecurityDefiner(extrairFuncao(sqlLimpo, nome).cabeca);
    conferirOwnerPostgres(sqlLimpo, nome, assinatura);
  });

  it("o fail mantém dono postgres, definer, search_path e ACL só para service_role", () => {
    conferirSecurityDefiner(funcoesDaMigration.fail.cabeca);
    conferirOwnerPostgres(sqlLimpo, NOMES.fail, ARGUMENTOS_DO_FAIL);
    conferirAclServiceRole(sqlLimpo, NOMES.fail, ARGUMENTOS_DO_FAIL);
  });
});

describe("migration 157: sem timeout, scheduler nem funções da B17 a B19", () => {
  it.each([/timeout_at\s*=/i, /pg_cron/i, /cron\./i, /scheduler/i, /pg_net/i])(
    "não cria gravador de timeout nem agendador (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );

  it.each(FUNCOES_RESERVADAS_PARA_B17_A_B19)("não implementa %s", (nome) => {
    proibir(sqlLimpo, [criaOuSubstitui(nome)]);
  });
});

describe("migration 157: nenhum DML no apply e escopo fechado", () => {
  it("não menciona schema_migrations", () => {
    proibir(sqlLimpo, [/schema_migrations/i]);
  });

  it("não faz INSERT/UPDATE/DELETE fora dos corpos das funções", () => {
    proibir(sqlSemAsFuncoes, [/^\s*insert\s+into/im, /^\s*update\s+public\./im, /^\s*delete\s+from/im]);
    proibir(semCorposDeFuncao(sqlLimpo), [/^\s*insert\s+into/im]);
  });

  it("não traz segredo escrito no arquivo nem verificação de super_admin", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
    proibir(sqlLimpo, [/super_admin/i]);
  });

  it("não cria chave de idempotência", () => {
    proibir(sqlLimpo, [/idempotency/i]);
  });

  it.each([/api\/maintenance/i, /MaintenanceAdmin/i, /App\.jsx/i])(
    "não referencia API nem tela de manutenção (%s)",
    (padrao) => {
      proibir(sqlLimpo, [padrao]);
    },
  );
});

// Cada RPC chama o núcleo uma única vez.
describe("migration 157: uma chamada ao núcleo por RPC", () => {
  it.each(corposDasQuatroFuncoes)("%s tem exatamente um perform de transition_internal", (_nome, texto) => {
    expect(chamadasPerform(texto, NOMES.transition)).toHaveLength(1);
  });
});
