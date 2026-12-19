import { it, expect, describe } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  comandosSql,
  conferirTransacao,
  exigir,
  exigirAntes,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";

// Guarda estrutural da migration 142: a função app_assert_business_write_allowed
// (cerca de manutenção sobre as escritas de negócio). O teste lê o SQL real e
// confere assinatura, leitura única do estado, matriz de fases, ordem das
// decisões, contrato de erro e permissões.

const ARQUIVO_142 = "142_maintenance_write_assert.sql";
const { bruto: sql, limpo: sqlLimpo } = lerMigracao(ARQUIVO_142);
const textoMigration140 = lerMigracao("140_maintenance_state.sql").bruto;
const textoMigration141 = lerMigracao("141_maintenance_operations.sql").bruto;

const NOME_FUNCAO = "app_assert_business_write_allowed";
// Forma escapada da assinatura para os padrões de ACL.
const ASSINATURA_ESCAPADA = `public\\.${NOME_FUNCAO}\\(uuid,\\s*text\\)`;

const TODAS_AS_FASES = [
  "NORMAL", "NOTICE", "FENCING", "DRAINING", "QUIESCENT", "RELEASING", "SMOKE", "RECOVERING",
  "ABORTING", "FAILED", "CANCELED",
];
const FASES_QUE_LIBERAM_ESCRITA = ["NORMAL", "NOTICE", "CANCELED"];
const FASES_QUE_BLOQUEIAM_ESCRITA = [
  "FENCING", "DRAINING", "QUIESCENT", "RELEASING", "SMOKE", "RECOVERING", "ABORTING", "FAILED",
];

const PAPEIS_SEM_EXECUTE = ["public", "anon", "authenticated", "service_role"];

// --- helpers de leitura do SQL ---

/** Corpo da função: o que fica entre `as $$` e `$$;`. */
function corpoDaFuncao(texto) {
  const trecho = texto.match(
    new RegExp(`create function public\\.${NOME_FUNCAO}[\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;`, "i"),
  );
  expect(trecho, "corpo da função 142 não encontrado").toBeTruthy();
  return trecho[1];
}

/** Cada comparação `v_phase [not] in (...)` do corpo, na ordem em que aparece. */
function comparacoesDeFase(corpoSql) {
  return [...corpoSql.matchAll(/v_phase\s+(not\s+)?in\s*\(([^)]*)\)/gi)].map((trecho) => ({
    negated: Boolean(trecho[1]),
    phases: [...trecho[2].matchAll(/'([^']+)'/g)].map((valor) => valor[1]),
  }));
}

/** Do `create function` até o `as $$` (cabeçalho com assinatura e atributos). */
function cabecalhoDaFuncao() {
  const trecho = sqlLimpo.match(
    new RegExp(`create function public\\.${NOME_FUNCAO}[\\s\\S]*?as \\$\\$`, "i"),
  );
  expect(trecho, "cabeçalho da função não encontrado").toBeTruthy();
  return trecho[0];
}

/** Padrão que verifica `has_function_privilege` de um papel nos postchecks. */
function padraoChecagemDePrivilegio(papel) {
  return new RegExp(
    `has_function_privilege\\('${papel}',\\s*'public\\.${NOME_FUNCAO}\\(uuid,\\s*text\\)',\\s*'execute'\\)`,
  );
}

const corpo = corpoDaFuncao(sqlLimpo);

describe("migration 142: arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é a única migration 142", () => {
    expect(sql.length)
      .toBeGreaterThan(0);
    expect(arquivosDaMigracao(142)).toEqual([ARQUIVO_142]);
  });

  it("roda em transação e termina com COMMIT", () => {
    conferirTransacao(sql, sqlLimpo);
  });
});

