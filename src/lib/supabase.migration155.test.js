import { it, expect, describe } from "vitest";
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

// Guarda estrutural da migration 155 (reconciliação da 154): as mesmas 11
// funções, agora com CREATE OR REPLACE. Aceita o estado A (nada aplicado) e o
// estado B (154 já aplicada, idêntica) e trava qualquer estado parcial.

const ARQUIVO_155 = "155_maintenance_fence_drain_quiescence_reconciliation.sql";
const { bruto: sql, limpo } = lerMigracao(ARQUIVO_155);
const { limpo: limpo154, bruto: sql154 } = lerMigracao("154_maintenance_fence_drain_quiescence.sql");

// Tipos de evento aceitos pelo CHECK de 17 valores.
const TIPOS_DE_EVENTO_DO_CHECK = [
  "NOTICE_STARTED", "NOTICE_TICK", "FENCE_STARTED", "DRAIN_STARTED", "OPERATION_BEGUN",
  "OPERATION_DRAINED", "OPERATION_EXPIRED", "QUIESCENCE_REACHED", "QUIESCENCE_PROBE_PASSED",
  "RELEASE_STARTED", "SMOKE_STARTED", "RECOVERY_STARTED", "MAINTENANCE_COMPLETED",
  "MAINTENANCE_ABORTED", "MAINTENANCE_FAILED", "MAINTENANCE_CANCELED", "ORCHESTRATION_STARTED",
];

const RPCS_PUBLICAS = [
  "app_maintenance_orchestration_fence", "app_maintenance_orchestration_drain_start",
  "app_maintenance_orchestration_quiesce", "app_maintenance_orchestration_quiescence_probe",
  "app_maintenance_orchestration_release_start",
];
const FUNCOES_PRIVADAS = [
  "app_maintenance_cutover_barrier_internal", "app_maintenance_drain_in_flight_count_internal",
  "app_maintenance_operation_expire_internal",
];
const FUNCOES_SUBSTITUIDAS = [
  "app_assert_business_write_allowed", "app_maintenance_operation_begin_internal",
  "app_checkout_begin",
];
// Ordem em que a migration define as funções: auxiliares, substituídas, RPCs.
const AS_ONZE_FUNCOES = [...FUNCOES_PRIVADAS, ...FUNCOES_SUBSTITUIDAS, ...RPCS_PUBLICAS];
const AS_OITO_FUNCOES_DA_B13 = [...FUNCOES_PRIVADAS, ...RPCS_PUBLICAS];
const RPCS_RESERVADAS_PARA_B14_EM_DIANTE = [
  "app_maintenance_orchestration_notice", "app_maintenance_orchestration_notice_tick",
  "app_maintenance_orchestration_smoke", "app_maintenance_orchestration_recover",
  "app_maintenance_orchestration_success", "app_maintenance_orchestration_abort",
  "app_maintenance_orchestration_reopen", "app_maintenance_orchestration_rehearsal",
  "app_maintenance_orchestration_readiness",
];
const TABELAS_SEM_DML_NO_APPLY = [
  "app_maintenance_state", "app_maintenance_events", "app_maintenance_operations",
  "app_release_runs", "tab_pedidos",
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

const CHAMADA_AO_NUCLEO = new RegExp(NOME_DO_NUCLEO, "i");
const BARREIRA_COMPARTILHADA = /app_maintenance_cutover_barrier_internal\(\s*false\s*\)/i;
const EPOCA_MAIS_UM = /epoch\s*=\s*epoch\s*\+\s*1/i;
const UPDATE_DE_RELEASE = /update\s+public\.app_release_runs/i;
const CHAMADA_DA_CONTAGEM = /app_maintenance_drain_in_flight_count_internal/i;
const INSERT_DE_OPERATION_DRAINED = /insert\s+into\s+public\.app_maintenance_events[\s\S]*?'OPERATION_DRAINED'/i;

/** Remove os corpos `as $$ ... $$;`: sobra só o que roda na hora do apply. */
const semOsCorpos = (texto) => texto.replace(/as \$\$[\s\S]*?\$\$;/gi, () => "as $$ $$;");
/** Remove os blocos `do $$ ... end $$;`. */
const semOsBlocosDo = (texto) => texto.replace(/do\s+\$\$[\s\S]*?end\s+\$\$;/gi, () => "do $$ end $$;");
const textoDoApply = semOsCorpos(limpo);

// Os dois blocos DO do arquivo: o primeiro é o precheck e o segundo, o postcheck.
const blocosDo = [...limpo.matchAll(/do\s+\$\$[\s\S]*?end\s+\$\$;/gi)].map((trecho) => trecho[0]);
const [blocoDoPrecheck, blocoDoPostcheck] = blocosDo;
const precheckAPartirDoEstadoB = blocoDoPrecheck.slice(blocoDoPrecheck.search(/if v_b13_name_count = 8 then/i));

const FORMATO_DO_COMMENT =
  /^comment\s+on\s+function\s+public\.(\w+)\s*\(([^)]*)\)\s+is\s+'((?:[^']|'')*)'\s*;/i;

