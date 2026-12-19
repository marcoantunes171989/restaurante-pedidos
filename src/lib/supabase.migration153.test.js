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
  donoPostgres,
  extrairFuncao,
  funcoesCriadas,
  revogaTodos,
  updateDoEstado,
} from "./testeFuncoesSql.js";

// Sentinela estrutural da migration 153 (núcleo da orquestração de manutenção):
// o contrato de event_type (16 para 17 valores), as 16 arestas da máquina de
// estados, o binding obrigatório com a release, o guard por trigger e a ACL
// service_role dos três wrappers públicos.
const { bruto: sql, limpo } = lerMigracao("153_maintenance_release_orchestration_core.sql");
const migration138 = lerMigracao("138_release_control_plane.sql").bruto;
const migration140 = lerMigracao("140_maintenance_state.sql").bruto;

const EVENTOS_ANTIGOS = [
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
];
const EVENTO_NOVO = "ORCHESTRATION_STARTED";

// As 16 arestas estruturais, no formato "DE->PARA".
const ARESTAS = [
  "NORMAL->NOTICE",
  "NOTICE->FENCING",
  "FENCING->DRAINING",
  "DRAINING->QUIESCENT",
  "QUIESCENT->RELEASING",
  "RELEASING->SMOKE",
  "SMOKE->NORMAL",
  "SMOKE->RECOVERING",
  "RECOVERING->FAILED",
  "RELEASING->ABORTING",
  "ABORTING->FAILED",
  "FENCING->FAILED",
  "DRAINING->FAILED",
  "NORMAL->CANCELED",
  "NOTICE->CANCELED",
  "QUIESCENT->FAILED",
];

const STATUS_ATIVOS = ["REQUESTED", "SCHEDULED", "WAITING", "VALIDATING", "DISPATCHED", "RUNNING"];

const FN = {
  transicao: "app_maintenance_orchestration_transition_internal",
  guard: "app_maintenance_orchestration_binding_guard",
  start: "app_maintenance_orchestration_start",
  cancel: "app_maintenance_orchestration_cancel",
  fail: "app_maintenance_orchestration_fail",
};

const TIPOS_TRANSICAO = "text, integer, text, uuid, text, uuid, text, text, text, text, text, jsonb";
// Assinatura anterior da função de transição (com o parâmetro boolean extra).
const TIPOS_TRANSICAO_ANTIGOS =
  "text, integer, text, uuid, text, boolean, uuid, text, text, text, text, text, jsonb";

// Assinaturas (em regex) usadas por REVOKE, GRANT e OWNER.
const ASSINATURAS = {
  transicao: `${FN.transicao}\\(${TIPOS_TRANSICAO}\\)`,
  guard: `${FN.guard}\\(\\)`,
  start: `${FN.start}\\(uuid, text, uuid, text, text, jsonb\\)`,
  cancel: `${FN.cancel}\\(text, integer, uuid, text, text, jsonb\\)`,
  fail: `${FN.fail}\\(text, integer, uuid, text, text, jsonb\\)`,
};
const PRIVADAS = [ASSINATURAS.transicao, ASSINATURAS.guard];
const PUBLICAS = [ASSINATURAS.start, ASSINATURAS.cancel, ASSINATURAS.fail];

const nucleo = extrairFuncao(limpo, FN.transicao);
const guard = extrairFuncao(limpo, FN.guard).corpo;
const start = extrairFuncao(limpo, FN.start).corpo;
const cancel = extrairFuncao(limpo, FN.cancel).corpo;
const fail = extrairFuncao(limpo, FN.fail).corpo;
const transicao = nucleo.corpo;

