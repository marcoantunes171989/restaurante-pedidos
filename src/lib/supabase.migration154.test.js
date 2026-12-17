import { describe, expect, it } from "vitest";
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

// Sentinela estrutural da migration 154 (fence, drain e quiescência):
// a barreira advisory de cutover, o begin shared-first, as quatro arestas
// FENCING..RELEASING via núcleo da 153, a contagem de drenagem e a ACL
// service_role das 5 RPCs novas.
const { bruto: sql, limpo } = lerMigracao("154_maintenance_fence_drain_quiescence.sql");
const migration140 = lerMigracao("140_maintenance_state.sql").bruto;
const migration142 = lerMigracao("142_maintenance_write_assert.sql").bruto;
const migration150 = lerMigracao("150_maintenance_operation_registry_core.sql").bruto;
const migration152 = lerMigracao("152_checkout_operation_registry_integration.sql").bruto;
const migration153 = lerMigracao("153_maintenance_release_orchestration_core.sql").bruto;

const EVENTOS_17 = [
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

const RPCS_NOVAS = [
  "app_maintenance_orchestration_fence",
  "app_maintenance_orchestration_drain_start",
  "app_maintenance_orchestration_quiesce",
  "app_maintenance_orchestration_quiescence_probe",
  "app_maintenance_orchestration_release_start",
];
const PRIVADAS_NOVAS = [
  "app_maintenance_cutover_barrier_internal",
  "app_maintenance_drain_in_flight_count_internal",
  "app_maintenance_operation_expire_internal",
];
const SUBSTITUIDAS = [
  "app_assert_business_write_allowed",
  "app_maintenance_operation_begin_internal",
  "app_checkout_begin",
];
const FUTURAS_B14_B19 = [
  "app_maintenance_orchestration_notice",
  "app_maintenance_orchestration_notice_tick",
  "app_maintenance_orchestration_smoke",
  "app_maintenance_orchestration_recover",
  "app_maintenance_orchestration_success",
  "app_maintenance_orchestration_abort",
  "app_maintenance_orchestration_reopen",
  "app_maintenance_orchestration_rehearsal",
  "app_maintenance_orchestration_readiness",
];

const NUCLEO = "app_maintenance_orchestration_transition_internal";
const ASSINATURA_PUBLICA = "integer, uuid, text, text, jsonb";
const ASSINATURAS_PRIVADAS = [
  "app_maintenance_cutover_barrier_internal\\(boolean\\)",
  "app_maintenance_drain_in_flight_count_internal\\(\\)",
  "app_maintenance_operation_expire_internal\\(\\)",
];

const parte = (nome) => extrairFuncao(limpo, nome, { substituivel: true });
const corpoDe = (nome) => parte(nome).corpo;
const barreira = corpoDe("app_maintenance_cutover_barrier_internal");
const contagem = corpoDe("app_maintenance_drain_in_flight_count_internal");
const expiracao = corpoDe("app_maintenance_operation_expire_internal");
const assertEscrita = corpoDe("app_assert_business_write_allowed");
const beginInterno = corpoDe("app_maintenance_operation_begin_internal");
const checkoutBegin = corpoDe("app_checkout_begin");
const fence = corpoDe("app_maintenance_orchestration_fence");
const drainStart = corpoDe("app_maintenance_orchestration_drain_start");
const quiesce = corpoDe("app_maintenance_orchestration_quiesce");
const sonda = corpoDe("app_maintenance_orchestration_quiescence_probe");
const releaseStart = corpoDe("app_maintenance_orchestration_release_start");
const wrappersB13 = { fence, drainStart, quiesce, sonda, releaseStart };

const chamaNucleo = new RegExp(NUCLEO, "i");
const performNucleo = new RegExp(`perform\\s+public\\.${NUCLEO}`, "i");
const BARREIRA_EXCLUSIVA = /app_maintenance_cutover_barrier_internal\(\s*true\s*\)/i;
const BARREIRA_COMPARTILHADA = /app_maintenance_cutover_barrier_internal\(\s*false\s*\)/i;
const EPOCA_MAIS_UM = /epoch\s*=\s*epoch\s*\+\s*1/i;
const VERSAO_MAIS_UM = /version\s*=\s*version\s*\+\s*1/i;
const EXPIRA = /app_maintenance_operation_expire_internal/i;
const CONTA = /app_maintenance_drain_in_flight_count_internal/i;
const DRENADA = /insert\s+into\s+public\.app_maintenance_events[\s\S]*?'OPERATION_DRAINED'/i;
const EPOCAS_N_MENOS_1_E_N = /maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i;
const UPDATE_ESTADO = /update\s+public\.app_maintenance_state/i;
const UPDATE_RELEASE = /update\s+public\.app_release_runs/i;

const REPLACE_OU_CREATE = (nome) =>
  new RegExp(`create(?:\\s+or\\s+replace)?\\s+function\\s+public\\.${nome}`, "i");

describe("migration 154 — existência e transação", () => {
  it("o arquivo 154 existe, é legível e é único", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(154)).toEqual(["154_maintenance_fence_drain_quiescence.sql"]);
  });

  it("tem exatamente 1 BEGIN e 1 COMMIT, nenhum ROLLBACK, e termina no COMMIT", () => {
    expect(contarControleTransacao(limpo)).toEqual({ begin: 1, commit: 1, rollback: 0 });
    exigir(sql, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    expect(terminaEmCommit(limpo)).toBe(true);
  });

  it.each(Array.from({ length: 14 }, (_, i) => 140 + i))(
    "a migration %i continua com exatamente 1 arquivo",
    (numero) => {
      expect(arquivosDaMigracao(numero)).toHaveLength(1);
    },
  );

  it("as migrations anteriores seguem com as definições originais (e a 153 ainda não conhece a barreira)", () => {
    exigir(migration142, [/create function public\.app_assert_business_write_allowed/i]);
    exigir(migration150, [/create function public\.app_maintenance_operation_begin_internal/i]);
    exigir(migration152, [/create function public\.app_checkout_begin/i]);
    exigir(migration153, [/create function public\.app_maintenance_orchestration_transition_internal/i]);
    proibir(migration153, [/app_maintenance_cutover_barrier_internal/i]);
  });
});

