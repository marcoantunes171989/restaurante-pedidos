import { describe, expect, it } from "vitest";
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

// Sentinela estrutural da migration 142: a função app_assert_business_write_allowed
// (cerca de manutenção sobre escritas de negócio) lida direto do SQL real —
// assinatura, snapshot único, matriz de fases, ordem de decisão, erro e ACL.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("142_maintenance_write_assert.sql");
const migration140 = lerMigracao("140_maintenance_state.sql").bruto;
const migration141 = lerMigracao("141_maintenance_operations.sql").bruto;

const FUNCAO = "app_assert_business_write_allowed";
const ASSINATURA_ACL = `public\\.${FUNCAO}\\(uuid,\\s*text\\)`;

const FASES_VALIDAS = [
  "NORMAL",
  "NOTICE",
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "SMOKE",
  "RECOVERING",
  "ABORTING",
  "FAILED",
  "CANCELED",
];
const FASES_LIBERADAS = ["NORMAL", "NOTICE", "CANCELED"];
const FASES_BLOQUEADAS = [
  "FENCING",
  "DRAINING",
  "QUIESCENT",
  "RELEASING",
  "SMOKE",
  "RECOVERING",
  "ABORTING",
  "FAILED",
];

const PAPEIS_SEM_EXECUTE = ["public", "anon", "authenticated", "service_role"];

// Corpo entre `as $$` e `$$;` da função.
function extrairCorpo(texto) {
  const achou = texto.match(
    new RegExp(`create function public\\.${FUNCAO}[\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;`, "i"),
  );
  expect(achou, "corpo da função 142 não encontrado").toBeTruthy();
  return achou[1];
}

// Todas as comparações `v_phase [not] in ( ... )`, na ordem em que aparecem.
function listasDeFase(corpo) {
  return [...corpo.matchAll(/v_phase\s+(not\s+)?in\s*\(([^)]*)\)/gi)].map((achou) => ({
    negated: Boolean(achou[1]),
    phases: [...achou[2].matchAll(/'([^']+)'/g)].map((valor) => valor[1]),
  }));
}

const corpo = extrairCorpo(sqlLimpo);

describe("migration 142 — existência e transação", () => {
  it("arquivo existe, é legível e é a única 142", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(142)).toEqual(["142_maintenance_write_assert.sql"]);
  });

  it("é transacional e o COMMIT é o último statement", () => {
    conferirTransacao(sql, sqlLimpo);
  });
});

describe("migration 142 — 140/141 intactas", () => {
  it.each([
    ["140", migration140, /create table public\.app_maintenance_state/i],
    ["141", migration141, /create table public\.app_maintenance_operations/i],
  ])("o arquivo da migration %s não conhece a função", (_numero, texto, criacao) => {
    exigir(texto, [criacao]);
    proibir(texto, [new RegExp(FUNCAO, "i")]);
  });

  it("precheck exige 140 e 141 e bloqueia função já existente", () => {
    exigir(sql, [/precheck 142/i]);
    exigirAntes(
      sql,
      ["precheck", /precheck 142/i],
      ["create function", new RegExp(`create function public\\.${FUNCAO}`, "i")],
    );
    exigir(sqlLimpo, [
      /app_maintenance_state não existe/i,
      /app_maintenance_operations não existe/i,
      new RegExp(`${FUNCAO} já existe`, "i"),
    ]);
  });
});