// Trechos e posições do núcleo que vários testes consultam.
const VERSION_CONFLICT = /VERSION_CONFLICT/i;
const BINDING_AUSENTE = /v_release_id is null or v_target_sha is null/i;
const BINDING_RAISE = /Active orchestration binding required/i;
const TABELA_DE_ARESTAS = /from \(values/i;
const UPDATE_ESTADO = /update\s+public\.app_maintenance_state/i;
const antesDoUpdate = transicao.slice(0, transicao.search(UPDATE_ESTADO));

const CANCEL_ORIGENS = /p_expected_phase not in \('NORMAL', 'NOTICE'\)/i;
const FAIL_ORIGENS = /p_expected_phase not in \('FENCING', 'DRAINING', 'QUIESCENT'\)/i;

const aresta = ([de, para]) => new RegExp(`\\('${de}',\\s*'${para}'\\)`, "i");
const arestasDoNucleo = [...transicao.matchAll(/\('([A-Z]+)',\s*'([A-Z]+)'\)/g)].map(
  (par) => `${par[1]}->${par[2]}`,
);
const arestasComoPares = (lista) => lista.map((item) => item.split("->"));

function argumentosDoPerform(corpo, rotulo) {
  const achou = corpo.match(
    new RegExp(`perform\\s+public\\.${FN.transicao}\\s*\\(([\\s\\S]*?)\\)\\s*;`, "i"),
  );
  expect(achou, `perform de ${FN.transicao} não encontrado em ${rotulo}`).toBeTruthy();
  return achou[1];
}

describe("migration 153 — existência e transação", () => {
  it("o arquivo 153 existe, é legível e é único", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(153)).toEqual(["153_maintenance_release_orchestration_core.sql"]);
  });

  it("é transacional, sem ROLLBACK, e termina no COMMIT", () => {
    exigir(sql, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    expect(contarControleTransacao(limpo).rollback).toBe(0);
    expect(terminaEmCommit(limpo)).toBe(true);
  });

  it("não toca a 140: contrato antigo de 16 valores intacto e sem o evento novo", () => {
    exigir(migration140, [
      /create table public\.app_maintenance_state/i,
      /constraint app_maintenance_events_event_type_check/i,
      ...EVENTOS_ANTIGOS.map((tipo) => `'${tipo}'`),
    ]);
    proibir(migration140, [EVENTO_NOVO]);
    expect(arquivosDaMigracao(140)).toEqual(["140_maintenance_state.sql"]);
  });

  it("não toca a 138", () => {
    exigir(migration138, [/create table public\.app_release_runs/i]);
    expect(arquivosDaMigracao(138)).toEqual(["138_release_control_plane.sql"]);
  });

  it.each(Array.from({ length: 13 }, (_, i) => 140 + i))(
    "a migration %i continua com exatamente 1 arquivo",
    (numero) => {
      expect(arquivosDaMigracao(numero)).toHaveLength(1);
    },
  );
});

