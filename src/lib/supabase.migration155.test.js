import { describe, expect, it } from "vitest";
import {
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
} from "./testeFuncoesSql.js";

// Sentinela estrutural da migration 155 (reconciliação da 154): as mesmas 11
// funções, agora com CREATE OR REPLACE, aceitando o estado A (nada aplicado)
// e o estado B (154 aplicada idêntica) e travando qualquer estado parcial.
const { bruto: sql, limpo } = lerMigracao("155_maintenance_fence_drain_quiescence_reconciliation.sql");
const { limpo: limpo154 } = lerMigracao("154_maintenance_fence_drain_quiescence.sql");
const sql154 = lerMigracao("154_maintenance_fence_drain_quiescence.sql").bruto;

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

const RPCS = [
  "app_maintenance_orchestration_fence",
  "app_maintenance_orchestration_drain_start",
  "app_maintenance_orchestration_quiesce",
  "app_maintenance_orchestration_quiescence_probe",
  "app_maintenance_orchestration_release_start",
];
const PRIVADAS = [
  "app_maintenance_cutover_barrier_internal",
  "app_maintenance_drain_in_flight_count_internal",
  "app_maintenance_operation_expire_internal",
];
const SUBSTITUIDAS = [
  "app_assert_business_write_allowed",
  "app_maintenance_operation_begin_internal",
  "app_checkout_begin",
];
// Ordem em que a migration define as funções: helpers, substituídas, RPCs.
const ONZE = [...PRIVADAS, ...SUBSTITUIDAS, ...RPCS];
const OITO_B13 = [...PRIVADAS, ...RPCS];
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
const TABELAS_SEM_DML_NO_APPLY = [
  "app_maintenance_state",
  "app_maintenance_events",
  "app_maintenance_operations",
  "app_release_runs",
  "tab_pedidos",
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

const chamaNucleo = new RegExp(NUCLEO, "i");
const BARREIRA_COMPARTILHADA = /app_maintenance_cutover_barrier_internal\(\s*false\s*\)/i;
const EPOCA_MAIS_UM = /epoch\s*=\s*epoch\s*\+\s*1/i;
const UPDATE_RELEASE = /update\s+public\.app_release_runs/i;
const CONTA = /app_maintenance_drain_in_flight_count_internal/i;
const DRENADA = /insert\s+into\s+public\.app_maintenance_events[\s\S]*?'OPERATION_DRAINED'/i;

// Texto sem os corpos `as $$ ... $$;` (o que roda na hora do apply).
const semCorpos = (texto) => texto.replace(/as \$\$[\s\S]*?\$\$;/gi, () => "as $$ $$;");
const semBlocosDo = (texto) => texto.replace(/do\s+\$\$[\s\S]*?end\s+\$\$;/gi, () => "do $$ end $$;");
const aplicacao = semCorpos(limpo);

// Os dois blocos DO: precheck (0) e postcheck (1).
const blocosDo = [...limpo.matchAll(/do\s+\$\$[\s\S]*?end\s+\$\$;/gi)].map((par) => par[0]);
const [precheck, postcheck] = blocosDo;
const aPartirDoEstadoB = precheck.slice(precheck.search(/if v_b13_name_count = 8 then/i));

const FORMA_DO_COMMENT =
  /^comment\s+on\s+function\s+public\.(\w+)\s*\(([^)]*)\)\s+is\s+'((?:[^']|'')*)'\s*;/i;

// Lista os COMMENT ON FUNCTION executáveis (fora de corpos e blocos DO).
function comentariosDeFuncao(texto) {
  const fora = semBlocosDo(semCorpos(texto));
  const itens = [...fora.matchAll(/comment\s+on\s+function\b/gi)].map((inicio) => {
    const resto = fora.slice(inicio.index);
    const forma = resto.match(FORMA_DO_COMMENT);
    if (!forma) return { valido: false, inicio: inicio.index, prefixo: resto.slice(0, 240) };
    return {
      valido: true,
      nome: forma[1],
      texto: forma[0],
      literal: forma[3].replace(/''/g, "'"),
      inicio: inicio.index,
      fim: inicio.index + forma[0].length,
    };
  });
  return { fora, itens };
}