/** Lista os COMMENT ON FUNCTION executáveis (fora de corpos e de blocos DO). */
function listarComentariosDeFuncao(texto) {
  const fora = semOsBlocosDo(semOsCorpos(texto));
  const itens = [...fora.matchAll(/comment\s+on\s+function\b/gi)].map((inicio) => {
    const restante = fora.slice(inicio.index);
    const formato = restante.match(FORMATO_DO_COMMENT);
    if (!formato) return { valido: false, inicio: inicio.index, prefixo: restante.slice(0, 240) };
    return {
      valido: true,
      nome: formato[1],
      texto: formato[0],
      literal: formato[3].replace(/''/g, "'"),
      inicio: inicio.index,
      fim: inicio.index + formato[0].length,
    };
  });
  return { fora, itens };
}

describe("migration 155: arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é o único 155", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
    expect(arquivosDaMigracao(155)).toEqual([ARQUIVO_155]);
  });

  it("tem 1 BEGIN, 1 COMMIT, nenhum ROLLBACK e termina no COMMIT", () => {
    expect(contarControleTransacao(limpo)).toEqual({ begin: 1, commit: 1, rollback: 0 });
    exigir(limpo, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    expect(terminaEmCommit(limpo)).toBe(true);
  });

  it("não reescreve schema_migrations", () => {
    proibir(limpo, [/schema_migrations/i]);
  });
});

describe("migration 155: nenhuma mudança estrutural", () => {
  it.each([
    ["CREATE TABLE", [/create\s+table/i]],
    ["DROP TABLE", [/drop\s+table/i]],
    ["ALTER/ADD/DROP COLUMN", [/add\s+column/i, /drop\s+column/i, /alter\s+table/i]],
    ["índice", [/create\s+(unique\s+)?index/i, /drop\s+index/i]],
    ["constraint", [/add\s+constraint/i, /drop\s+constraint/i]],
    ["policy", [/create\s+policy/i, /drop\s+policy/i, /alter\s+policy/i]],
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
  });
});

