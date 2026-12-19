import { it, expect, describe } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  exigir,
  exigirEmOrdem,
  lerMigracao,
  proibir,
  terminaEmCommit,
} from "./testeMigracaoSql.js";
import {
  PAPEIS_REVOGADOS,
  concedeExecute,
  contar,
  contarControleTransacao,
  extrairFuncao,
  funcoesCriadas,
  posicaoDe,
  revogaTodos,
  updateDoEstado,
} from "./testeFuncoesSql.js";

// Guarda estrutural da migration 154 (cerca de escrita, drenagem e quiescência):
// a barreira advisory de cutover, o begin com lock compartilhado primeiro, as
// quatro transições FENCING..RELEASING feitas pelo núcleo da 153, a contagem
// de drenagem e as permissões service_role das 5 RPCs novas.

const ARQUIVO_154 = "154_maintenance_fence_drain_quiescence.sql";
const { bruto: sql, limpo } = lerMigracao(ARQUIVO_154);
const textoMigration140 = lerMigracao("140_maintenance_state.sql").bruto;
const textoMigration142 = lerMigracao("142_maintenance_write_assert.sql").bruto;
const textoMigration150 = lerMigracao("150_maintenance_operation_registry_core.sql").bruto;
const textoMigration152 = lerMigracao("152_checkout_operation_registry_integration.sql").bruto;
const textoMigration153 = lerMigracao("153_maintenance_release_orchestration_core.sql").bruto;

// Tipos de evento aceitos pelo CHECK de 17 valores (já definido antes da 154).
const TIPOS_DE_EVENTO_DO_CHECK = [
  "NOTICE_STARTED", "NOTICE_TICK", "FENCE_STARTED", "DRAIN_STARTED", "OPERATION_BEGUN",
  "OPERATION_DRAINED", "OPERATION_EXPIRED", "QUIESCENCE_REACHED", "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED", "SMOKE_STARTED", "RECOVERY_STARTED", "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED", "MAINTENANCE_FAILED", "MAINTENANCE_CANCELED", "ORCHESTRATION_STARTED",
];

const RPCS_PUBLICAS_NOVAS = [
  "app_maintenance_orchestration_fence", "app_maintenance_orchestration_drain_start",
  "app_maintenance_orchestration_quiesce", "app_maintenance_orchestration_quiescence_probe",
  "app_maintenance_orchestration_release_start",
];
const FUNCOES_PRIVADAS_NOVAS = [
  "app_maintenance_cutover_barrier_internal", "app_maintenance_drain_in_flight_count_internal",
  "app_maintenance_operation_expire_internal",
];
const FUNCOES_SUBSTITUIDAS = [
  "app_assert_business_write_allowed", "app_maintenance_operation_begin_internal",
  "app_checkout_begin",
];
const RPCS_RESERVADAS_PARA_B14_A_B19 = [
  "app_maintenance_orchestration_notice", "app_maintenance_orchestration_notice_tick",
  "app_maintenance_orchestration_smoke", "app_maintenance_orchestration_recover",
  "app_maintenance_orchestration_success", "app_maintenance_orchestration_abort",
  "app_maintenance_orchestration_reopen", "app_maintenance_orchestration_rehearsal",
  "app_maintenance_orchestration_readiness",
];

const NOME_DO_NUCLEO = "app_maintenance_orchestration_transition_internal";
const ARGUMENTOS_DAS_RPCS_PUBLICAS = "integer, uuid, text, text, jsonb";
const ASSINATURAS_DAS_PRIVADAS = [
  "app_maintenance_cutover_barrier_internal\\(boolean\\)",
  "app_maintenance_drain_in_flight_count_internal\\(\\)",
  "app_maintenance_operation_expire_internal\\(\\)",
];

// --- recortes do SQL ---

const funcaoDoArquivo = (nome) => extrairFuncao(limpo, nome, { substituivel: true });
const corpoDaFuncao = (nome) => funcaoDoArquivo(nome).corpo;