describe("migration 155 — existência e transação", () => {
  it("o arquivo 155 existe, é legível e é único", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(155)).toEqual([
      "155_maintenance_fence_drain_quiescence_reconciliation.sql",
    ]);
  });

  it("tem exatamente 1 BEGIN e 1 COMMIT, nenhum ROLLBACK, e termina no COMMIT", () => {
    expect(contarControleTransacao(limpo)).toEqual({ begin: 1, commit: 1, rollback: 0 });
    exigir(limpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    expect(terminaEmCommit(limpo)).toBe(true);
  });

  it("não reescreve schema_migrations", () => {
    proibir(limpo, [/schema_migrations/i]);
  });
});

describe("migration 155 — nenhuma mudança estrutural", () => {
  it.each([
    ["CREATE TABLE", [/create\s+table/i]],
    ["DROP TABLE", [/drop\s+table/i]],
    ["ALTER/ADD/DROP COLUMN", [/add\s+column/i, /drop\s+column/i, /alter\s+table/i]],
    ["índice", [/create\s+(unique\s+)?index/i, /drop\s+index/i]],
    ["constraint", [/add\s+constraint/i, /drop\s+constraint/i]],
    ["policy", [/create\s+policy/i, /drop\s+policy/i, /alter\s+policy/i]],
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
  });
});

describe("migration 155 — topologia CREATE OR REPLACE", () => {
  const substituidas = funcoesCriadas(limpo, { substituivel: true });

  it("tem exatamente as 11 funções, na ordem helpers, substituídas, RPCs", () => {
    expect(substituidas).toEqual(ONZE);
    expect(substituidas.slice(0, 3)).toEqual(PRIVADAS);
    expect(substituidas.slice(3, 6)).toEqual(SUBSTITUIDAS);
    expect(substituidas.slice(6)).toEqual(RPCS);
  });

  it("não usa CREATE FUNCTION nu nem DROP FUNCTION", () => {
    expect(funcoesCriadas(limpo)).toEqual([]);
    for (const nome of OITO_B13) {
      proibir(limpo, [new RegExp(`create\\s+function\\s+public\\.${nome}\\s*\\(`, "i")]);
    }
    proibir(limpo, [/drop\s+function/i]);
  });

  it("separa 5 RPCs públicas, 3 helpers e 3 substituídas", () => {
    expect(substituidas.filter((nome) => RPCS.includes(nome))).toEqual(RPCS);
    expect(substituidas.filter((nome) => PRIVADAS.includes(nome))).toEqual(PRIVADAS);
    expect(substituidas.filter((nome) => SUBSTITUIDAS.includes(nome))).toEqual(SUBSTITUIDAS);
  });

  it("as assinaturas canônicas das funções privadas e substituídas batem", () => {
    const barreiraAssinatura = parte("app_maintenance_cutover_barrier_internal");
    exigir(barreiraAssinatura.parametros, [/p_exclusive\s+boolean/i]);
    exigir(barreiraAssinatura.cabeca, [/returns void/i]);

    const contaAssinatura = parte("app_maintenance_drain_in_flight_count_internal");
    expect(contaAssinatura.parametros.trim()).toBe("");
    exigir(contaAssinatura.cabeca, [/returns integer/i]);

    const expiraAssinatura = parte("app_maintenance_operation_expire_internal");
    expect(expiraAssinatura.parametros.trim()).toBe("");
    exigir(expiraAssinatura.cabeca, [/returns void/i]);

    const assertAssinatura = parte("app_assert_business_write_allowed");
    exigir(assertAssinatura.parametros, [
      /p_operation_id uuid default null/i,
      /p_expected_operation_type text default null/i,
    ]);
    exigir(assertAssinatura.cabeca, [/returns void/i]);

    const beginAssinatura = parte("app_maintenance_operation_begin_internal");
    exigir(beginAssinatura.parametros, [/p_operation_type\s+text/i]);
    exigir(beginAssinatura.cabeca, [/returns uuid/i]);

    const checkoutAssinatura = parte("app_checkout_begin");
    exigir(checkoutAssinatura.parametros, [/p_loja_id\s+bigint/i, /p_pedido_ids\s+text\[\]/i]);
    exigir(checkoutAssinatura.cabeca, [/returns jsonb/i]);
  });

  it.each(RPCS)("%s: parâmetros de auditoria e retorno void", (nome) => {
    const { parametros, cabeca } = parte(nome);
    exigir(parametros, [
      /p_expected_version\s+integer/i,
      /p_actor_user_id\s+uuid/i,
      /p_actor_email\s+text/i,
      /p_reason\s+text/i,
      /p_metadata\s+jsonb/i,
    ]);
    exigir(cabeca, [/returns void/i]);
  });

  it.each(FUTURAS_B14_B19)("não cria %s (fica para B14 em diante)", (nome) => {
    expect(substituidas).not.toContain(nome);
    proibir(limpo, [new RegExp(`function\\s+public\\.${nome}\\s*\\(`, "i")]);
  });
});