describe("migration 154 — nenhuma mudança estrutural", () => {
  it.each([
    ["CREATE TABLE", [/create\s+table/i]],
    ["DROP TABLE", [/drop\s+table/i]],
    ["ALTER/ADD/DROP COLUMN", [/add\s+column/i, /drop\s+column/i, /alter\s+table/i]],
    ["índice", [/create\s+(unique\s+)?index/i, /drop\s+index/i]],
    ["constraint", [/add\s+constraint/i, /drop\s+constraint/i]],
    ["policy", [/create\s+policy/i, /drop\s+policy/i, /alter\s+policy/i]],
    ["ACL de tabela", [/revoke\s+\w+\s+on\s+table/i, /grant\s+\w+\s+on\s+table/i]],
  ])("nenhum %s", (_, padroes) => {
    proibir(limpo, padroes);
  });

  it("o CHECK de 17 eventos não é alterado e a constante de conferência traz os 17", () => {
    proibir(limpo, [
      /drop constraint app_maintenance_events_event_type_check/i,
      /add constraint app_maintenance_events_event_type_check/i,
    ]);
    expect(EVENTOS_17).toHaveLength(17);
    const constante = limpo.match(/v_event_type_condef constant text :=\s*'([^']*(?:''[^']*)*)'/i);
    expect(constante, "constante do CHECK de 17 valores não encontrada").toBeTruthy();
    exigir(constante[1], EVENTOS_17);
    exigir(migration140, [/constraint app_maintenance_events_event_type_check/i]);
  });

  it("não escreve em app_release_runs", () => {
    proibir(limpo, [UPDATE_RELEASE, /insert\s+into\s+public\.app_release_runs/i, /alter\s+table\s+public\.app_release_runs/i]);
  });
});

describe("migration 154 — topologia de funções", () => {
  const criadasNuas = funcoesCriadas(limpo);
  const substituidas = funcoesCriadas(limpo, { substituivel: true });

  it("cria as 5 RPCs públicas novas, nesta ordem", () => {
    expect(criadasNuas.filter((nome) => RPCS_NOVAS.includes(nome))).toEqual(RPCS_NOVAS);
  });

  it("cria os 3 helpers privados novos", () => {
    const privadas = criadasNuas.filter((nome) => PRIVADAS_NOVAS.includes(nome));
    expect(privadas).toHaveLength(3);
    expect(new Set(privadas)).toEqual(new Set(PRIVADAS_NOVAS));
  });

  it("faz exatamente 3 CREATE OR REPLACE, nas funções já existentes", () => {
    expect(substituidas).toEqual(SUBSTITUIDAS);
  });

  it("não cria RPC genérica (advance, next, set_state, transition) nem p_to_phase", () => {
    const todas = [...criadasNuas, ...substituidas];
    for (const proibido of ["advance", "next", "set_state"]) {
      expect(todas.some((nome) => nome.toLowerCase().includes(proibido))).toBe(false);
    }
    expect(todas).not.toContain("app_maintenance_orchestration_transition");
    for (const nome of RPCS_NOVAS) {
      proibir(parte(nome).parametros, [/p_to_phase/i]);
    }
  });

  it.each(FUTURAS_B14_B19)("não cria %s (fica para B14 a B19)", (nome) => {
    expect([...criadasNuas, ...substituidas]).not.toContain(nome);
    proibir(limpo, [new RegExp(`function\\s+public\\.${nome}\\s*\\(`, "i")]);
  });
});

describe("migration 154 — barreira de cutover", () => {
  it("usa a chave advisory fixa (154, 1), sem chave controlada pelo chamador", () => {
    exigir(barreira, [
      /pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i,
      /pg_advisory_xact_lock_shared\(\s*154\s*,\s*1\s*\)/i,
    ]);
    proibir(barreira, [/pg_advisory_lock\s*\(/i, /pg_advisory_unlock/i, /pg_advisory_xact_lock\(\s*p_/i]);
    exigir(parte("app_maintenance_cutover_barrier_internal").parametros, [/p_exclusive\s+boolean/i]);
  });

  it("exclusive pega o lock exclusivo e shared pega o lock_shared", () => {
    exigirEmOrdem(barreira, [
      ["ramo exclusive", /p_exclusive is true/i],
      ["lock exclusivo", /pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i],
    ]);
    exigirEmOrdem(barreira, [
      ["ramo shared", /p_exclusive is false/i],
      ["lock compartilhado", /pg_advisory_xact_lock_shared\(\s*154\s*,\s*1\s*\)/i],
    ]);
  });
});

describe("migration 154 — begin_internal shared-first", () => {
  it("pega a barreira compartilhada antes do assert, da época e do INSERT", () => {
    exigirEmOrdem(beginInterno, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["assert", /app_assert_business_write_allowed/i],
      ["época", /select\s+s\.epoch\s+into\s+v_epoch/i],
      ["insert da operação", /insert\s+into\s+public\.app_maintenance_operations/i],
    ]);
  });

  it("não usa a barreira exclusiva nem captura MAINTENANCE_FENCE_ACTIVE", () => {
    proibir(beginInterno, [BARREIRA_EXCLUSIVA, /exception\s+when/i, /MAINTENANCE_FENCE_ACTIVE/i]);
  });

  it("preserva a assinatura (text) returns uuid", () => {
    const { cabeca, parametros } = parte("app_maintenance_operation_begin_internal");
    exigir(cabeca, [/returns uuid/i]);
    exigir(parametros, [/p_operation_type\s+text/i]);
  });
});

describe("migration 154 — assert sem grandfather para begin nulo", () => {
  it("operation_id nulo não usa o grandfather por transaction_timestamp", () => {
    proibir(assertEscrita, [/if\s+transaction_timestamp\(\)\s*<\s*v_fence_effective_at\s+then\s+return/i]);
    expect(assertEscrita.search(/p_operation_id is null[\s\S]{0,200}transaction_timestamp/i)).toBe(-1);
    exigir(assertEscrita, [/'NORMAL'/, /'NOTICE'/, /'CANCELED'/]);
  });

  it("operação existente mantém o grandfather", () => {
    exigir(assertEscrita, [
      /p_operation_id is not null/i,
      /v_op_status = 'IN_FLIGHT'/i,
      /v_op_expires_at > clock_timestamp\(\)/i,
      /v_op_type = p_expected_operation_type/i,
      /v_op_epoch = v_epoch - 1/i,
      /v_op_started_at < v_fence_effective_at/i,
    ]);
  });

  it("preserva a assinatura (uuid, text) returns void com defaults", () => {
    const { cabeca } = parte("app_assert_business_write_allowed");
    exigir(cabeca, [
      /p_operation_id uuid default null/i,
      /p_expected_operation_type text default null/i,
      /returns void/i,
    ]);
  });
});

describe("migration 154 — checkout com barreira antes de tab_pedidos", () => {
  it("pega a barreira shared antes de pedidos, operações e begin_internal", () => {
    exigirEmOrdem(checkoutBegin, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["tab_pedidos", /from\s+public\.tab_pedidos/i],
      ["operações", /from\s+public\.app_maintenance_operations/i],
      ["begin_internal", /app_maintenance_operation_begin_internal/i],
    ]);
  });

  it.each(["app_checkout_commit", "app_checkout_fail", "app_checkout_cancel"])(
    "não redefine %s",
    (nome) => {
      proibir(limpo, [REPLACE_OU_CREATE(nome)]);
    },
  );
});

describe("migration 154 — fence: barreira exclusiva e época", () => {
  it("pega a barreira exclusiva antes de ler o estado", () => {
    exigirEmOrdem(fence, [
      ["barreira exclusiva", BARREIRA_EXCLUSIVA],
      ["leitura do estado", /from\s+public\.app_maintenance_state/i],
    ]);
    proibir(fence, [BARREIRA_COMPARTILHADA]);
  });

  it("soma 1 à época uma única vez em toda a migration, sem tocar versão, fase nem binding", () => {
    expect(contar(limpo, EPOCA_MAIS_UM)).toBe(1);
    exigir(fence, [EPOCA_MAIS_UM, /fence_effective_at\s*=\s*clock_timestamp\(\)/i]);
    const auxiliar = updateDoEstado(fence, "fence");
    proibir(auxiliar, [VERSAO_MAIS_UM, /phase\s*=/i, /release_id\s*=/i, /target_sha\s*=/i]);
  });

  it("FENCE_STARTED sai do núcleo, depois do UPDATE da época, sem INSERT próprio", () => {
    exigirEmOrdem(fence, [
      ["época + 1", EPOCA_MAIS_UM],
      ["núcleo", chamaNucleo],
    ]);
    exigir(fence, [/'NOTICE'/, /'FENCING'/, /'FENCE_STARTED'/]);
    proibir(fence, [/insert\s+into\s+public\.app_maintenance_events/i]);
  });
});

describe("migration 154 — drain_start", () => {
  it("vai de FENCING a DRAINING pelo núcleo e grava drain_started_at sem mexer na versão", () => {
    exigir(drainStart, [BARREIRA_EXCLUSIVA, /'FENCING'/, /'DRAINING'/, /'DRAIN_STARTED'/, chamaNucleo]);
    exigirEmOrdem(drainStart, [
      ["núcleo", chamaNucleo],
      ["drain_started_at", /drain_started_at\s*=/i],
    ]);
    proibir(updateDoEstado(drainStart, "drain_start"), [VERSAO_MAIS_UM]);
    proibir(drainStart, [CONTA]);
  });
});

describe("migration 154 — contagem de drenagem e expiração", () => {
  it("a contagem olha só IN_FLIGHT das épocas N-1 e N", () => {
    exigir(contagem, [/o\.status\s*=\s*'IN_FLIGHT'/i, /o\.maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i]);
    proibir(contagem, [/'COMPLETED'/, /'FAILED'/, /'EXPIRED'/, /'CANCELED'/]);
  });

  it("a expiração pega só IN_FLIGHT vencida, travando em ordem de id", () => {
    exigir(expiracao, [
      /o\.status\s*=\s*'IN_FLIGHT'/i,
      /o\.expires_at\s*<=\s*clock_timestamp\(\)/i,
      EPOCAS_N_MENOS_1_E_N,
      /order by o\.id asc/i,
      /for update/i,
      /status\s*=\s*'EXPIRED'/i,
      /expired_at\s*=/i,
    ]);
  });

  it("OPERATION_EXPIRED é idempotente: 1 evento por linha atualizada, nenhum se 0 linhas", () => {
    exigir(expiracao, [
      /'OPERATION_EXPIRED'/,
      /'ticker'/,
      /jsonb_build_object\(\s*'operation_id'\s*,\s*v_id\s*\)/i,
      /v_row_count = 1/i,
      /maintenance_epoch[\s\S]*v_epoch/i,
    ]);
  });
});

describe("migration 154 — quiesce e OPERATION_DRAINED", () => {
  it("OPERATION_DRAINED ignora histórico anterior ao fence e operações EXPIRED", () => {
    exigir(quiesce, [
      /'OPERATION_DRAINED'/,
      /o\.status in \(\s*'COMPLETED'\s*,\s*'FAILED'\s*,\s*'CANCELED'\s*\)/i,
      /coalesce\(\s*o\.completed_at\s*,\s*o\.failed_at\s*,\s*o\.canceled_at\s*\)\s*>=\s*v_fence_effective_at/i,
      /o\.maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i,
      /metadata->>'operation_id'/i,
    ]);
    proibir(quiesce, [/o\.status in \([^)]*'EXPIRED'/i]);
  });

  it("segue expirar, contar zero, registrar DRAINED e só então chamar o núcleo", () => {
    exigirEmOrdem(quiesce, [
      ["expiração", EXPIRA],
      ["contagem", CONTA],
      ["contagem diferente de zero", /v_count is distinct from 0/i],
      ["OPERATION_DRAINED", DRENADA],
      ["núcleo", chamaNucleo],
    ]);
  });

  it("vai de DRAINING a QUIESCENT e atualiza quiet_since/quiescent_at sem mexer na versão", () => {
    exigir(quiesce, [/'DRAINING'/, /'QUIESCENT'/, /'QUIESCENCE_REACHED'/]);
    const auxiliar = updateDoEstado(quiesce, "quiesce");
    proibir(auxiliar, [VERSAO_MAIS_UM]);
    exigir(auxiliar, [/quiet_since/i, /quiescent_at/i]);
  });

  it("não varre OPERATION_DRAINED antes da contagem (corrida de terminalização)", () => {
    const posContagem = posicaoDe(quiesce, CONTA, "contagem");
    expect(posicaoDe(quiesce, DRENADA, "INSERT de OPERATION_DRAINED")).toBeGreaterThan(posContagem);
    const antesDaContagem = quiesce.slice(0, posContagem);
    proibir(antesDaContagem, [/'OPERATION_DRAINED'/, /insert\s+into\s+public\.app_maintenance_events/i]);
  });
});

describe("migration 154 — sonda de quiescência", () => {
  it("não altera fase, versão nem época", () => {
    proibir(sonda, [UPDATE_ESTADO, chamaNucleo, VERSAO_MAIS_UM, /phase\s*=/i, EPOCA_MAIS_UM]);
    exigir(sonda, [/'QUIESCENT'/, /'QUIESCENCE_PROBE_PASSED'/, /'probe'/]);
  });

  it("é idempotente: consulta o evento, retorna e só depois insere", () => {
    exigirEmOrdem(sonda, [
      ["evento já existente", /event_type = 'QUIESCENCE_PROBE_PASSED'/i],
      ["retorno antecipado", /then\s+return/i],
      ["insert do evento", /insert\s+into\s+public\.app_maintenance_events/i],
    ]);
  });
});

describe("migration 154 — release_start", () => {
  it("exige contagem zero e a sonda antes de chamar o núcleo", () => {
    exigirEmOrdem(releaseStart, [
      ["contagem", CONTA],
      ["sonda", /'QUIESCENCE_PROBE_PASSED'/],
      ["núcleo", chamaNucleo],
    ]);
    exigir(releaseStart, [/v_count is distinct from 0/i]);
  });

  it("aceita só release ativa com o mesmo target_sha e faz QUIESCENT para RELEASING", () => {
    exigir(releaseStart, [
      ...["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"].map(
        (status) => new RegExp(`'${status}'`),
      ),
      /v_release_target_sha is distinct from v_target_sha/i,
      /'QUIESCENT'/,
      /'RELEASING'/,
      /'RELEASE_STARTED'/,
    ]);
  });

  it("lê a release com FOR UPDATE e não faz UPDATE nela (nem em nenhum outro lugar)", () => {
    exigir(releaseStart, [/from\s+public\.app_release_runs/i, /for update/i]);
    proibir(releaseStart, [UPDATE_RELEASE]);
    proibir(limpo, [UPDATE_RELEASE]);
  });
});

describe("migration 154 — as 4 arestas passam pelo núcleo da 153", () => {
  it("fence, drain_start, quiesce e release_start chamam o núcleo com as fases e o evento certos", () => {
    for (const corpo of [fence, drainStart, quiesce, releaseStart]) {
      exigir(corpo, [performNucleo]);
    }
    exigir(fence, [/'NOTICE'[\s\S]*'FENCING'[\s\S]*'FENCE_STARTED'/i]);
    exigir(drainStart, [/'FENCING'[\s\S]*'DRAINING'[\s\S]*'DRAIN_STARTED'/i]);
    exigir(quiesce, [/'DRAINING'[\s\S]*'QUIESCENT'[\s\S]*'QUIESCENCE_REACHED'/i]);
    exigir(releaseStart, [/'QUIESCENT'[\s\S]*'RELEASING'[\s\S]*'RELEASE_STARTED'/i]);
  });

  it("não cria aresta nova nem redefine o núcleo, e a matriz da 153 segue com as 4 arestas", () => {
    proibir(limpo, [/from \(values/i, REPLACE_OU_CREATE(NUCLEO)]);
    exigir(migration153, [
      /\('NOTICE',\s*'FENCING'\)/i,
      /\('FENCING',\s*'DRAINING'\)/i,
      /\('DRAINING',\s*'QUIESCENT'\)/i,
      /\('QUIESCENT',\s*'RELEASING'\)/i,
    ]);
  });

  it.each(Object.keys(wrappersB13))("%s não altera o binding da release", (chave) => {
    proibir(wrappersB13[chave], [
      /release_id\s*=\s*p_/i,
      /target_sha\s*=\s*p_/i,
      /release_id\s*=\s*null/i,
      /target_sha\s*=\s*null/i,
    ]);
  });
});

describe("migration 154 — ACL e SECURITY DEFINER", () => {
  const assinaturaPublica = (nome) => `${nome}\\(${ASSINATURA_PUBLICA}\\)`;

  it.each(RPCS_NOVAS)("%s: REVOKE ALL e EXECUTE só para service_role", (nome) => {
    exigir(limpo, [
      ...revogaTodos(PAPEIS_REVOGADOS, assinaturaPublica(nome)),
      concedeExecute(assinaturaPublica(nome), "service_role"),
    ]);
  });

  it.each(ASSINATURAS_PRIVADAS)("%s: REVOKE ALL e nenhum GRANT", (assinatura) => {
    exigir(limpo, revogaTodos(PAPEIS_REVOGADOS, assinatura));
    proibir(limpo, [new RegExp(`grant execute on function public\\.${assinatura}`, "i")]);
  });

  it.each([
    "app_assert_business_write_allowed\\(uuid, text\\)",
    "app_maintenance_operation_begin_internal\\(text\\)",
  ])("%s mantém a ACL contratual (revoga tudo, sem GRANT)", (assinatura) => {
    exigir(limpo, revogaTodos(PAPEIS_REVOGADOS, assinatura));
    proibir(limpo, [new RegExp(`grant execute on function public\\.${assinatura.split("\\(")[0]}`, "i")]);
  });

  it("app_checkout_begin mantém EXECUTE para authenticated e revoga os demais", () => {
    const assinatura = "app_checkout_begin\\(bigint, text\\[\\]\\)";
    exigir(limpo, [
      ...revogaTodos(["public", "anon", "service_role"], assinatura),
      concedeExecute(assinatura, "authenticated"),
    ]);
  });

  it.each([...RPCS_NOVAS, ...PRIVADAS_NOVAS, ...SUBSTITUIDAS])(
    "%s: SECURITY DEFINER, search_path=public e dono postgres",
    (nome) => {
      exigir(parte(nome).cabeca, [/security definer/i, /set search_path\s*=\s*public/i]);
      exigir(limpo, [new RegExp(`alter function public\\.${nome}\\([^)]*\\) owner to postgres`, "i")]);
    },
  );
});

describe("migration 154 — finish, cancel e commit não pegam a barreira", () => {
  it("não redefine finish_internal nem cancel_internal, e 150 e 152 não conhecem a barreira", () => {
    proibir(limpo, [
      REPLACE_OU_CREATE("app_maintenance_operation_finish_internal"),
      REPLACE_OU_CREATE("app_maintenance_operation_cancel_internal"),
    ]);
    proibir(migration150, [/app_maintenance_cutover_barrier_internal/i]);
    proibir(migration152, [/app_maintenance_cutover_barrier_internal/i]);
  });
});

describe("migration 154 — precheck e postcheck fail-closed", () => {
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

describe("migration 154 — proibições de escopo", () => {
  it("não contém token nem segredo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });

  it("não cria funções fora das 8 novas e 3 substituídas", () => {
    const todas = [...funcoesCriadas(limpo), ...funcoesCriadas(limpo, { substituivel: true })];
    expect(new Set(todas)).toEqual(new Set([...RPCS_NOVAS, ...PRIVADAS_NOVAS, ...SUBSTITUIDAS]));
  });
});