const corpoDaBarreira = corpoDaFuncao("app_maintenance_cutover_barrier_internal");
const corpoDaContagem = corpoDaFuncao("app_maintenance_drain_in_flight_count_internal");
const corpoDaExpiracao = corpoDaFuncao("app_maintenance_operation_expire_internal");
const corpoDoAssert = corpoDaFuncao("app_assert_business_write_allowed");
const corpoDoBeginInterno = corpoDaFuncao("app_maintenance_operation_begin_internal");
const corpoDoCheckoutBegin = corpoDaFuncao("app_checkout_begin");
const corpoDoFence = corpoDaFuncao("app_maintenance_orchestration_fence");
const corpoDoDrainStart = corpoDaFuncao("app_maintenance_orchestration_drain_start");
const corpoDoQuiesce = corpoDaFuncao("app_maintenance_orchestration_quiesce");
const corpoDaSonda = corpoDaFuncao("app_maintenance_orchestration_quiescence_probe");
const corpoDoReleaseStart = corpoDaFuncao("app_maintenance_orchestration_release_start");
const wrappersDaB13 = {
  fence: corpoDoFence,
  drainStart: corpoDoDrainStart,
  quiesce: corpoDoQuiesce,
  sonda: corpoDaSonda,
  releaseStart: corpoDoReleaseStart,
};

// --- padrões reutilizados ---

const CHAMADA_AO_NUCLEO = new RegExp(NOME_DO_NUCLEO, "i");
const PERFORM_DO_NUCLEO = new RegExp(`perform\\s+public\\.${NOME_DO_NUCLEO}`, "i");
const BARREIRA_EXCLUSIVA = /app_maintenance_cutover_barrier_internal\(\s*true\s*\)/i;
const BARREIRA_COMPARTILHADA = /app_maintenance_cutover_barrier_internal\(\s*false\s*\)/i;
const EPOCA_MAIS_UM = /epoch\s*=\s*epoch\s*\+\s*1/i;
const VERSAO_MAIS_UM = /version\s*=\s*version\s*\+\s*1/i;
const CHAMADA_DA_EXPIRACAO = /app_maintenance_operation_expire_internal/i;
const CHAMADA_DA_CONTAGEM = /app_maintenance_drain_in_flight_count_internal/i;
const INSERT_DE_OPERATION_DRAINED = /insert\s+into\s+public\.app_maintenance_events[\s\S]*?'OPERATION_DRAINED'/i;
const EPOCAS_N_MENOS_1_E_N = /maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i;
const UPDATE_DO_ESTADO = /update\s+public\.app_maintenance_state/i;
const UPDATE_DE_RELEASE = /update\s+public\.app_release_runs/i;

const criaOuSubstituiFuncao = (nome) =>
  new RegExp(`create(?:\\s+or\\s+replace)?\\s+function\\s+public\\.${nome}`, "i");

describe("migration 154: arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é o único 154", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
    expect(arquivosDaMigracao(154)).toEqual([ARQUIVO_154]);
  });

  it("tem 1 BEGIN, 1 COMMIT, nenhum ROLLBACK e termina no COMMIT", () => {
    expect(contarControleTransacao(limpo)).toEqual({ begin: 1, commit: 1, rollback: 0 });
    exigir(sql, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    expect(terminaEmCommit(limpo)).toBe(true);
  });

  it.each(Array.from({ length: 14 }, (_, indice) => 140 + indice))(
    "a migration %i continua com um único arquivo",
    (numero) => {
      expect(arquivosDaMigracao(numero)).toHaveLength(1);
    },
  );

  it("as migrations anteriores mantêm as definições originais (a 153 ainda não conhece a barreira)", () => {
    exigir(textoMigration142, [/create function public\.app_assert_business_write_allowed/i]);
    exigir(textoMigration150, [/create function public\.app_maintenance_operation_begin_internal/i]);
    exigir(textoMigration152, [/create function public\.app_checkout_begin/i]);
    exigir(textoMigration153, [/create function public\.app_maintenance_orchestration_transition_internal/i]);
    proibir(textoMigration153, [/app_maintenance_cutover_barrier_internal/i]);
  });
});