describe("migration 142: migrations 140 e 141 seguem intactas", () => {
  it.each([
    ["140", textoMigration140, /create table public\.app_maintenance_state/i],
    ["141", textoMigration141, /create table public\.app_maintenance_operations/i],
  ])("o texto da migration %s não menciona a função", (_numero, texto, criacaoEsperada) => {
    exigir(texto, [criacaoEsperada]);
    proibir(texto, [new RegExp(NOME_FUNCAO, "i")]);
  });

  it("o precheck exige 140 e 141 e barra função já existente", () => {
    exigir(sql, [/precheck 142/i]);
    exigirAntes(
      sql,
      ["precheck", /precheck 142/i],
      ["create function", new RegExp(`create function public\\.${NOME_FUNCAO}`, "i")],
    );
    exigir(sqlLimpo, [
      /app_maintenance_state não existe/i,
      /app_maintenance_operations não existe/i,
      new RegExp(`${NOME_FUNCAO} já existe`, "i"),
    ]);
  });
});

describe("migration 142: assinatura da função", () => {
  it("é criada com a assinatura exata e sem CREATE OR REPLACE", () => {
    exigir(sqlLimpo, [
      new RegExp(
        `create function public\\.${NOME_FUNCAO}\\s*\\(\\s*p_operation_id uuid default null\\s*,\\s*p_expected_operation_type text default null\\s*\\)`,
        "i",
      ),
    ]);
    proibir(sqlLimpo, [/create\s+or\s+replace/i]);
  });

  it("retorna void, plpgsql, VOLATILE, SECURITY DEFINER e search_path=public", () => {
    const cabecalho = cabecalhoDaFuncao();
    exigir(cabecalho, [
      /returns void/i,
      /language plpgsql/i,
      /\bvolatile\b/i,
      /security definer/i,
      /set search_path\s*=\s*public/i,
    ]);
    proibir(cabecalho, [/returns boolean/i]);
  });

  it("só tem os dois parâmetros do contrato", () => {
    const trecho = sqlLimpo.match(
      new RegExp(`create function public\\.${NOME_FUNCAO}\\s*\\(([\\s\\S]*?)\\)\\s*returns void`, "i"),
    );
    expect(trecho, "lista de parâmetros não encontrada").toBeTruthy();
    const parametros = trecho[1];
    exigir(parametros, [/p_operation_id uuid default null/i, /p_expected_operation_type text default null/i]);
    proibir(parametros, [
      /p_phase\b/i,
      /p_epoch\b/i,
      /p_timestamp\b/i,
      /p_operation_key\b/i,
      /p_bypass\b/i,
    ]);
    expect((parametros.match(/\bp_/gi) || []).length).toBe(2);
  });
});

describe("migration 142: leitura única do estado", () => {
  it("estado e operação vêm de um só SELECT (LEFT JOIN + INTO STRICT)", () => {
    expect(corpo.match(/\bselect\b/gi) || []).toHaveLength(1);
    exigir(corpo, [
      /into\s+strict/i,
      /from public\.app_maintenance_state as s\s+left join public\.app_maintenance_operations as o/i,
      /on o\.id\s*=\s*p_operation_id/i,
      /where s\.scope\s*=\s*'global'/i,
    ]);
  });

  it("as colunas do estado e da operação são qualificadas no mesmo comando", () => {
    exigir(corpo, [
      "s.phase",
      "s.epoch",
      "s.fence_effective_at",
      "o.id",
      "o.operation_type",
      "o.status",
      "o.maintenance_epoch",
      "o.started_at",
      "o.expires_at",
    ]);
  });

  it("NO_DATA_FOUND e TOO_MANY_ROWS viram o erro canônico", () => {
    exigir(corpo, [/when no_data_found or too_many_rows/i]);
    const tratador = corpo.match(/when no_data_found or too_many_rows then([\s\S]*?)end;/i);
    expect(tratador, "handler de STRICT não encontrado").toBeTruthy();
    exigir(tratador[1], [/errcode\s*=\s*'P0001'/i, /detail\s*=\s*v_err_detail/i]);
  });
});

describe("migration 142: matriz de fases", () => {
  it("11 fases válidas: 3 liberam a escrita e 8 bloqueiam", () => {
    expect(TODAS_AS_FASES).toHaveLength(11);
    expect(FASES_QUE_LIBERAM_ESCRITA).toHaveLength(3);
    expect(FASES_QUE_BLOQUEIAM_ESCRITA).toHaveLength(8);
    expect(comparacoesDeFase(corpo)).toEqual([
      { negated: true, phases: TODAS_AS_FASES },
      { negated: false, phases: FASES_QUE_LIBERAM_ESCRITA },
      { negated: true, phases: FASES_QUE_BLOQUEIAM_ESCRITA },
    ]);
  });

  it("nunca compara fases por ordem alfabética", () => {
    proibir(corpo, [
      /v_phase\s*[<>]=?/,
      /s\.phase\s*[<>]=?/,
      /order by\s+[\s\S]{0,40}phase/i,
      /localecompare/i,
    ]);
  });
});