describe("migration 142 — assinatura da função", () => {
  const cabecalho = () => {
    const achou = sqlLimpo.match(
      new RegExp(`create function public\\.${FUNCAO}[\\s\\S]*?as \\$\\$`, "i"),
    );
    expect(achou, "cabeçalho da função não encontrado").toBeTruthy();
    return achou[0];
  };

  it("cria a função com assinatura exata, sem CREATE OR REPLACE", () => {
    exigir(sqlLimpo, [
      new RegExp(
        `create function public\\.${FUNCAO}\\s*\\(\\s*p_operation_id uuid default null\\s*,\\s*p_expected_operation_type text default null\\s*\\)`,
        "i",
      ),
    ]);
    proibir(sqlLimpo, [/create\s+or\s+replace/i]);
  });

  it("RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER search_path=public", () => {
    const topo = cabecalho();
    exigir(topo, [
      /returns void/i,
      /language plpgsql/i,
      /\bvolatile\b/i,
      /security definer/i,
      /set search_path\s*=\s*public/i,
    ]);
    proibir(topo, [/returns boolean/i]);
  });

  it("não adiciona parâmetros fora do contrato", () => {
    const achou = sqlLimpo.match(
      new RegExp(`create function public\\.${FUNCAO}\\s*\\(([\\s\\S]*?)\\)\\s*returns void`, "i"),
    );
    expect(achou, "lista de parâmetros não encontrada").toBeTruthy();
    const parametros = achou[1];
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

describe("migration 142 — snapshot único", () => {
  it("lê state e operation num único SELECT com LEFT JOIN e INTO STRICT", () => {
    expect(corpo.match(/\bselect\b/gi) || []).toHaveLength(1);
    exigir(corpo, [
      /into\s+strict/i,
      /from public\.app_maintenance_state as s\s+left join public\.app_maintenance_operations as o/i,
      /on o\.id\s*=\s*p_operation_id/i,
      /where s\.scope\s*=\s*'global'/i,
    ]);
  });

  it("projeta colunas qualificadas de state e operation no mesmo statement", () => {
    exigir(
      corpo,
      [
        "s.phase",
        "s.epoch",
        "s.fence_effective_at",
        "o.id",
        "o.operation_type",
        "o.status",
        "o.maintenance_epoch",
        "o.started_at",
        "o.expires_at",
      ],
    );
  });

  it("converte NO_DATA_FOUND e TOO_MANY_ROWS no erro canônico", () => {
    exigir(corpo, [/when no_data_found or too_many_rows/i]);
    const tratador = corpo.match(/when no_data_found or too_many_rows then([\s\S]*?)end;/i);
    expect(tratador, "handler de STRICT não encontrado").toBeTruthy();
    exigir(tratador[1], [/errcode\s*=\s*'P0001'/i, /detail\s*=\s*v_err_detail/i]);
  });
});

describe("migration 142 — matriz de fases", () => {
  it("declara 11 fases válidas, 3 liberadas e 8 bloqueadas", () => {
    expect(FASES_VALIDAS).toHaveLength(11);
    expect(FASES_LIBERADAS).toHaveLength(3);
    expect(FASES_BLOQUEADAS).toHaveLength(8);
    expect(listasDeFase(corpo)).toEqual([
      { negated: true, phases: FASES_VALIDAS },
      { negated: false, phases: FASES_LIBERADAS },
      { negated: true, phases: FASES_BLOQUEADAS },
    ]);
  });

  it("não compara fase lexicalmente", () => {
    proibir(corpo, [
      /v_phase\s*[<>]=?/,
      /s\.phase\s*[<>]=?/,
      /order by\s+[\s\S]{0,40}phase/i,
      /localecompare/i,
    ]);
  });
});

describe("migration 142 — ordem de decisão", () => {
  it("snapshot, integridade, liberação, fence, grandfather da transação e da operação, erro", () => {
    const pos = (padrao) => corpo.search(padrao);
    const strict = pos(/into\s+strict/i);
    const integridade = pos(/v_phase not in/i);
    const liberacao = pos(/v_phase in \(/i);
    const epochDoFence = pos(/v_epoch\s*<\s*1/i);
    const dataDoFence = pos(/v_fence_effective_at is null/i);
    const grandfatherTx = pos(/transaction_timestamp\s*\(\s*\)\s*<\s*v_fence_effective_at/i);
    const grandfatherOp = pos(/v_op_epoch\s*=\s*v_epoch\s*-\s*1/i);

    expect(strict).toBeGreaterThan(-1);
    expect(integridade).toBeGreaterThan(strict);
    expect(liberacao).toBeGreaterThan(integridade);
    expect(epochDoFence).toBeGreaterThan(liberacao);
    expect(dataDoFence).toBeGreaterThan(liberacao);
    expect(grandfatherTx).toBeGreaterThan(epochDoFence);
    expect(grandfatherOp).toBeGreaterThan(grandfatherTx);
    expect((corpo.match(/raise exception/gi) || []).length).toBeGreaterThanOrEqual(4);
    expect(corpo.lastIndexOf("raise exception")).toBeGreaterThan(grandfatherOp);
  });
});

describe("migration 142 — grandfathers e regras de operação", () => {
  it("compara transaction_timestamp < fence, sem statement_timestamp nem now", () => {
    exigir(corpo, [/transaction_timestamp\s*\(\s*\)\s*<\s*v_fence_effective_at/i]);
    proibir(corpo, [/transaction_timestamp\s*\(\s*\)\s*<=/, /statement_timestamp\s*\(/i, /\bnow\s*\(/i]);
  });

  it("usa clock_timestamp somente para expires_at", () => {
    expect(corpo.match(/clock_timestamp\s*\(\s*\)/gi) || []).toHaveLength(1);
    exigir(corpo, [/v_op_expires_at\s*>\s*clock_timestamp\s*\(\s*\)/i]);
  });

  it("exige IN_FLIGHT, tipo, epoch N-1 e started_at antes do fence", () => {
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

  it("não consulta operation_key nem exige heartbeat", () => {
    proibir(corpo, [/operation_key/i, /heartbeat/i]);
  });
});

describe("migration 142 — contrato de erro", () => {
  it("expõe P0001, mensagem canônica, MAINTENANCE_FENCE_ACTIVE e nenhum HINT", () => {
    exigir(corpo, [
      /errcode\s*=\s*'P0001'/i,
      "Manutenção em andamento. Novas operações estão temporariamente pausadas.",
      "MAINTENANCE_FENCE_ACTIVE",
    ]);
    proibir(corpo, [/\bhint\s*=/i]);
  });

  it("todo RAISE EXCEPTION usa P0001 e DETAIL v_err_detail, sem HINT", () => {
    const raises = [...corpo.matchAll(/raise exception[\s\S]*?;/gi)].map((achou) => achou[0]);
    expect(raises.length).toBeGreaterThanOrEqual(4);
    for (const raise of raises) {
      exigir(raise, [/errcode\s*=\s*'P0001'/i, /detail\s*=\s*v_err_detail/i]);
      proibir(raise, [/\bhint\s*=/i]);
    }
  });
});

describe("migration 142 — segurança e isolamento", () => {
  it.each(PAPEIS_SEM_EXECUTE)("faz REVOKE ALL da função de %s", (papel) => {
    exigir(sqlLimpo, [new RegExp(`revoke all on function ${ASSINATURA_ACL} from ${papel}`, "i")]);
  });

  it("não concede EXECUTE e não cria GRANT algum", () => {
    expect(comandosSql(sqlLimpo, "grant")).toEqual([]);
    proibir(sqlLimpo, [/grant\s+execute/i]);
  });

  it("define owner postgres", () => {
    exigir(sqlLimpo, [
      new RegExp(`alter function ${ASSINATURA_ACL} owner to postgres`, "i"),
    ]);
  });

  it("não cria trigger, policy, nem DML de infra", () => {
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

  it("não toca tabelas de negócio nem notifica o PostgREST", () => {
    proibir(sqlLimpo, [
      "tab_pedidos",
      "tab_caixas",
      "tab_impressoras",
      "tab_impressoes_cozinha",
      /notify pgrst/i,
    ]);
  });
});

describe("migration 142 — postchecks fail-closed", () => {
  it("possui postcheck 142 antes do COMMIT e não executa a função", () => {
    exigir(sql, [/postcheck 142/i]);
    const posPostcheck = sql.search(/postcheck 142/i);
    const posCommit = sql.search(/^\s*commit\s*;/im);
    expect(posCommit).toBeGreaterThan(posPostcheck);
    proibir(sqlLimpo, [
      new RegExp(`perform\\s+public\\.${FUNCAO}`, "i"),
      new RegExp(`select\\s+public\\.${FUNCAO}`, "i"),
    ]);
  });

  it("valida assinatura, defaults, void, volatile, security definer, owner e search_path", () => {
    exigir(sqlLimpo, [
      new RegExp(`to_regprocedure\\('public\\.${FUNCAO}\\(uuid,\\s*text\\)'\\)`),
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

  it("nega EXECUTE de PUBLIC, anon, authenticated e service_role", () => {
    const tem = (papel) =>
      new RegExp(
        `has_function_privilege\\('${papel}',\\s*'public\\.${FUNCAO}\\(uuid,\\s*text\\)',\\s*'execute'\\)`,
      );
    exigir(sqlLimpo, [tem("anon"), tem("authenticated"), tem("service_role")]);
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

describe("migration 142 — proibições de escopo", () => {
  it("não contém token ou segredo hardcoded", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});