describe("migration 154: nenhuma mudança estrutural", () => {
  it.each([
    ["CREATE TABLE", [/create\s+table/i]],
    ["DROP TABLE", [/drop\s+table/i]],
    ["ALTER/ADD/DROP COLUMN", [/add\s+column/i, /drop\s+column/i, /alter\s+table/i]],
    ["índice", [/create\s+(unique\s+)?index/i, /drop\s+index/i]],
    ["constraint", [/add\s+constraint/i, /drop\s+constraint/i]],
    ["policy", [/create\s+policy/i, /drop\s+policy/i, /alter\s+policy/i]],
    ["ACL de tabela", [/revoke\s+\w+\s+on\s+table/i, /grant\s+\w+\s+on\s+table/i]],
  ])("nenhum comando de %s", (_tipo, padroes) => {
    proibir(limpo, padroes);
  });

  it("o CHECK de 17 tipos de evento não muda, e a constante de conferência lista os 17", () => {
    proibir(limpo, [
      /drop constraint app_maintenance_events_event_type_check/i,
      /add constraint app_maintenance_events_event_type_check/i,
    ]);
    expect(TIPOS_DE_EVENTO_DO_CHECK).toHaveLength(17);
    const constanteDoCheck = limpo.match(/v_event_type_condef constant text :=\s*'([^']*(?:''[^']*)*)'/i);
    expect(constanteDoCheck, "constante do CHECK de 17 valores não encontrada").toBeTruthy();
    exigir(constanteDoCheck[1], TIPOS_DE_EVENTO_DO_CHECK);
    exigir(textoMigration140, [/constraint app_maintenance_events_event_type_check/i]);
  });

  it("não escreve em app_release_runs", () => {
    proibir(limpo, [UPDATE_DE_RELEASE, /insert\s+into\s+public\.app_release_runs/i, /alter\s+table\s+public\.app_release_runs/i]);
  });
});

describe("migration 154: quais funções são criadas", () => {
  const funcoesNovas = funcoesCriadas(limpo);
  const funcoesSubstituidas = funcoesCriadas(limpo, { substituivel: true });

  it("cria as 5 RPCs públicas novas, nesta ordem", () => {
    expect(funcoesNovas.filter((nome) => RPCS_PUBLICAS_NOVAS.includes(nome))).toEqual(RPCS_PUBLICAS_NOVAS);
  });

  it("cria os 3 auxiliares privados novos", () => {
    const privadasCriadas = funcoesNovas.filter((nome) => FUNCOES_PRIVADAS_NOVAS.includes(nome));
    expect(privadasCriadas).toHaveLength(3);
    expect(new Set(privadasCriadas)).toEqual(new Set(FUNCOES_PRIVADAS_NOVAS));
  });

  it("faz exatamente 3 CREATE OR REPLACE, em funções que já existiam", () => {
    expect(funcoesSubstituidas).toEqual(FUNCOES_SUBSTITUIDAS);
  });

  it("não cria RPC genérica (advance, next, set_state, transition) nem parâmetro p_to_phase", () => {
    const todasAsFuncoes = [...funcoesNovas, ...funcoesSubstituidas];
    for (const termoProibido of ["advance", "next", "set_state"]) {
      expect(todasAsFuncoes.some((nome) => nome.toLowerCase().includes(termoProibido))).toBe(false);
    }
    expect(todasAsFuncoes).not.toContain("app_maintenance_orchestration_transition");
    for (const nome of RPCS_PUBLICAS_NOVAS) {
      proibir(funcaoDoArquivo(nome).parametros, [/p_to_phase/i]);
    }
  });

  it.each(RPCS_RESERVADAS_PARA_B14_A_B19)("não cria %s (fica para B14 a B19)", (nome) => {
    expect([...funcoesNovas, ...funcoesSubstituidas]).not.toContain(nome);
    proibir(limpo, [new RegExp(`function\\s+public\\.${nome}\\s*\\(`, "i")]);
  });
});

describe("migration 154: barreira de cutover", () => {
  it("usa a chave advisory fixa (154, 1), sem chave escolhida pelo chamador", () => {
    exigir(corpoDaBarreira, [
      /pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i,
      /pg_advisory_xact_lock_shared\(\s*154\s*,\s*1\s*\)/i,
    ]);
    proibir(corpoDaBarreira, [/pg_advisory_lock\s*\(/i, /pg_advisory_unlock/i, /pg_advisory_xact_lock\(\s*p_/i]);
    exigir(funcaoDoArquivo("app_maintenance_cutover_barrier_internal").parametros, [/p_exclusive\s+boolean/i]);
  });

  it("o modo exclusivo pega o lock exclusivo; o compartilhado pega o lock_shared", () => {
    exigirEmOrdem(corpoDaBarreira, [
      ["ramo exclusive", /p_exclusive is true/i],
      ["lock exclusivo", /pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i],
    ]);
    exigirEmOrdem(corpoDaBarreira, [
      ["ramo shared", /p_exclusive is false/i],
      ["lock compartilhado", /pg_advisory_xact_lock_shared\(\s*154\s*,\s*1\s*\)/i],
    ]);
  });
});

describe("migration 154: begin_internal com lock compartilhado primeiro", () => {
  it("pega a barreira compartilhada antes do assert, da época e do INSERT", () => {
    exigirEmOrdem(corpoDoBeginInterno, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["assert", /app_assert_business_write_allowed/i],
      ["época", /select\s+s\.epoch\s+into\s+v_epoch/i],
      ["insert da operação", /insert\s+into\s+public\.app_maintenance_operations/i],
    ]);
  });

  it("não usa a barreira exclusiva nem captura MAINTENANCE_FENCE_ACTIVE", () => {
    proibir(corpoDoBeginInterno, [BARREIRA_EXCLUSIVA, /exception\s+when/i, /MAINTENANCE_FENCE_ACTIVE/i]);
  });

  it("mantém a assinatura (text) returns uuid", () => {
    const { cabeca, parametros } = funcaoDoArquivo("app_maintenance_operation_begin_internal");
    exigir(cabeca, [/returns uuid/i]);
    exigir(parametros, [/p_operation_type\s+text/i]);
  });
});

describe("migration 154: assert sem exceção para begin sem operação", () => {
  it("sem operation_id não vale a exceção por transaction_timestamp", () => {
    proibir(corpoDoAssert, [/if\s+transaction_timestamp\(\)\s*<\s*v_fence_effective_at\s+then\s+return/i]);
    expect(corpoDoAssert.search(/p_operation_id is null[\s\S]{0,200}transaction_timestamp/i)).toBe(-1);
    exigir(corpoDoAssert, [/'NORMAL'/, /'NOTICE'/, /'CANCELED'/]);
  });

  it("operação existente continua com a exceção (grandfather)", () => {
    exigir(corpoDoAssert, [
      /p_operation_id is not null/i,
      /v_op_status = 'IN_FLIGHT'/i,
      /v_op_expires_at > clock_timestamp\(\)/i,
      /v_op_type = p_expected_operation_type/i,
      /v_op_epoch = v_epoch - 1/i,
      /v_op_started_at < v_fence_effective_at/i,
    ]);
  });

  it("mantém a assinatura (uuid, text) returns void com defaults", () => {
    const { cabeca } = funcaoDoArquivo("app_assert_business_write_allowed");
    exigir(cabeca, [
      /p_operation_id uuid default null/i,
      /p_expected_operation_type text default null/i,
      /returns void/i,
    ]);
  });
});

describe("migration 154: checkout pega a barreira antes de tab_pedidos", () => {
  it("barreira compartilhada antes de pedidos, operações e begin_internal", () => {
    exigirEmOrdem(corpoDoCheckoutBegin, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["tab_pedidos", /from\s+public\.tab_pedidos/i],
      ["operações", /from\s+public\.app_maintenance_operations/i],
      ["begin_internal", /app_maintenance_operation_begin_internal/i],
    ]);
  });

  it.each(["app_checkout_commit", "app_checkout_fail", "app_checkout_cancel"])(
    "não redefine %s",
    (nome) => {
      proibir(limpo, [criaOuSubstituiFuncao(nome)]);
    },
  );
});

describe("migration 154: fence, barreira exclusiva e época", () => {
  it("pega a barreira exclusiva antes de ler o estado", () => {
    exigirEmOrdem(corpoDoFence, [
      ["barreira exclusiva", BARREIRA_EXCLUSIVA],
      ["leitura do estado", /from\s+public\.app_maintenance_state/i],
    ]);
    proibir(corpoDoFence, [BARREIRA_COMPARTILHADA]);
  });

  it("soma 1 à época uma só vez na migration inteira, sem mexer em versão, fase nem vínculo com a release", () => {
    expect(contar(limpo, EPOCA_MAIS_UM)).toBe(1);
    exigir(corpoDoFence, [EPOCA_MAIS_UM, /fence_effective_at\s*=\s*clock_timestamp\(\)/i]);
    const comandoUpdate = updateDoEstado(corpoDoFence, "fence");
    proibir(comandoUpdate, [VERSAO_MAIS_UM, /phase\s*=/i, /release_id\s*=/i, /target_sha\s*=/i]);
  });

  it("FENCE_STARTED sai do núcleo, depois do UPDATE da época, sem INSERT próprio", () => {
    exigirEmOrdem(corpoDoFence, [
      ["época + 1", EPOCA_MAIS_UM],
      ["núcleo", CHAMADA_AO_NUCLEO],
    ]);
    exigir(corpoDoFence, [/'NOTICE'/, /'FENCING'/, /'FENCE_STARTED'/]);
    proibir(corpoDoFence, [/insert\s+into\s+public\.app_maintenance_events/i]);
  });
});

describe("migration 154: drain_start", () => {
  it("vai de FENCING a DRAINING pelo núcleo e grava drain_started_at sem mexer na versão", () => {
    exigir(corpoDoDrainStart, [BARREIRA_EXCLUSIVA, /'FENCING'/, /'DRAINING'/, /'DRAIN_STARTED'/, CHAMADA_AO_NUCLEO]);
    exigirEmOrdem(corpoDoDrainStart, [
      ["núcleo", CHAMADA_AO_NUCLEO],
      ["drain_started_at", /drain_started_at\s*=/i],
    ]);
    proibir(updateDoEstado(corpoDoDrainStart, "drain_start"), [VERSAO_MAIS_UM]);
    proibir(corpoDoDrainStart, [CHAMADA_DA_CONTAGEM]);
  });
});

describe("migration 154: contagem de drenagem e expiração", () => {
  it("a contagem considera só IN_FLIGHT das épocas N-1 e N", () => {
    exigir(corpoDaContagem, [/o\.status\s*=\s*'IN_FLIGHT'/i, /o\.maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i]);
    proibir(corpoDaContagem, [/'COMPLETED'/, /'FAILED'/, /'EXPIRED'/, /'CANCELED'/]);
  });

  it("a expiração pega apenas IN_FLIGHT vencida, travando por ordem de id", () => {
    exigir(corpoDaExpiracao, [
      /o\.status\s*=\s*'IN_FLIGHT'/i,
      /o\.expires_at\s*<=\s*clock_timestamp\(\)/i,
      EPOCAS_N_MENOS_1_E_N,
      /order by o\.id asc/i,
      /for update/i,
      /status\s*=\s*'EXPIRED'/i,
      /expired_at\s*=/i,
    ]);
  });

  it("OPERATION_EXPIRED é idempotente: 1 evento por linha atualizada e nenhum com 0 linhas", () => {
    exigir(corpoDaExpiracao, [
      /'OPERATION_EXPIRED'/,
      /'ticker'/,
      /jsonb_build_object\(\s*'operation_id'\s*,\s*v_id\s*\)/i,
      /v_row_count = 1/i,
      /maintenance_epoch[\s\S]*v_epoch/i,
    ]);
  });
});

describe("migration 154: quiesce e OPERATION_DRAINED", () => {
  it("OPERATION_DRAINED ignora histórico anterior à cerca e operações EXPIRED", () => {
    exigir(corpoDoQuiesce, [
      /'OPERATION_DRAINED'/,
      /o\.status in \(\s*'COMPLETED'\s*,\s*'FAILED'\s*,\s*'CANCELED'\s*\)/i,
      /coalesce\(\s*o\.completed_at\s*,\s*o\.failed_at\s*,\s*o\.canceled_at\s*\)\s*>=\s*v_fence_effective_at/i,
      /o\.maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i,
      /metadata->>'operation_id'/i,
    ]);
    proibir(corpoDoQuiesce, [/o\.status in \([^)]*'EXPIRED'/i]);
  });

  it("ordem: expirar, contar zero, registrar DRAINED e só então chamar o núcleo", () => {
    exigirEmOrdem(corpoDoQuiesce, [
      ["expiração", CHAMADA_DA_EXPIRACAO],
      ["contagem", CHAMADA_DA_CONTAGEM],
      ["contagem diferente de zero", /v_count is distinct from 0/i],
      ["OPERATION_DRAINED", INSERT_DE_OPERATION_DRAINED],
      ["núcleo", CHAMADA_AO_NUCLEO],
    ]);
  });

  it("vai de DRAINING a QUIESCENT e atualiza quiet_since/quiescent_at sem mexer na versão", () => {
    exigir(corpoDoQuiesce, [/'DRAINING'/, /'QUIESCENT'/, /'QUIESCENCE_REACHED'/]);
    const comandoUpdate = updateDoEstado(corpoDoQuiesce, "quiesce");
    proibir(comandoUpdate, [VERSAO_MAIS_UM]);
    exigir(comandoUpdate, [/quiet_since/i, /quiescent_at/i]);
  });

  it("não varre OPERATION_DRAINED antes da contagem (evita corrida com terminalização)", () => {
    const posicaoDaContagem = posicaoDe(corpoDoQuiesce, CHAMADA_DA_CONTAGEM, "contagem");
    expect(posicaoDe(corpoDoQuiesce, INSERT_DE_OPERATION_DRAINED, "INSERT de OPERATION_DRAINED")).toBeGreaterThan(posicaoDaContagem);
    const trechoAntesDaContagem = corpoDoQuiesce.slice(0, posicaoDaContagem);
    proibir(trechoAntesDaContagem, [/'OPERATION_DRAINED'/, /insert\s+into\s+public\.app_maintenance_events/i]);
  });
});

describe("migration 154: sonda de quiescência", () => {
  it("não altera fase, versão nem época", () => {
    proibir(corpoDaSonda, [UPDATE_DO_ESTADO, CHAMADA_AO_NUCLEO, VERSAO_MAIS_UM, /phase\s*=/i, EPOCA_MAIS_UM]);
    exigir(corpoDaSonda, [/'QUIESCENT'/, /'QUIESCENCE_PROBE_PASSED'/, /'probe'/]);
  });

  it("é idempotente: consulta o evento, retorna e só depois insere", () => {
    exigirEmOrdem(corpoDaSonda, [
      ["evento já existente", /event_type = 'QUIESCENCE_PROBE_PASSED'/i],
      ["retorno antecipado", /then\s+return/i],
      ["insert do evento", /insert\s+into\s+public\.app_maintenance_events/i],
    ]);
  });
});

describe("migration 154: release_start", () => {
  it("exige contagem zero e a sonda antes de chamar o núcleo", () => {
    exigirEmOrdem(corpoDoReleaseStart, [
      ["contagem", CHAMADA_DA_CONTAGEM],
      ["sonda", /'QUIESCENCE_PROBE_PASSED'/],
      ["núcleo", CHAMADA_AO_NUCLEO],
    ]);
    exigir(corpoDoReleaseStart, [/v_count is distinct from 0/i]);
  });

  it("aceita só release ativa com o mesmo target_sha e passa de QUIESCENT para RELEASING", () => {
    const STATUS_DE_RELEASE_ATIVA = ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"];
    exigir(corpoDoReleaseStart, [
      ...STATUS_DE_RELEASE_ATIVA.map((status) => new RegExp(`'${status}'`)),
      /v_release_target_sha is distinct from v_target_sha/i,
      /'QUIESCENT'/,
      /'RELEASING'/,
      /'RELEASE_STARTED'/,
    ]);
  });

  it("lê a release com FOR UPDATE e não faz UPDATE nela (nem em lugar nenhum da migration)", () => {
    exigir(corpoDoReleaseStart, [/from\s+public\.app_release_runs/i, /for update/i]);
    proibir(corpoDoReleaseStart, [UPDATE_DE_RELEASE]);
    proibir(limpo, [UPDATE_DE_RELEASE]);
  });
});

describe("migration 154: as 4 transições passam pelo núcleo da 153", () => {
  it("fence, drain_start, quiesce e release_start chamam o núcleo com as fases e o evento corretos", () => {
    for (const corpo of [corpoDoFence, corpoDoDrainStart, corpoDoQuiesce, corpoDoReleaseStart]) {
      exigir(corpo, [PERFORM_DO_NUCLEO]);
    }
    exigir(corpoDoFence, [/'NOTICE'[\s\S]*'FENCING'[\s\S]*'FENCE_STARTED'/i]);
    exigir(corpoDoDrainStart, [/'FENCING'[\s\S]*'DRAINING'[\s\S]*'DRAIN_STARTED'/i]);
    exigir(corpoDoQuiesce, [/'DRAINING'[\s\S]*'QUIESCENT'[\s\S]*'QUIESCENCE_REACHED'/i]);
    exigir(corpoDoReleaseStart, [/'QUIESCENT'[\s\S]*'RELEASING'[\s\S]*'RELEASE_STARTED'/i]);
  });

  it("não cria transição nova nem redefine o núcleo; a matriz da 153 segue com as 4 transições", () => {
    proibir(limpo, [/from \(values/i, criaOuSubstituiFuncao(NOME_DO_NUCLEO)]);
    exigir(textoMigration153, [
      /\('NOTICE',\s*'FENCING'\)/i,
      /\('FENCING',\s*'DRAINING'\)/i,
      /\('DRAINING',\s*'QUIESCENT'\)/i,
      /\('QUIESCENT',\s*'RELEASING'\)/i,
    ]);
  });

  it.each(Object.keys(wrappersDaB13))("%s não altera o vínculo com a release", (chave) => {
    proibir(wrappersDaB13[chave], [
      /release_id\s*=\s*p_/i,
      /target_sha\s*=\s*p_/i,
      /release_id\s*=\s*null/i,
      /target_sha\s*=\s*null/i,
    ]);
  });
});

describe("migration 154: permissões e SECURITY DEFINER", () => {
  const assinaturaDaRpcPublica = (nome) => `${nome}\\(${ARGUMENTOS_DAS_RPCS_PUBLICAS}\\)`;

  it.each(RPCS_PUBLICAS_NOVAS)("%s: REVOKE ALL e EXECUTE só para service_role", (nome) => {
    exigir(limpo, [
      ...revogaTodos(PAPEIS_REVOGADOS, assinaturaDaRpcPublica(nome)),
      concedeExecute(assinaturaDaRpcPublica(nome), "service_role"),
    ]);
  });

  it.each(ASSINATURAS_DAS_PRIVADAS)("%s: REVOKE ALL e nenhum GRANT", (assinatura) => {
    exigir(limpo, revogaTodos(PAPEIS_REVOGADOS, assinatura));
    proibir(limpo, [new RegExp(`grant execute on function public\\.${assinatura}`, "i")]);
  });

  it.each([
    "app_assert_business_write_allowed\\(uuid, text\\)",
    "app_maintenance_operation_begin_internal\\(text\\)",
  ])("%s mantém a ACL do contrato (revoga tudo, sem GRANT)", (assinatura) => {
    exigir(limpo, revogaTodos(PAPEIS_REVOGADOS, assinatura));
    proibir(limpo, [new RegExp(`grant execute on function public\\.${assinatura.split("\\(")[0]}`, "i")]);
  });

  it("app_checkout_begin mantém EXECUTE para authenticated e revoga os demais papéis", () => {
    const assinatura = "app_checkout_begin\\(bigint, text\\[\\]\\)";
    exigir(limpo, [
      ...revogaTodos(["public", "anon", "service_role"], assinatura),
      concedeExecute(assinatura, "authenticated"),
    ]);
  });

  it.each([...RPCS_PUBLICAS_NOVAS, ...FUNCOES_PRIVADAS_NOVAS, ...FUNCOES_SUBSTITUIDAS])(
    "%s: SECURITY DEFINER, search_path=public e dono postgres",
    (nome) => {
      exigir(funcaoDoArquivo(nome).cabeca, [/security definer/i, /set search_path\s*=\s*public/i]);
      exigir(limpo, [new RegExp(`alter function public\\.${nome}\\([^)]*\\) owner to postgres`, "i")]);
    },
  );
});

describe("migration 154: finish, cancel e commit não pegam a barreira", () => {
  it("não redefine finish_internal nem cancel_internal; as migrations 150 e 152 não conhecem a barreira", () => {
    proibir(limpo, [
      criaOuSubstituiFuncao("app_maintenance_operation_finish_internal"),
      criaOuSubstituiFuncao("app_maintenance_operation_cancel_internal"),
    ]);
    proibir(textoMigration150, [/app_maintenance_cutover_barrier_internal/i]);
    proibir(textoMigration152, [/app_maintenance_cutover_barrier_internal/i]);
  });
});

describe("migration 154: verificações que abortam a transação", () => {
  it("o precheck 154 vem antes da criação das funções", () => {
    exigirEmOrdem(sql, [
      ["precheck 154", /precheck 154/i],
      ["primeira função", /create function public\.app_maintenance_cutover_barrier_internal/i],
    ]);
  });

  it("o postcheck 154 vem antes do COMMIT", () => {
    exigirEmOrdem(sql, [
      ["postcheck 154", /postcheck 154/i],
      ["COMMIT", /^\s*commit\s*;/im],
    ]);
  });
});

describe("migration 154: fora do escopo", () => {
  it("não traz token nem segredo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });

  it("não cria funções além das 8 novas e das 3 substituídas", () => {
    const todasAsFuncoes = [...funcoesCriadas(limpo), ...funcoesCriadas(limpo, { substituivel: true })];
    expect(new Set(todasAsFuncoes)).toEqual(
      new Set([...RPCS_PUBLICAS_NOVAS, ...FUNCOES_PRIVADAS_NOVAS, ...FUNCOES_SUBSTITUIDAS]),
    );
  });
});