describe("migration 155: todas as funções com CREATE OR REPLACE", () => {
  const funcoesSubstituidas = funcoesCriadas(limpo, { substituivel: true });

  it("são exatamente 11, na ordem: auxiliares, substituídas e RPCs", () => {
    expect(funcoesSubstituidas).toEqual(AS_ONZE_FUNCOES);
    expect(funcoesSubstituidas.slice(0, 3)).toEqual(FUNCOES_PRIVADAS);
    expect(funcoesSubstituidas.slice(3, 6)).toEqual(FUNCOES_SUBSTITUIDAS);
    expect(funcoesSubstituidas.slice(6)).toEqual(RPCS_PUBLICAS);
  });

  it("nunca usa CREATE FUNCTION sem OR REPLACE nem DROP FUNCTION", () => {
    expect(funcoesCriadas(limpo)).toEqual([]);
    for (const nome of AS_OITO_FUNCOES_DA_B13) {
      proibir(limpo, [new RegExp(`create\\s+function\\s+public\\.${nome}\\s*\\(`, "i")]);
    }
    proibir(limpo, [/drop\s+function/i]);
  });

  it("separa 5 RPCs públicas, 3 auxiliares e 3 substituídas", () => {
    expect(funcoesSubstituidas.filter((nome) => RPCS_PUBLICAS.includes(nome))).toEqual(RPCS_PUBLICAS);
    expect(funcoesSubstituidas.filter((nome) => FUNCOES_PRIVADAS.includes(nome))).toEqual(FUNCOES_PRIVADAS);
    expect(funcoesSubstituidas.filter((nome) => FUNCOES_SUBSTITUIDAS.includes(nome))).toEqual(FUNCOES_SUBSTITUIDAS);
  });

  it("as assinaturas das funções privadas e das substituídas estão corretas", () => {
    const barreira = funcaoDoArquivo("app_maintenance_cutover_barrier_internal");
    exigir(barreira.parametros, [/p_exclusive\s+boolean/i]);
    exigir(barreira.cabeca, [/returns void/i]);

    const contagem = funcaoDoArquivo("app_maintenance_drain_in_flight_count_internal");
    expect(contagem.parametros.trim()).toBe("");
    exigir(contagem.cabeca, [/returns integer/i]);

    const expiracao = funcaoDoArquivo("app_maintenance_operation_expire_internal");
    expect(expiracao.parametros.trim()).toBe("");
    exigir(expiracao.cabeca, [/returns void/i]);

    const assertDeEscrita = funcaoDoArquivo("app_assert_business_write_allowed");
    exigir(assertDeEscrita.parametros, [
      /p_operation_id uuid default null/i, /p_expected_operation_type text default null/i,
    ]);
    exigir(assertDeEscrita.cabeca, [/returns void/i]);

    const beginInterno = funcaoDoArquivo("app_maintenance_operation_begin_internal");
    exigir(beginInterno.parametros, [/p_operation_type\s+text/i]);
    exigir(beginInterno.cabeca, [/returns uuid/i]);

    const checkoutBegin = funcaoDoArquivo("app_checkout_begin");
    exigir(checkoutBegin.parametros, [/p_loja_id\s+bigint/i, /p_pedido_ids\s+text\[\]/i]);
    exigir(checkoutBegin.cabeca, [/returns jsonb/i]);
  });

  it.each(RPCS_PUBLICAS)("%s: parâmetros de auditoria e retorno void", (nome) => {
    const { parametros, cabeca } = funcaoDoArquivo(nome);
    exigir(parametros, [
      /p_expected_version\s+integer/i,
      /p_actor_user_id\s+uuid/i,
      /p_actor_email\s+text/i,
      /p_reason\s+text/i,
      /p_metadata\s+jsonb/i,
    ]);
    exigir(cabeca, [/returns void/i]);
  });

  it.each(RPCS_RESERVADAS_PARA_B14_EM_DIANTE)("não cria %s (fica para B14 em diante)", (nome) => {
    expect(funcoesSubstituidas).not.toContain(nome);
    proibir(limpo, [new RegExp(`function\\s+public\\.${nome}\\s*\\(`, "i")]);
  });
});