describe("migration 155 — precheck: estado A (0/8) e estado B (8/8)", () => {
  it("o precheck executável vem antes de qualquer CREATE OR REPLACE", () => {
    exigirEmOrdem(limpo, [
      ["bloco DO", /do\s+\$\$/i],
      ["primeira função", /create\s+or\s+replace\s+function/i],
    ]);
  });

  it("o estado A (nenhuma B13) é aceito: sem colisão e sem raise quando a contagem é 0", () => {
    proibir(precheck, [
      /if\s+exists\s*\([\s\S]{0,800}app_maintenance_orchestration_fence/i,
      /colisão/i,
      /if\s+v_b13_name_count\s*=\s*0\s+then\s+raise/i,
      /v_b13_name_count\s+is\s+not\s+distinct\s+from\s+0\s+then\s+raise/i,
    ]);
    exigir(precheck, [
      /if v_b13_name_count between 1 and 7 then/i,
      /elsif v_b13_name_count is distinct from 0 then/i,
    ]);
  });

  it.each([
    "public.app_maintenance_cutover_barrier_internal(boolean)",
    "public.app_maintenance_drain_in_flight_count_internal()",
    "public.app_maintenance_operation_expire_internal()",
    ...RPCS.map((nome) => `public.${nome}(integer, uuid, text, text, jsonb)`),
  ])("o estado B (8/8) confere a assinatura %s com to_regprocedure", (assinatura) => {
    exigir(precheck, [/if v_b13_name_count = 8 then/i]);
    exigir(precheck, [new RegExp(`to_regprocedure\\('${assinatura.replace(/[().]/g, "\\$&")}'\\)`, "i")]);
  });

  it("bloqueia o estado parcial (1 a 7 presentes)", () => {
    exigir(precheck, [/if v_b13_name_count between 1 and 7 then/i, /estado parcial bloqueado/i]);
  });

  it("bloqueia overload por nome", () => {
    exigir(precheck, [/having count\(\*\) > 1/i, /overload bloqueado/i]);
  });

  it("bloqueia assinatura divergente no estado B", () => {
    exigir(aPartirDoEstadoB, [/if v_oid is null then/i, /assinatura divergente/i, /prorettype is distinct from/i]);
  });

  it("bloqueia replacement ausente ou com identidade divergente", () => {
    exigir(precheck, [
      /replacement ausente/i,
      /identidade divergente/i,
      /to_regprocedure\('public\.app_assert_business_write_allowed\(uuid, text\)'\)/i,
      /to_regprocedure\('public\.app_maintenance_operation_begin_internal\(text\)'\)/i,
      /to_regprocedure\('public\.app_checkout_begin\(bigint, text\[\]\)'\)/i,
    ]);
  });

  it("bloqueia a ausência do núcleo transition_internal da 153", () => {
    exigir(precheck, [
      /to_regprocedure\(\s*'public\.app_maintenance_orchestration_transition_internal\(text, integer, text, uuid, text, uuid, text, text, text, text, text, jsonb\)'\s*\)/i,
      /transition_internal ausente/i,
    ]);
  });

  it("bloqueia a ausência das dependências das migrations 140 a 153", () => {
    exigir(precheck, [
      /to_regclass\('public\.app_maintenance_state'\)/i,
      /to_regclass\('public\.app_maintenance_operations'\)/i,
      /to_regclass\('public\.app_maintenance_events'\)/i,
      /to_regclass\('public\.app_release_runs'\)/i,
      /to_regclass\('public\.tab_pedidos'\)/i,
      /migration 140 ausente/i,
      /migration 141 ausente/i,
      /migration 142/i,
      /migration 150/i,
      /migration 152/i,
      /migration 153/i,
    ]);
  });

  it("bloqueia CHECK de event_type diferente do de 17 valores", () => {
    exigir(precheck, [/app_maintenance_events_event_type_check/i, /17 valores/i]);
  });
});

describe("migration 155 — dono, SECURITY DEFINER, search_path e ACL", () => {
  const assinaturaPublica = (nome) => `${nome}\\(${ASSINATURA_PUBLICA}\\)`;

  it.each(ONZE)("%s: SECURITY DEFINER, search_path=public e dono postgres", (nome) => {
    exigir(parte(nome).cabeca, [/security definer/i, /set search_path\s*=\s*public/i]);
    exigir(limpo, [new RegExp(`alter function public\\.${nome}\\([^)]*\\) owner to postgres`, "i")]);
  });

  it.each(RPCS)("%s: REVOKE ALL e EXECUTE só para service_role", (nome) => {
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

  it("app_checkout_begin mantém EXECUTE para authenticated e não o revoga", () => {
    const assinatura = "app_checkout_begin\\(bigint, text\\[\\]\\)";
    exigir(limpo, [
      ...revogaTodos(["public", "anon", "service_role"], assinatura),
      concedeExecute(assinatura, "authenticated"),
    ]);
    proibir(limpo, [new RegExp(`revoke all on function public\\.${assinatura} from authenticated`, "i")]);
  });

  it("dono, ACL e postcheck vêm depois de todas as definições, e o COMMIT por último", () => {
    const posUltimaDefinicao = limpo.lastIndexOf("create or replace function");
    expect(posUltimaDefinicao).toBeGreaterThan(-1);
    const posDono = posicaoDe(
      limpo,
      /alter function public\.app_maintenance_cutover_barrier_internal\(boolean\) owner to postgres/i,
      "dono da barreira",
    );
    const posAcl = posicaoDe(
      limpo,
      /revoke all on function public\.app_maintenance_cutover_barrier_internal\(boolean\) from public/i,
      "ACL da barreira",
    );
    const posPostcheck = limpo.lastIndexOf("do $$");
    const posCommit = posicaoDe(limpo, /^\s*commit\s*;/im, "COMMIT");
    expect(posDono).toBeGreaterThan(posUltimaDefinicao);
    expect(posAcl).toBeGreaterThan(posDono);
    expect(posPostcheck).toBeGreaterThan(posAcl);
    expect(posCommit).toBeGreaterThan(posPostcheck);
  });
});

describe("migration 155 — contratos canônicos herdados da 154", () => {
  it("a barreira de cutover usa advisory xact (154, 1) e nunca unlock", () => {
    exigir(barreira, [
      /pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i,
      /pg_advisory_xact_lock_shared\(\s*154\s*,\s*1\s*\)/i,
    ]);
    proibir(barreira, [/pg_advisory_unlock/i]);
  });

  it("begin é shared-first: barreira, assert, época e só então o INSERT", () => {
    exigirEmOrdem(beginInterno, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["assert", /app_assert_business_write_allowed/i],
      ["época", /select\s+s\.epoch\s+into\s+v_epoch/i],
      ["insert da operação", /insert\s+into\s+public\.app_maintenance_operations/i],
    ]);
  });

  it("begin nulo não usa o grandfather por transaction_timestamp", () => {
    proibir(assertEscrita, [/if\s+transaction_timestamp\(\)\s*<\s*v_fence_effective_at\s+then\s+return/i]);
    expect(assertEscrita.search(/p_operation_id is null[\s\S]{0,200}transaction_timestamp/i)).toBe(-1);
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

  it("checkout pega a barreira shared antes de tab_pedidos", () => {
    exigirEmOrdem(checkoutBegin, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["tab_pedidos", /from\s+public\.tab_pedidos/i],
    ]);
  });

  it("fence soma 1 à época uma única vez e chama o núcleo depois", () => {
    expect(contar(limpo, EPOCA_MAIS_UM)).toBe(1);
    exigir(fence, [EPOCA_MAIS_UM, /'NOTICE'/, /'FENCING'/, /'FENCE_STARTED'/]);
    exigirEmOrdem(fence, [
      ["época + 1", EPOCA_MAIS_UM],
      ["núcleo", chamaNucleo],
    ]);
  });

  it("a drenagem conta só IN_FLIGHT das épocas N-1 e N, e drain_start faz FENCING para DRAINING", () => {
    exigir(contagem, [
      /o\.status\s*=\s*'IN_FLIGHT'/i,
      /o\.maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i,
    ]);
    exigir(drainStart, [/'FENCING'/, /'DRAINING'/, /'DRAIN_STARTED'/]);
  });

  it("a expiração pega só IN_FLIGHT vencida das épocas N-1 e N", () => {
    exigir(expiracao, [
      /o\.status\s*=\s*'IN_FLIGHT'/i,
      /o\.expires_at\s*<=\s*clock_timestamp\(\)/i,
      /maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i,
      /status\s*=\s*'EXPIRED'/i,
    ]);
  });

  it("quiesce segue expirar, contar, registrar DRAINED e chamar o núcleo", () => {
    exigirEmOrdem(quiesce, [
      ["expiração", /app_maintenance_operation_expire_internal/i],
      ["contagem", CONTA],
      ["OPERATION_DRAINED", DRENADA],
      ["núcleo", chamaNucleo],
    ]);
  });

  it("a sonda é idempotente e não altera fase nem versão", () => {
    proibir(sonda, [/update\s+public\.app_maintenance_state/i, chamaNucleo]);
    exigirEmOrdem(sonda, [
      ["evento já existente", /event_type = 'QUIESCENCE_PROBE_PASSED'/i],
      ["retorno antecipado", /then\s+return/i],
      ["insert do evento", /insert\s+into\s+public\.app_maintenance_events/i],
    ]);
  });

  it("release_start só lê app_release_runs (FOR UPDATE, sem UPDATE em lugar nenhum)", () => {
    exigir(releaseStart, [/from\s+public\.app_release_runs/i, /for update/i]);
    proibir(releaseStart, [UPDATE_RELEASE]);
    proibir(aplicacao, [UPDATE_RELEASE]);
  });
});

describe("migration 155 — nenhum DML na hora do apply", () => {
  it.each(TABELAS_SEM_DML_NO_APPLY)("não faz INSERT, UPDATE nem DELETE em %s fora dos corpos", (tabela) => {
    proibir(aplicacao, [
      new RegExp(`insert\\s+into\\s+public\\.${tabela}\\b`, "i"),
      new RegExp(`update\\s+public\\.${tabela}\\b`, "i"),
      new RegExp(`delete\\s+from\\s+public\\.${tabela}\\b`, "i"),
    ]);
  });
});

describe("migration 155 — postcheck fail-closed", () => {
  it("valida contagens finais, overload, ACLs, 17 eventos, núcleo, ordem do quiesce e release_start", () => {
    expect(blocosDo, "esperados exatamente 2 blocos DO (precheck e postcheck)").toHaveLength(2);
    exigir(postcheck, [
      /esperado exatamente 5 RPCs públicas finais/i,
      /esperado exatamente 3 helpers privados finais/i,
      /esperado exatamente 3 replacements finais/i,
      /having count\(\*\) > 1/i,
      /app_maintenance_events_event_type_check/i,
      /transition_internal B12 não está intacto/i,
      /EXPIRE < COUNT < DRAINED < TRANSITION/i,
      /release_start não pode UPDATE app_release_runs/i,
      /deveria preservar EXECUTE para authenticated/i,
      /raise exception/i,
    ]);
  });
});

describe("migration 155 — equivalência com a 154", () => {
  it.each(ONZE)("%s: o corpo é idêntico ao da 154", (nome) => {
    expect(corpoDe(nome)).toBe(extrairFuncao(limpo154, nome, { substituivel: true }).corpo);
  });

  it("a 154 segue com CREATE FUNCTION nu nas 8 B13 e só 3 OR REPLACE", () => {
    const nuas = funcoesCriadas(limpo154);
    for (const nome of OITO_B13) {
      expect(nuas).toContain(nome);
    }
    expect(funcoesCriadas(limpo154, { substituivel: true })).toEqual(SUBSTITUIDAS);
  });
});

describe("migration 155 — COMMENT ON FUNCTION executáveis", () => {
  const { fora, itens } = comentariosDeFuncao(sql);
  const { itens: itens154 } = comentariosDeFuncao(sql154);
  const porNome = (lista) =>
    Object.fromEntries(lista.filter((item) => item.valido).map((item) => [item.nome, item]));
  const em155 = porNome(itens);
  const em154 = porNome(itens154);
  const posicaoDoCreate = (nome) =>
    fora.search(new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${nome}\\s*\\(`, "i"));

  it("todo COMMENT termina de forma completa e há um por função, na ordem das 11", () => {
    expect(itens.length).toBeGreaterThan(0);
    for (const item of itens) {
      expect(item.valido, `COMMENT incompleto: ${item.prefixo ?? item.nome}`).toBe(true);
      expect(item.texto).toMatch(/\bis\b/i);
      expect(item.texto.trim().endsWith(";")).toBe(true);
      expect(item.literal.length).toBeGreaterThan(0);
    }
    expect(itens.map((item) => item.nome)).toEqual(ONZE);
  });

  it.each([
    ["app_maintenance_orchestration_quiesce", "app_maintenance_orchestration_quiescence_probe"],
    ["app_maintenance_orchestration_quiescence_probe", "app_maintenance_orchestration_release_start"],
  ])("o COMMENT de %s fecha antes do CREATE OR REPLACE de %s", (comentada, seguinte) => {
    const comentario = em155[comentada];
    expect(comentario, `COMMENT de ${comentada} não encontrado ou inválido`).toBeTruthy();
    const posSeguinte = posicaoDoCreate(seguinte);
    expect(posSeguinte).toBeGreaterThan(-1);
    expect(comentario.fim).toBeLessThan(posSeguinte);
  });

  it("nenhum COMMENT engole outro CREATE OR REPLACE FUNCTION", () => {
    const creates = [...fora.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(/gi)];
    expect(creates).toHaveLength(11);
    for (const item of itens) {
      expect(item.valido).toBe(true);
      expect(item.texto).not.toMatch(/create\s+or\s+replace\s+function/i);
      const engolidos = creates.filter((c) => c.index > item.inicio && c.index < item.fim);
      expect(engolidos.map((c) => c[1])).toEqual([]);
    }
    for (let i = 0; i < creates.length - 1; i += 1) {
      const entre = fora.slice(creates[i].index, creates[i + 1].index);
      for (const interno of entre.matchAll(/comment\s+on\s+function\b/gi)) {
        const fechado = entre.slice(interno.index).match(FORMA_DO_COMMENT);
        expect(fechado, "COMMENT aberto entre CREATE OR REPLACE consecutivos").toBeTruthy();
        expect(interno.index + fechado[0].length).toBeLessThanOrEqual(entre.length);
      }
    }
  });

  it.each(ONZE)("o COMMENT de %s tem o mesmo texto da 154", (nome) => {
    expect(em154[nome], `COMMENT canônico ausente na 154: ${nome}`).toBeTruthy();
    expect(em155[nome], `COMMENT ausente na 155: ${nome}`).toBeTruthy();
    expect(em155[nome].literal).toBe(em154[nome].literal);
  });
});