describe("migration 153 — precheck fail-closed do contrato de event_type", () => {
  it("o precheck 153 vem antes do DROP CONSTRAINT", () => {
    exigirEmOrdem(sql, [
      ["precheck 153", /precheck 153/i],
      ["drop da constraint", /drop constraint app_maintenance_events_event_type_check/i],
    ]);
  });

  it("confere a existência das três tabelas de que depende", () => {
    exigir(limpo, [
      /app_maintenance_state não existe/i,
      /app_maintenance_events não existe/i,
      /app_release_runs não existe/i,
    ]);
  });

  it("prova que a constraint é CHECK e que o evento novo ainda não é permitido", () => {
    exigir(limpo, [
      /deveria ser CHECK constraint/i,
      /ORCHESTRATION_STARTED já é permitido/i,
      /position\('ORCHESTRATION_STARTED' in v_condef\)/i,
    ]);
  });

  it("compara o contrato antigo (16 valores) por igualdade textual exata", () => {
    exigir(limpo, [/divergente do contrato canônico de 16 valores/i]);
    const constante = limpo.match(
      /v_old_event_type_condef constant text :=\s*\n?\s*'([^']*(?:''[^']*)*)'/i,
    );
    expect(constante, "constante v_old_event_type_condef não encontrada").toBeTruthy();
    exigir(constante[1], EVENTOS_ANTIGOS);
    proibir(constante[1], [EVENTO_NOVO]);
  });

  it("bloqueia colisão de nome das 5 funções e do trigger antes de criá-los", () => {
    exigir(limpo, [
      /colisão — alguma das funções do orchestration core já existe/i,
      /proname in \(\s*'app_maintenance_orchestration_transition_internal',\s*'app_maintenance_orchestration_binding_guard',\s*'app_maintenance_orchestration_start',\s*'app_maintenance_orchestration_cancel',\s*'app_maintenance_orchestration_fail'\s*\)/i,
      /colisão — trigger app_maintenance_orchestration_binding_guard_trg já existe/i,
    ]);
  });
});

describe("migration 153 — contrato de event_type (16 para 17, monotônico)", () => {
  it("faz exatamente 1 DROP e 1 ADD do CHECK de event_type", () => {
    expect(contar(limpo, /drop constraint app_maintenance_events_event_type_check/i)).toBe(1);
    expect(contar(limpo, /add constraint app_maintenance_events_event_type_check/i)).toBe(1);
  });

  it("o novo CHECK é os 16 antigos mais ORCHESTRATION_STARTED, sem remover nem criar um 18º", () => {
    const bloco = limpo.match(
      /add constraint app_maintenance_events_event_type_check\s*check\s*\(event_type in\s*\(([\s\S]*?)\)\)/i,
    );
    expect(bloco, "bloco do novo CHECK não encontrado").toBeTruthy();
    const valores = [...bloco[1].matchAll(/'([A-Z_]+)'/g)].map((par) => par[1]);
    expect(valores).toHaveLength(17);
    expect(new Set(valores)).toEqual(new Set([...EVENTOS_ANTIGOS, EVENTO_NOVO]));
    expect(valores.filter((valor) => valor === EVENTO_NOVO)).toHaveLength(1);
  });

  it("a única alteração de constraint é nesta migration (sem CREATE OR REPLACE de constraint)", () => {
    proibir(limpo, [/create\s+or\s+replace.*constraint/i]);
    proibir(migration140, [EVENTO_NOVO]);
  });

  it("não ajusta linhas históricas de app_maintenance_events antes de criar as funções", () => {
    const antesDasFuncoes = limpo.slice(0, limpo.search(new RegExp(`create function public\\.${FN.transicao}`, "i")));
    proibir(antesDasFuncoes, [
      /update\s+public\.app_maintenance_events/i,
      /delete\s+from\s+public\.app_maintenance_events/i,
      /insert\s+into\s+public\.app_maintenance_events/i,
    ]);
  });
});

describe("migration 153 — qual evento cada função emite", () => {
  it("START insere exatamente 1 evento, ORCHESTRATION_STARTED", () => {
    expect(contar(start, /'ORCHESTRATION_STARTED'/)).toBe(1);
    expect(contar(start, /insert\s+into\s+public\.app_maintenance_events/i)).toBe(1);
    proibir(start, [/RELEASE_STARTED/i]);
  });

  it("ORCHESTRATION_STARTED não representa nenhuma outra fase", () => {
    proibir(cancel, [/ORCHESTRATION_STARTED/i]);
    proibir(fail, [/ORCHESTRATION_STARTED/i]);
    proibir(transicao, [/'ORCHESTRATION_STARTED'/]);
  });

  it("RELEASE_STARTED fica reservado a QUIESCENT para RELEASING (nenhuma função daqui o emite)", () => {
    for (const corpo of [start, cancel, fail, transicao]) {
      proibir(corpo, [/'RELEASE_STARTED'/]);
    }
  });

  it("CANCEL emite MAINTENANCE_CANCELED e FAIL emite MAINTENANCE_FAILED", () => {
    exigir(cancel, [/'MAINTENANCE_CANCELED'/]);
    exigir(fail, [/'MAINTENANCE_FAILED'/]);
  });
});

describe("migration 153 — topologia (2 privadas, 3 públicas, 1 trigger)", () => {
  const criadas = funcoesCriadas(limpo);

  it("cria exatamente as 5 funções esperadas", () => {
    expect(criadas).toHaveLength(5);
    expect(new Set(criadas)).toEqual(new Set(Object.values(FN)));
  });

  it("cria 1 trigger, BEFORE UPDATE FOR EACH ROW em app_maintenance_state", () => {
    expect(contar(limpo, /create trigger/i)).toBe(1);
    exigir(limpo, [
      /create trigger app_maintenance_orchestration_binding_guard_trg\s*before update on public\.app_maintenance_state\s*for each row/i,
    ]);
  });

  it("não cria start_internal, cancel_internal nem fail_internal", () => {
    proibir(limpo, [
      /app_maintenance_orchestration_start_internal/i,
      /app_maintenance_orchestration_cancel_internal/i,
      /app_maintenance_orchestration_fail_internal/i,
    ]);
  });

  it("não cria RPC pública genérica (advance, next, set_state, transition)", () => {
    for (const proibido of ["advance", "next", "set_state"]) {
      expect(criadas.some((nome) => nome.toLowerCase().includes(proibido))).toBe(false);
    }
    expect(criadas).not.toContain("app_maintenance_orchestration_transition");
  });

  it("não cria tabela, coluna, índice nem policy", () => {
    proibir(limpo, [
      /create\s+table/i,
      /add\s+column/i,
      /drop\s+column/i,
      /create\s+(unique\s+)?index/i,
      /create\s+policy/i,
    ]);
  });
});

describe("migration 153 — matriz das 16 arestas", () => {
  it("o núcleo lista exatamente as 16 arestas esperadas, sem self-edge", () => {
    expect(ARESTAS).toHaveLength(16);
    expect(arestasDoNucleo).toHaveLength(16);
    expect(new Set(arestasDoNucleo)).toEqual(new Set(ARESTAS));
    for (const [de, para] of arestasComoPares(ARESTAS)) {
      expect(de).not.toBe(para);
    }
  });

  it.each(["FAILED", "CANCELED"])("%s é terminal (nenhuma aresta de saída)", (fase) => {
    expect(arestasDoNucleo.filter((item) => item.startsWith(`${fase}->`))).toEqual([]);
  });

  it("QUIESCENT sai para FAILED e para RELEASING", () => {
    exigir(transicao, [aresta(["QUIESCENT", "FAILED"]), aresta(["QUIESCENT", "RELEASING"])]);
  });

  it("NORMAL para NORMAL (START) fica fora da matriz e START não chama o núcleo", () => {
    proibir(transicao, [aresta(["NORMAL", "NORMAL"])]);
    proibir(start, [new RegExp(FN.transicao, "i")]);
  });

  it.each([
    ["CANCEL", cancel],
    ["FAIL", fail],
  ])("%s delega ao núcleo privado", (_, corpo) => {
    exigir(corpo, [new RegExp(`perform\\s+public\\.${FN.transicao}`, "i")]);
  });
});

describe("migration 153 — binding ativo obrigatório nas transições", () => {
  it("o núcleo exige release_id e target_sha depois do CAS e antes do UPDATE", () => {
    exigirEmOrdem(transicao, [
      ["VERSION_CONFLICT", VERSION_CONFLICT],
      ["checagem do binding", BINDING_AUSENTE],
      ["mensagem do binding", BINDING_RAISE],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
    exigir(antesDoUpdate, [
      BINDING_AUSENTE,
      /'Active orchestration binding required\.'/,
      /detail = 'STATE_CONFLICT'/,
    ]);
  });

  it("o guard usa o estado travado (v_release_id, v_target_sha), nunca os parâmetros do chamador", () => {
    proibir(antesDoUpdate, [
      /p_release_id is null or p_target_sha is null/i,
      /p_release_id is not null and p_target_sha is not null/i,
    ]);
    exigir(transicao, [
      /select phase, version, epoch, release_id, target_sha\s+into v_phase, v_version, v_epoch, v_release_id, v_target_sha/i,
    ]);
  });

  it("NORMAL sem binding não vai para CANCELED: o cancel aceita NORMAL, mas o núcleo falha antes do UPDATE", () => {
    exigir(cancel, [CANCEL_ORIGENS, /'CANCELED'/]);
    proibir(cancel, [/v_release_id/i, /release_id is not null/i]);
    exigir(argumentosDoPerform(cancel, "cancel"), [/'CANCELED'/]);
    exigir(transicao, [aresta(["NORMAL", "CANCELED"])]);
    exigirEmOrdem(transicao, [
      ["mensagem do binding", BINDING_RAISE],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
  });

  it("NORMAL para CANCELED só avança com release_id e target_sha (mesmo guard)", () => {
    exigir(transicao, [aresta(["NORMAL", "CANCELED"])]);
    exigir(antesDoUpdate, [BINDING_AUSENTE, /detail = 'STATE_CONFLICT'/]);
  });

  it("NORMAL para NOTICE também exige binding (guard antes da tabela de arestas)", () => {
    exigir(transicao, [aresta(["NORMAL", "NOTICE"])]);
    exigirEmOrdem(transicao, [
      ["checagem do binding", BINDING_AUSENTE],
      ["tabela de arestas", TABELA_DE_ARESTAS],
    ]);
  });

  it("NOTICE para CANCELED passa pelo mesmo núcleo com binding", () => {
    exigir(transicao, [aresta(["NOTICE", "CANCELED"])]);
    exigir(cancel, [CANCEL_ORIGENS]);
    exigirEmOrdem(transicao, [
      ["mensagem do binding", BINDING_RAISE],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
  });

  it.each([
    ["FENCING, DRAINING e QUIESCENT", ["FENCING->DRAINING", "FENCING->FAILED", "DRAINING->QUIESCENT", "DRAINING->FAILED", "QUIESCENT->RELEASING", "QUIESCENT->FAILED"]],
    ["RELEASING, SMOKE, RECOVERING e ABORTING", ["RELEASING->SMOKE", "RELEASING->ABORTING", "SMOKE->NORMAL", "SMOKE->RECOVERING", "RECOVERING->FAILED", "ABORTING->FAILED"]],
  ])("as arestas de %s existem e passam pelo guard", (_, grupo) => {
    exigir(transicao, arestasComoPares(grupo).map(aresta));
    exigirEmOrdem(transicao, [
      ["checagem do binding", BINDING_AUSENTE],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
  });

  it("FAIL só aceita FENCING, DRAINING ou QUIESCENT como origem", () => {
    exigir(fail, [FAIL_ORIGENS]);
  });

  it("nenhuma das 16 arestas roda sem binding: um único guard, sem exceção por fase", () => {
    for (const item of ARESTAS) {
      expect(arestasDoNucleo).toContain(item);
    }
    expect(contar(transicao, BINDING_AUSENTE)).toBe(1);
    exigirEmOrdem(transicao, [
      ["VERSION_CONFLICT", VERSION_CONFLICT],
      ["checagem do binding", BINDING_AUSENTE],
      ["tabela de arestas", TABELA_DE_ARESTAS],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
    proibir(antesDoUpdate, [
      /if p_expected_phase\s*=\s*'NORMAL'[\s\S]*v_release_id is null or v_target_sha is null/i,
    ]);
  });

  it("START continua exigindo estado sem binding e não passa pelo guard estrutural", () => {
    proibir(start, [new RegExp(FN.transicao, "i"), BINDING_RAISE]);
    exigir(start, [
      /v_phase is distinct from 'NORMAL'/i,
      /v_release_id is not null or v_target_sha is not null/i,
      /ACTIVE_RELEASE_CONFLICT/,
    ]);
    proibir(transicao, [aresta(["NORMAL", "NORMAL"])]);
  });
});

describe("migration 153 — CAS fail-closed no núcleo", () => {
  it("STATE_CONFLICT vem antes de qualquer UPDATE", () => {
    exigirEmOrdem(transicao, [
      ["STATE_CONFLICT", /STATE_CONFLICT/i],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
  });

  it("VERSION_CONFLICT vem antes do UPDATE e do evento", () => {
    exigirEmOrdem(transicao, [
      ["VERSION_CONFLICT", VERSION_CONFLICT],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
    exigirEmOrdem(transicao, [
      ["VERSION_CONFLICT", VERSION_CONFLICT],
      ["INSERT do evento", /insert\s+into\s+public\.app_maintenance_events/i],
    ]);
  });

  it("trava app_maintenance_state antes de qualquer trava em app_release_runs", () => {
    exigirEmOrdem(transicao, [
      ["trava do estado", /from\s+public\.app_maintenance_state[\s\S]*?for update/i],
      ["trava da release", /from\s+public\.app_release_runs[\s\S]*?for update/i],
    ]);
  });

  it("nenhum corpo faz UPDATE em app_release_runs", () => {
    proibir(limpo, [/update\s+public\.app_release_runs/i]);
  });

  it.each([
    ["núcleo", transicao],
    ["START", start],
  ])("%s: 1 UPDATE do estado vem com 1 INSERT de evento e version + 1", (_, corpo) => {
    expect(contar(corpo, UPDATE_ESTADO)).toBe(1);
    expect(contar(corpo, /insert\s+into\s+public\.app_maintenance_events/i)).toBe(1);
    exigir(corpo, [/version\s*=\s*version\s*\+\s*1/i]);
  });
});

describe("migration 153 — START", () => {
  const TRAVA_ESTADO = /from\s+public\.app_maintenance_state[\s\S]*?for update/i;
  const TRAVA_RELEASE = /from\s+public\.app_release_runs[\s\S]*?for update/i;

  it("exige NORMAL e release_id/target_sha vazios, com ACTIVE_RELEASE_CONFLICT", () => {
    exigir(start, [
      /v_phase is distinct from 'NORMAL'/i,
      /v_release_id is not null or v_target_sha is not null/i,
      /ACTIVE_RELEASE_CONFLICT/,
    ]);
  });

  it("trava o estado primeiro e a release depois", () => {
    exigirEmOrdem(start, [
      ["trava do estado", TRAVA_ESTADO],
      ["trava da release", TRAVA_RELEASE],
    ]);
  });

  it("confere a existência da release (NOT_FOUND) antes de olhar status e alvo", () => {
    const aposTrava = start.slice(start.search(TRAVA_RELEASE));
    exigirEmOrdem(aposTrava, [
      ["NOT_FOUND", /NOT_FOUND/],
      ["checagem de status", /v_release_status not in/i],
    ]);
  });

  it.each(STATUS_ATIVOS)("aceita a release com status %s", (status) => {
    exigir(start, [`'${status}'`]);
  });

  it("valida o status contra a lista de ativos", () => {
    exigir(start, [/v_release_status not in/i]);
  });

  it("compara o target_sha da release e recusa com TARGET_MISMATCH", () => {
    exigir(start, [/v_release_target_sha is distinct from p_target_sha/i, /TARGET_MISMATCH/]);
  });

  it("não altera app_release_runs", () => {
    proibir(start, [/update\s+public\.app_release_runs/i]);
  });

  it("o UPDATE mantém NORMAL, grava release_id e target_sha reais e soma 1 à versão", () => {
    exigir(updateDoEstado(start, "START"), [
      /phase\s*=\s*'NORMAL'/i,
      /release_id\s*=\s*p_release_id/i,
      /target_sha\s*=\s*p_target_sha/i,
      /version\s*=\s*version\s*\+\s*1/i,
    ]);
  });
});

describe("migration 153 — CANCEL e FAIL", () => {
  it("CANCEL só parte de NORMAL ou NOTICE e o destino é fixo em CANCELED", () => {
    exigir(cancel, [CANCEL_ORIGENS, /'CANCELED'/]);
  });

  it("FAIL só parte de FENCING, DRAINING ou QUIESCENT e o destino é fixo em FAILED", () => {
    exigir(fail, [FAIL_ORIGENS, /'FAILED'/]);
  });

  it.each(["NORMAL", "NOTICE", "RELEASING", "SMOKE", "RECOVERING", "ABORTING", "FAILED", "CANCELED"])(
    "FAIL não aceita %s como origem",
    (fase) => {
      const permitidas = fail.match(/p_expected_phase not in \(([^)]*)\)/i)[1];
      expect(permitidas).not.toContain(`'${fase}'`);
    },
  );
});

describe("migration 153 — binding_guard (trigger)", () => {
  it("proíbe binding parcial (release_id NULL se e somente se target_sha NULL)", () => {
    exigir(guard, [/NEW\.release_id is null.*is distinct from.*NEW\.target_sha is null/i]);
  });

  it.each([
    ["initial bind: NORMAL para NORMAL", /OLD\.phase = 'NORMAL' and NEW\.phase = 'NORMAL'/i],
    ["success clear: SMOKE para NORMAL", /OLD\.phase = 'SMOKE' and NEW\.phase = 'NORMAL'/i],
    ["reopen clear: FAILED/CANCELED para NORMAL", /OLD\.phase in \('FAILED', 'CANCELED'\) and NEW\.phase = 'NORMAL'/i],
    ["reopen exige epoch maior", /NEW\.epoch > OLD\.epoch/i],
    ["demais casos: release_id idêntico", /NEW\.release_id is not distinct from OLD\.release_id/i],
    ["demais casos: target_sha idêntico", /NEW\.target_sha is not distinct from OLD\.target_sha/i],
  ])("permite %s", (_, padrao) => {
    exigir(guard, [padrao]);
  });

  it("não cria RPC de reopen (fica para o B17)", () => {
    proibir(limpo, [/app_maintenance_orchestration_reopen/i]);
  });
});

describe("migration 153 — limpeza determinística do binding (SMOKE para NORMAL)", () => {
  it("somente SMOKE -> NORMAL zera o vínculo, no mesmo UPDATE, com version + 1", () => {
    exigir(transicao, [/p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL'/i]);
    const bloco = transicao.match(
      /if p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL' then([\s\S]*?)else([\s\S]*?)end if;/i,
    );
    expect(bloco, "bloco determinístico SMOKE->NORMAL ausente no SQL").toBeTruthy();
    exigir(bloco[1], [/v_new_release_id\s*:=\s*null/i, /v_new_target_sha\s*:=\s*null/i]);
    exigir(bloco[2], [/v_new_release_id\s*:=\s*v_release_id/i, /v_new_target_sha\s*:=\s*v_target_sha/i]);
    exigir(updateDoEstado(transicao, "núcleo"), [
      /phase\s*=\s*p_to_phase/i,
      /release_id\s*=\s*v_new_release_id/i,
      /target_sha\s*=\s*v_new_target_sha/i,
      /version\s*=\s*version\s*\+\s*1/i,
    ]);
    exigirEmOrdem(transicao, [
      ["limpeza SMOKE->NORMAL", /p_expected_phase = 'SMOKE' and p_to_phase = 'NORMAL'/i],
      ["UPDATE do estado", UPDATE_ESTADO],
    ]);
  });

  it("p_clear_binding saiu da assinatura e da lógica (sem boolean controlado pelo chamador)", () => {
    proibir(nucleo.parametros, [/p_clear_binding/i, /\bboolean\b/i]);
    proibir(transicao, [/p_clear_binding/i, /if p_clear_binding/i]);
    proibir(limpo, [/p_clear_binding\s+boolean/i, TIPOS_TRANSICAO_ANTIGOS]);
    exigir(limpo, [TIPOS_TRANSICAO]);
    for (const argumentos of [argumentosDoPerform(cancel, "cancel"), argumentosDoPerform(fail, "fail")]) {
      proibir(argumentos, [/\bfalse\b/i, /\btrue\b/i]);
    }
  });

  it("nenhuma outra aresta zera o binding", () => {
    expect(contar(transicao, /v_new_release_id\s*:=\s*null/i)).toBe(1);
    expect(contar(transicao, /v_new_target_sha\s*:=\s*null/i)).toBe(1);
    proibir(transicao, [/coalesce\s*\(\s*p_release_id/i, /coalesce\s*\(\s*p_target_sha/i]);
    exigir(start, [/release_id\s*=\s*p_release_id/i]);
    proibir(start, [/release_id\s*=\s*null/i]);
    exigir(guard, [/OLD\.phase = 'SMOKE' and NEW\.phase = 'NORMAL'/i]);
  });
});

describe("migration 153 — ACL e privacidade", () => {
  it.each(PRIVADAS)("%s: REVOKE ALL de todos os papéis", (assinatura) => {
    exigir(limpo, revogaTodos(PAPEIS_REVOGADOS, assinatura));
  });

  it.each(PUBLICAS)("%s: REVOKE ALL e depois EXECUTE só para service_role", (assinatura) => {
    exigir(limpo, [...revogaTodos(PAPEIS_REVOGADOS, assinatura), concedeExecute(assinatura, "service_role")]);
  });

  it("nenhum EXECUTE concedido a anon ou authenticated, e são só 3 GRANTs", () => {
    const grants = limpo.match(/grant execute on function[^;]*;/gi) || [];
    expect(grants).toHaveLength(3);
    for (const grant of grants) {
      proibir(grant, [/\banon\b/i, /\bauthenticated\b/i]);
      exigir(grant, [/\bservice_role\b/i]);
    }
  });

  it.each([...PRIVADAS, ...PUBLICAS])("%s: dono é postgres", (assinatura) => {
    exigir(limpo, [donoPostgres(assinatura)]);
  });

  it.each(Object.values(FN))("%s: SECURITY DEFINER e search_path=public", (nome) => {
    exigir(extrairFuncao(limpo, nome).cabeca, [/security definer/i, /set search_path\s*=\s*public/i]);
  });

  it("service_role perde UPDATE em app_maintenance_state e mantém SELECT", () => {
    exigir(limpo, [/revoke update on table public\.app_maintenance_state from service_role/i]);
    proibir(limpo, [
      /revoke select on table public\.app_maintenance_state from service_role/i,
      /revoke all on table public\.app_maintenance_state/i,
    ]);
  });

  it("não mexe na ACL de nenhuma outra tabela", () => {
    const revokes = limpo.match(/revoke\s+\w+\s+on\s+table[^;]*;/gi) || [];
    expect(revokes).toHaveLength(1);
    exigir(revokes[0], [/app_maintenance_state/i]);
  });

  it("a assinatura real do núcleo (sem boolean) é a usada em REVOKE, OWNER e postcheck", () => {
    const tipos = [...nucleo.parametros.matchAll(/p_\w+\s+(\w+)/gi)].map((par) => par[1].toLowerCase());
    expect(tipos).toEqual(TIPOS_TRANSICAO.split(", "));
    proibir(nucleo.parametros, [/\bboolean\b/i]);
    exigir(limpo, [
      `${FN.transicao}(${TIPOS_TRANSICAO})`,
      new RegExp(`to_regprocedure\\(\\s*'public\\.${FN.transicao}\\(${TIPOS_TRANSICAO}\\)'`, "i"),
    ]);
    proibir(limpo, [TIPOS_TRANSICAO_ANTIGOS]);
  });

  it("as funções do orquestrador, na ordem, são só as 5 esperadas (nenhuma RPC pública a mais)", () => {
    const doOrquestrador = funcoesCriadas(limpo).filter((nome) =>
      nome.startsWith("app_maintenance_orchestration_"),
    );
    expect(doOrquestrador).toEqual(Object.values(FN));
  });
});

describe("migration 153 — postcheck fail-closed", () => {
  it("o postcheck 153 vem antes do COMMIT", () => {
    exigirEmOrdem(sql, [
      ["postcheck 153", /postcheck 153/i],
      ["COMMIT", /^\s*commit\s*;/im],
    ]);
  });

  it("valida o contrato novo de 17 valores por igualdade textual", () => {
    exigir(limpo, [
      /novo contrato de event_type divergente do superset de 17 valores esperado/i,
      /ORCHESTRATION_STARTED deveria ser permitido pelo novo CHECK/i,
    ]);
  });

  it("valida 2 privadas, 3 públicas e 1 trigger", () => {
    exigir(limpo, [
      /esperado exatamente 2 funções privadas/i,
      /esperado exatamente 3 RPCs públicas/i,
      /esperado exatamente 1 trigger de binding_guard/i,
    ]);
  });

  it("valida a ACL de service_role em app_maintenance_state (SELECT sim, UPDATE não)", () => {
    exigir(limpo, [
      /service_role deveria manter SELECT em app_maintenance_state/i,
      /service_role NÃO deveria mais ter UPDATE direto em app_maintenance_state/i,
    ]);
  });

  it("resolve o núcleo pela assinatura nova, sem boolean", () => {
    exigir(limpo, [
      new RegExp(`to_regprocedure\\(\\s*'public\\.${FN.transicao}\\(${TIPOS_TRANSICAO}\\)'`, "i"),
    ]);
    proibir(limpo, [/transition_internal\(text, integer, text, uuid, text, boolean/i]);
  });
});

describe("migration 153 — proibições de escopo", () => {
  it("não contém token nem segredo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });

  it.each([
    "tab_pedidos",
    "tab_caixas",
    "tab_dispositivos",
    "tab_cupons",
    "loja_fiscal_regra",
    "app_dispositivo_registrar",
    "app_sessao_heartbeat",
    "pub_criar_pedido",
  ])("não referencia %s (fora do orquestrador)", (nome) => {
    proibir(limpo, [nome]);
  });

  it("não verifica super_admin em SQL (fica na API de orquestração)", () => {
    proibir(limpo, [/super_admin/i]);
  });

  it("não cria wrapper do B16 (success) nem RPC de reopen do B17", () => {
    proibir(limpo, [/app_maintenance_orchestration_success/i, /app_maintenance_orchestration_reopen/i]);
  });
});