describe("migration 155: precheck aceita o estado A (0 de 8) e o B (8 de 8)", () => {
  it("o precheck executável vem antes de qualquer CREATE OR REPLACE", () => {
    exigirEmOrdem(limpo, [
      ["bloco DO", /do\s+\$\$/i],
      ["primeira função", /create\s+or\s+replace\s+function/i],
    ]);
  });

  it("estado A (nenhuma função da B13): sem colisão e sem erro quando a contagem é 0", () => {
    proibir(blocoDoPrecheck, [
      /if\s+exists\s*\([\s\S]{0,800}app_maintenance_orchestration_fence/i,
      /colisão/i,
      /if\s+v_b13_name_count\s*=\s*0\s+then\s+raise/i,
      /v_b13_name_count\s+is\s+not\s+distinct\s+from\s+0\s+then\s+raise/i,
    ]);
    exigir(blocoDoPrecheck, [
      /if v_b13_name_count between 1 and 7 then/i,
      /elsif v_b13_name_count is distinct from 0 then/i,
    ]);
  });

  it.each([
    "public.app_maintenance_cutover_barrier_internal(boolean)",
    "public.app_maintenance_drain_in_flight_count_internal()",
    "public.app_maintenance_operation_expire_internal()",
    ...RPCS_PUBLICAS.map((nome) => `public.${nome}(integer, uuid, text, text, jsonb)`),
  ])("estado B (8 de 8): confere a assinatura %s com to_regprocedure", (assinatura) => {
    exigir(blocoDoPrecheck, [/if v_b13_name_count = 8 then/i]);
    exigir(blocoDoPrecheck, [new RegExp(`to_regprocedure\\('${assinatura.replace(/[().]/g, "\\$&")}'\\)`, "i")]);
  });

  it("barra o estado parcial (de 1 a 7 funções presentes)", () => {
    exigir(blocoDoPrecheck, [/if v_b13_name_count between 1 and 7 then/i, /estado parcial bloqueado/i]);
  });

  it("barra overload por nome", () => {
    exigir(blocoDoPrecheck, [/having count\(\*\) > 1/i, /overload bloqueado/i]);
  });

  it("no estado B, barra assinatura divergente", () => {
    exigir(precheckAPartirDoEstadoB, [/if v_oid is null then/i, /assinatura divergente/i, /prorettype is distinct from/i]);
  });

  it("barra substituta ausente ou com identidade divergente", () => {
    exigir(blocoDoPrecheck, [
      /replacement ausente/i,
      /identidade divergente/i,
      /to_regprocedure\('public\.app_assert_business_write_allowed\(uuid, text\)'\)/i,
      /to_regprocedure\('public\.app_maintenance_operation_begin_internal\(text\)'\)/i,
      /to_regprocedure\('public\.app_checkout_begin\(bigint, text\[\]\)'\)/i,
    ]);
  });

  it("barra a falta do núcleo transition_internal da 153", () => {
    exigir(blocoDoPrecheck, [
      /to_regprocedure\(\s*'public\.app_maintenance_orchestration_transition_internal\(text, integer, text, uuid, text, uuid, text, text, text, text, text, jsonb\)'\s*\)/i,
      /transition_internal ausente/i,
    ]);
  });

  it("barra a falta das dependências das migrations 140 a 153", () => {
    exigir(blocoDoPrecheck, [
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

  it("barra CHECK de event_type diferente do de 17 valores", () => {
    exigir(blocoDoPrecheck, [/app_maintenance_events_event_type_check/i, /17 valores/i]);
  });
});

describe("migration 155: dono, SECURITY DEFINER, search_path e permissões", () => {
  const assinaturaDaRpcPublica = (nome) => `${nome}\\(${ARGUMENTOS_DAS_RPCS_PUBLICAS}\\)`;

  it.each(AS_ONZE_FUNCOES)("%s: SECURITY DEFINER, search_path=public e dono postgres", (nome) => {
    exigir(funcaoDoArquivo(nome).cabeca, [/security definer/i, /set search_path\s*=\s*public/i]);
    exigir(limpo, [new RegExp(`alter function public\\.${nome}\\([^)]*\\) owner to postgres`, "i")]);
  });

  it.each(RPCS_PUBLICAS)("%s: REVOKE ALL e EXECUTE só para service_role", (nome) => {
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

  it("app_checkout_begin mantém EXECUTE para authenticated e não o revoga", () => {
    const assinatura = "app_checkout_begin\\(bigint, text\\[\\]\\)";
    exigir(limpo, [
      ...revogaTodos(["public", "anon", "service_role"], assinatura),
      concedeExecute(assinatura, "authenticated"),
    ]);
    proibir(limpo, [new RegExp(`revoke all on function public\\.${assinatura} from authenticated`, "i")]);
  });

  it("dono, ACL e postcheck vêm depois de todas as definições, e o COMMIT por último", () => {
    const posicaoDaUltimaDefinicao = limpo.lastIndexOf("create or replace function");
    expect(posicaoDaUltimaDefinicao).toBeGreaterThan(-1);
    const posicaoDoDono = posicaoDe(
      limpo,
      /alter function public\.app_maintenance_cutover_barrier_internal\(boolean\) owner to postgres/i,
      "dono da barreira",
    );
    const posicaoDaAcl = posicaoDe(
      limpo,
      /revoke all on function public\.app_maintenance_cutover_barrier_internal\(boolean\) from public/i,
      "ACL da barreira",
    );
    const posicaoDoPostcheck = limpo.lastIndexOf("do $$");
    const posicaoDoCommit = posicaoDe(limpo, /^\s*commit\s*;/im, "COMMIT");
    expect(posicaoDoDono).toBeGreaterThan(posicaoDaUltimaDefinicao);
    expect(posicaoDaAcl).toBeGreaterThan(posicaoDoDono);
    expect(posicaoDoPostcheck).toBeGreaterThan(posicaoDaAcl);
    expect(posicaoDoCommit).toBeGreaterThan(posicaoDoPostcheck);
  });
});

describe("migration 155: contratos herdados da 154", () => {
  it("a barreira de cutover usa advisory xact (154, 1) e nunca unlock", () => {
    exigir(corpoDaBarreira, [
      /pg_advisory_xact_lock\(\s*154\s*,\s*1\s*\)/i,
      /pg_advisory_xact_lock_shared\(\s*154\s*,\s*1\s*\)/i,
    ]);
    proibir(corpoDaBarreira, [/pg_advisory_unlock/i]);
  });

  it("begin pega o lock compartilhado primeiro: barreira, assert, época e só então o INSERT", () => {
    exigirEmOrdem(corpoDoBeginInterno, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["assert", /app_assert_business_write_allowed/i],
      ["época", /select\s+s\.epoch\s+into\s+v_epoch/i],
      ["insert da operação", /insert\s+into\s+public\.app_maintenance_operations/i],
    ]);
  });

  it("begin sem operação não usa a exceção por transaction_timestamp", () => {
    proibir(corpoDoAssert, [/if\s+transaction_timestamp\(\)\s*<\s*v_fence_effective_at\s+then\s+return/i]);
    expect(corpoDoAssert.search(/p_operation_id is null[\s\S]{0,200}transaction_timestamp/i)).toBe(-1);
  });

  it("operação existente mantém a exceção (grandfather)", () => {
    exigir(corpoDoAssert, [
      /p_operation_id is not null/i,
      /v_op_status = 'IN_FLIGHT'/i,
      /v_op_expires_at > clock_timestamp\(\)/i,
      /v_op_type = p_expected_operation_type/i,
      /v_op_epoch = v_epoch - 1/i,
      /v_op_started_at < v_fence_effective_at/i,
    ]);
  });

  it("checkout pega a barreira compartilhada antes de tab_pedidos", () => {
    exigirEmOrdem(corpoDoCheckoutBegin, [
      ["barreira shared", BARREIRA_COMPARTILHADA],
      ["tab_pedidos", /from\s+public\.tab_pedidos/i],
    ]);
  });

  it("fence soma 1 à época uma única vez e chama o núcleo depois", () => {
    expect(contar(limpo, EPOCA_MAIS_UM)).toBe(1);
    exigir(corpoDoFence, [EPOCA_MAIS_UM, /'NOTICE'/, /'FENCING'/, /'FENCE_STARTED'/]);
    exigirEmOrdem(corpoDoFence, [
      ["época + 1", EPOCA_MAIS_UM],
      ["núcleo", CHAMADA_AO_NUCLEO],
    ]);
  });

  it("a contagem de drenagem olha só IN_FLIGHT das épocas N-1 e N, e drain_start passa de FENCING a DRAINING", () => {
    exigir(corpoDaContagem, [
      /o\.status\s*=\s*'IN_FLIGHT'/i,
      /o\.maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i,
    ]);
    exigir(corpoDoDrainStart, [/'FENCING'/, /'DRAINING'/, /'DRAIN_STARTED'/]);
  });

  it("a expiração pega só IN_FLIGHT vencida das épocas N-1 e N", () => {
    exigir(corpoDaExpiracao, [
      /o\.status\s*=\s*'IN_FLIGHT'/i,
      /o\.expires_at\s*<=\s*clock_timestamp\(\)/i,
      /maintenance_epoch in \(\s*v_epoch\s*-\s*1\s*,\s*v_epoch\s*\)/i,
      /status\s*=\s*'EXPIRED'/i,
    ]);
  });

  it("quiesce: expirar, contar, registrar DRAINED e chamar o núcleo, nesta ordem", () => {
    exigirEmOrdem(corpoDoQuiesce, [
      ["expiração", /app_maintenance_operation_expire_internal/i],
      ["contagem", CHAMADA_DA_CONTAGEM],
      ["OPERATION_DRAINED", INSERT_DE_OPERATION_DRAINED],
      ["núcleo", CHAMADA_AO_NUCLEO],
    ]);
  });

  it("a sonda é idempotente e não altera fase nem versão", () => {
    proibir(corpoDaSonda, [/update\s+public\.app_maintenance_state/i, CHAMADA_AO_NUCLEO]);
    exigirEmOrdem(corpoDaSonda, [
      ["evento já existente", /event_type = 'QUIESCENCE_PROBE_PASSED'/i],
      ["retorno antecipado", /then\s+return/i],
      ["insert do evento", /insert\s+into\s+public\.app_maintenance_events/i],
    ]);
  });

  it("release_start só lê app_release_runs (FOR UPDATE, sem UPDATE em lugar nenhum)", () => {
    exigir(corpoDoReleaseStart, [/from\s+public\.app_release_runs/i, /for update/i]);
    proibir(corpoDoReleaseStart, [UPDATE_DE_RELEASE]);
    proibir(textoDoApply, [UPDATE_DE_RELEASE]);
  });
});

describe("migration 155: nenhum DML na hora do apply", () => {
  it.each(TABELAS_SEM_DML_NO_APPLY)("sem INSERT, UPDATE nem DELETE em %s fora dos corpos das funções", (tabela) => {
    proibir(textoDoApply, [
      new RegExp(`insert\\s+into\\s+public\\.${tabela}\\b`, "i"),
      new RegExp(`update\\s+public\\.${tabela}\\b`, "i"),
      new RegExp(`delete\\s+from\\s+public\\.${tabela}\\b`, "i"),
    ]);
  });
});

describe("migration 155: postcheck que aborta a transação", () => {
  it("confere contagens finais, overload, ACLs, 17 eventos, núcleo, ordem do quiesce e release_start", () => {
    expect(blocosDo, "esperados exatamente 2 blocos DO (precheck e postcheck)").toHaveLength(2);
    exigir(blocoDoPostcheck, [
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

describe("migration 155: equivalência com a 154", () => {
  it.each(AS_ONZE_FUNCOES)("%s: corpo idêntico ao da 154", (nome) => {
    expect(corpoDaFuncao(nome)).toBe(extrairFuncao(limpo154, nome, { substituivel: true }).corpo);
  });

  it("a 154 continua com CREATE FUNCTION puro nas 8 da B13 e só 3 OR REPLACE", () => {
    const criadasSemReplace = funcoesCriadas(limpo154);
    for (const nome of AS_OITO_FUNCOES_DA_B13) {
      expect(criadasSemReplace).toContain(nome);
    }
    expect(funcoesCriadas(limpo154, { substituivel: true })).toEqual(FUNCOES_SUBSTITUIDAS);
  });
});

describe("migration 155: COMMENT ON FUNCTION executáveis", () => {
  const { fora, itens } = listarComentariosDeFuncao(sql);
  const { itens: itensDa154 } = listarComentariosDeFuncao(sql154);
  const indexarPorNome = (lista) =>
    Object.fromEntries(lista.filter((item) => item.valido).map((item) => [item.nome, item]));
  const comentariosDa155 = indexarPorNome(itens);
  const comentariosDa154 = indexarPorNome(itensDa154);
  const posicaoDoCreate = (nome) =>
    fora.search(new RegExp(`create\\s+or\\s+replace\\s+function\\s+public\\.${nome}\\s*\\(`, "i"));

  it("cada COMMENT está completo e há um por função, na ordem das 11", () => {
    expect(itens.length).toBeGreaterThan(0);
    for (const item of itens) {
      expect(item.valido, `COMMENT incompleto: ${item.prefixo ?? item.nome}`).toBe(true);
      expect(item.texto).toMatch(/\bis\b/i);
      expect(item.texto.trim().endsWith(";")).toBe(true);
      expect(item.literal.length).toBeGreaterThan(0);
    }
    expect(itens.map((item) => item.nome)).toEqual(AS_ONZE_FUNCOES);
  });

  it.each([
    ["app_maintenance_orchestration_quiesce", "app_maintenance_orchestration_quiescence_probe"],
    ["app_maintenance_orchestration_quiescence_probe", "app_maintenance_orchestration_release_start"],
  ])("o COMMENT de %s termina antes do CREATE OR REPLACE de %s", (comentada, seguinte) => {
    const comentario = comentariosDa155[comentada];
    expect(comentario, `COMMENT de ${comentada} não encontrado ou inválido`).toBeTruthy();
    const posicaoDaSeguinte = posicaoDoCreate(seguinte);
    expect(posicaoDaSeguinte).toBeGreaterThan(-1);
    expect(comentario.fim).toBeLessThan(posicaoDaSeguinte);
  });

  it("nenhum COMMENT engole um CREATE OR REPLACE FUNCTION", () => {
    const definicoes = [...fora.matchAll(/create\s+or\s+replace\s+function\s+public\.(\w+)\s*\(/gi)];
    expect(definicoes).toHaveLength(11);
    for (const item of itens) {
      expect(item.valido).toBe(true);
      expect(item.texto).not.toMatch(/create\s+or\s+replace\s+function/i);
      const engolidas = definicoes.filter((definicao) => definicao.index > item.inicio && definicao.index < item.fim);
      expect(engolidas.map((definicao) => definicao[1])).toEqual([]);
    }
    for (let i = 0; i < definicoes.length - 1; i += 1) {
      const trechoEntreDefinicoes = fora.slice(definicoes[i].index, definicoes[i + 1].index);
      for (const interno of trechoEntreDefinicoes.matchAll(/comment\s+on\s+function\b/gi)) {
        const fechado = trechoEntreDefinicoes.slice(interno.index).match(FORMATO_DO_COMMENT);
        expect(fechado, "COMMENT aberto entre CREATE OR REPLACE consecutivos").toBeTruthy();
        expect(interno.index + fechado[0].length).toBeLessThanOrEqual(trechoEntreDefinicoes.length);
      }
    }
  });

  it.each(AS_ONZE_FUNCOES)("o COMMENT de %s tem o mesmo texto da 154", (nome) => {
    expect(comentariosDa154[nome], `COMMENT canônico ausente na 154: ${nome}`).toBeTruthy();
    expect(comentariosDa155[nome], `COMMENT ausente na 155: ${nome}`).toBeTruthy();
    expect(comentariosDa155[nome].literal).toBe(comentariosDa154[nome].literal);
  });
});