describe("migration 142: ordem das decisões", () => {
  it("leitura, integridade, liberação, cerca, exceção da transação, exceção da operação e erro", () => {
    const posicao = (padrao) => corpo.search(padrao);
    const leitura = posicao(/into\s+strict/i);
    const integridade = posicao(/v_phase not in/i);
    const liberacao = posicao(/v_phase in \(/i);
    const epochDaCerca = posicao(/v_epoch\s*<\s*1/i);
    const dataDaCerca = posicao(/v_fence_effective_at is null/i);
    const excecaoDaTransacao = posicao(/transaction_timestamp\s*\(\s*\)\s*<\s*v_fence_effective_at/i);
    const excecaoDaOperacao = posicao(/v_op_epoch\s*=\s*v_epoch\s*-\s*1/i);

    expect(leitura).toBeGreaterThan(-1);
    expect(integridade).toBeGreaterThan(leitura);
    expect(liberacao).toBeGreaterThan(integridade);
    expect(epochDaCerca).toBeGreaterThan(liberacao);
    expect(dataDaCerca).toBeGreaterThan(liberacao);
    expect(excecaoDaTransacao).toBeGreaterThan(epochDaCerca);
    expect(excecaoDaOperacao).toBeGreaterThan(excecaoDaTransacao);
    expect((corpo.match(/raise exception/gi) || []).length).toBeGreaterThanOrEqual(4);
    expect(corpo.lastIndexOf("raise exception")).toBeGreaterThan(excecaoDaOperacao);
  });
});

describe("migration 142: exceções (grandfather) e regras da operação", () => {
  it("compara transaction_timestamp < cerca, sem statement_timestamp nem now()", () => {
    exigir(corpo, [/transaction_timestamp\s*\(\s*\)\s*<\s*v_fence_effective_at/i]);
    proibir(corpo, [/transaction_timestamp\s*\(\s*\)\s*<=/, /statement_timestamp\s*\(/i, /\bnow\s*\(/i]);
  });

  it("clock_timestamp aparece só para conferir expires_at", () => {
    expect(corpo.match(/clock_timestamp\s*\(\s*\)/gi) || []).toHaveLength(1);
    exigir(corpo, [/v_op_expires_at\s*>\s*clock_timestamp\s*\(\s*\)/i]);
  });

  it("a operação precisa estar IN_FLIGHT, ter o tipo esperado, epoch N-1 e início antes da cerca", () => {
    exigir(corpo, [
      /p_operation_id is not null/i,
      /p_expected_operation_type is not null/i,
      /v_op_id is not null/i,
      /v_op_status\s*=\s*'IN_FLIGHT'/i,
      /v_op_type\s*=\s*p_expected_operation_type/i,
      /v_op_epoch\s*=\s*v_epoch\s*-\s*1/i,
      /v_op_started_at\s*<\s*v_fence_effective_at/i,
    ]);
  });

  it("não usa operation_key nem exige heartbeat", () => {
    proibir(corpo, [/operation_key/i, /heartbeat/i]);
  });
});

describe("migration 142: contrato de erro", () => {
  it("responde P0001 com a mensagem canônica e MAINTENANCE_FENCE_ACTIVE, sem HINT", () => {
    exigir(corpo, [
      /errcode\s*=\s*'P0001'/i,
      "Manutenção em andamento. Novas operações estão temporariamente pausadas.",
      "MAINTENANCE_FENCE_ACTIVE",
    ]);
    proibir(corpo, [/\bhint\s*=/i]);
  });

  it("cada RAISE EXCEPTION usa P0001 e DETAIL v_err_detail, sem HINT", () => {
    const raises = [...corpo.matchAll(/raise exception[\s\S]*?;/gi)].map((trecho) => trecho[0]);
    expect(raises.length).toBeGreaterThanOrEqual(4);
    for (const raise of raises) {
      exigir(raise, [/errcode\s*=\s*'P0001'/i, /detail\s*=\s*v_err_detail/i]);
      proibir(raise, [/\bhint\s*=/i]);
    }
  });
});

describe("migration 142: segurança e isolamento", () => {
  it.each(PAPEIS_SEM_EXECUTE)("REVOKE ALL da função para %s", (papel) => {
    exigir(sqlLimpo, [new RegExp(`revoke all on function ${ASSINATURA_ESCAPADA} from ${papel}`, "i")]);
  });

  it("nenhum GRANT é criado (nem EXECUTE)", () => {
    expect(comandosSql(sqlLimpo, "grant")).toEqual([]);
    proibir(sqlLimpo, [/grant\s+execute/i]);
  });

  it("o dono da função é postgres", () => {
    exigir(sqlLimpo, [
      new RegExp(`alter function ${ASSINATURA_ESCAPADA} owner to postgres`, "i"),
    ]);
  });

  it("sem trigger, policy nem DML de infraestrutura", () => {
    proibir(sqlLimpo, [
      /create\s+trigger/i,
      /create\s+policy/i,
      /\binsert\b/i,
      /\bupdate\b/i,
      /\bdelete\b/i,
      /alter table public\.app_maintenance_/i,
      /alter table public\.app_release_/i,
      /p_bypass\b/i,
    ]);
  });

  it("não toca tabelas de negócio nem avisa o PostgREST", () => {
    proibir(sqlLimpo, [
      "tab_pedidos", "tab_caixas", "tab_impressoras", "tab_impressoes_cozinha",
      /notify pgrst/i,
    ]);
  });
});

describe("migration 142: verificações finais que abortam a transação", () => {
  it("o postcheck 142 vem antes do COMMIT e a função não é executada", () => {
    exigir(sql, [/postcheck 142/i]);
    const posicaoPostcheck = sql.search(/postcheck 142/i);
    const posicaoCommit = sql.search(/^\s*commit\s*;/im);
    expect(posicaoCommit).toBeGreaterThan(posicaoPostcheck);
    proibir(sqlLimpo, [
      new RegExp(`perform\\s+public\\.${NOME_FUNCAO}`, "i"),
      new RegExp(`select\\s+public\\.${NOME_FUNCAO}`, "i"),
    ]);
  });

  it("confere assinatura, defaults, retorno void, volatile, security definer, dono e search_path", () => {
    exigir(sqlLimpo, [
      new RegExp(`to_regprocedure\\('public\\.${NOME_FUNCAO}\\(uuid,\\s*text\\)'\\)`),
      /p\.pronargs/,
      /p\.pronargdefaults/,
      /p\.provolatile/,
      /p\.prosecdef/,
      /p\.prorettype/,
      /pg_get_userbyid\(p\.proowner\)/,
      "search_path=public",
      /pronargs=% \(esperado 2\)/,
      /pronargdefaults=% \(esperado 2\)/,
      /return type deveria ser void/,
      /provolatile=% \(esperado v \/ VOLATILE\)/,
      /prosecdef deveria ser true/,
      /owner deveria ser postgres/,
    ]);
  });

  it("confirma que PUBLIC, anon, authenticated e service_role não têm EXECUTE", () => {
    exigir(sqlLimpo, [
      padraoChecagemDePrivilegio("anon"),
      padraoChecagemDePrivilegio("authenticated"),
      padraoChecagemDePrivilegio("service_role"),
    ]);
    proibir(sqlLimpo, [/has_function_privilege\(\s*'public'/]);
    exigir(sqlLimpo, ["aclexplode(", /grantee = 0/]);
    exigir(sql, [
      /anon NÃO deveria ter EXECUTE/i,
      /authenticated NÃO deveria ter EXECUTE/i,
      /service_role NÃO deveria ter EXECUTE/i,
      /PUBLIC \(grantee=0 no ACL\) NÃO deveria ter EXECUTE/i,
    ]);
  });
});

describe("migration 142: fora do escopo", () => {
  it("não traz token nem segredo escrito no arquivo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});
