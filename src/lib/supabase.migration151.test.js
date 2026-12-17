import { describe, expect, it } from "vitest";
import {
  SEGREDOS_PROIBIDOS,
  arquivosDaMigracao,
  conferirTransacao,
  exigir,
  exigirEmOrdem,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";
import {
  assinaturaComoRegex,
  contar,
  criaFuncao,
  donoPostgres,
  extrairFuncao,
  funcoesCriadas,
  posicaoDe,
  revogaTodos,
} from "./testeFuncoesSql.js";

// Sentinela estrutural da migration 151 (onboarding no registro de operações):
// confere, no SQL real, as 6 RPCs de onboarding, o row lock das três que
// escrevem dados comerciais, a ACL só para authenticated e o escopo fechado.
const { bruto: sql, limpo } = lerMigracao("151_onboarding_operation_registry_integration.sql");
const migration124 = lerMigracao("124_catalogo_admin_seguro.sql").bruto;
const migration149 = lerMigracao("149_maintenance_operation_lifecycle_canceled.sql").bruto;
const migration150 = lerMigracao("150_maintenance_operation_registry_core.sql").bruto;

// Contrato público das 6 RPCs (tipos dos argumentos, parâmetros e retorno).
const CONTRATO = [
  {
    nome: "app_onboarding_criar_loja",
    args: "text, text, text, text, text, text, text",
    params: [
      ["p_nome", "text"],
      ["p_prefixo", "text"],
      ["p_plano", "text"],
      ["p_email_responsavel", "text"],
      ["p_documento", "text"],
      ["p_modo_uso", "text"],
      ["p_logo_url", "text"],
    ],
    ret: "jsonb",
  },
  {
    nome: "app_onboarding_criar_categoria",
    args: "uuid, bigint, text, bigint, bigint, integer",
    params: [
      ["p_operation_id", "uuid"],
      ["p_loja_id", "bigint"],
      ["p_nome", "text"],
      ["p_setor_id", "bigint"],
      ["p_impressora_id", "bigint"],
      ["p_ordem", "integer"],
    ],
    ret: "jsonb",
  },
  {
    nome: "app_onboarding_seed_formas_pagamento",
    args: "uuid, bigint",
    params: [
      ["p_operation_id", "uuid"],
      ["p_loja_id", "bigint"],
    ],
    ret: "void",
  },
  {
    nome: "app_onboarding_salvar_emitente",
    args: "uuid, bigint, jsonb",
    params: [
      ["p_operation_id", "uuid"],
      ["p_loja_id", "bigint"],
      ["p_dados", "jsonb"],
    ],
    ret: "jsonb",
  },
  {
    nome: "app_onboarding_finish",
    args: "uuid, bigint, boolean",
    params: [
      ["p_operation_id", "uuid"],
      ["p_loja_id", "bigint"],
      ["p_success", "boolean"],
    ],
    ret: "void",
  },
  {
    nome: "app_onboarding_cancel",
    args: "uuid, bigint",
    params: [
      ["p_operation_id", "uuid"],
      ["p_loja_id", "bigint"],
    ],
    ret: "void",
  },
];

const TODAS = CONTRATO.map((fn) => fn.nome);
const ESCRITORAS = [
  "app_onboarding_criar_categoria",
  "app_onboarding_seed_formas_pagamento",
  "app_onboarding_salvar_emitente",
];
const ENCERRAMENTO = ["app_onboarding_finish", "app_onboarding_cancel"];

const funcoes = Object.fromEntries(TODAS.map((nome) => [nome, extrairFuncao(limpo, nome)]));
const corpoDe = (nome) => funcoes[nome].corpo;

// A mutação comercial que cada escritora faz (precisa vir depois do assert).
const MUTACAO_COMERCIAL = {
  app_onboarding_criar_categoria: /return\s+public\.app_criar_categoria\s*\(/i,
  app_onboarding_seed_formas_pagamento: /insert\s+into\s+public\.tab_formas_pagamento/i,
  app_onboarding_salvar_emitente: /insert\s+into\s+public\.loja_fiscal_emitente/i,
};

// Predicados que a trava da operação precisa conter, na ordem em que aparecem.
const PREDICADOS_DA_OPERACAO = [
  /o\.id\s*=\s*p_operation_id/i,
  /o\.operation_type\s*=\s*'ONBOARDING'/i,
  /o\.status\s*=\s*'IN_FLIGHT'/i,
];
const CHAVE_DA_OPERACAO = /o\.operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*p_loja_id(?::\s*text)?/i;
const TTL_FUTURO = /o\.expires_at\s*>\s*clock_timestamp\s*\(\)/i;

const TRAVA_DA_OPERACAO =
  /perform\s+1\s+from\s+public\.app_maintenance_operations\s+o\s+where[\s\S]*?for\s+update/i;

// Único `perform 1 ... for update` do corpo; devolve o texto da trava.
function travaDaOperacao(corpo, nome) {
  expect(contar(corpo, TRAVA_DA_OPERACAO), `${nome}: esperava 1 PERFORM ... FOR UPDATE`).toBe(1);
  return corpo.match(TRAVA_DA_OPERACAO)[0];
}

const CHAMADA_FINISH =
  /perform\s+public\.app_maintenance_operation_finish_internal\s*\(\s*p_operation_id\s*,\s*'ONBOARDING'\s*,\s*p_success\s*\)/i;
const CHAMADA_CANCEL =
  /perform\s+public\.app_maintenance_operation_cancel_internal\s*\(\s*p_operation_id\s*,\s*'ONBOARDING'\s*\)/i;

const CORE_E_LEGADAS = [
  "app_maintenance_operation_begin_internal",
  "app_maintenance_operation_finish_internal",
  "app_maintenance_operation_cancel_internal",
  "app_assert_business_write_allowed",
];

describe("migration 151 — existência e transação", () => {
  it("o arquivo 151 existe, é legível e é único", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(151)).toEqual([
      "151_onboarding_operation_registry_integration.sql",
    ]);
  });

  it("é transacional e o COMMIT é o último statement", () => {
    conferirTransacao(sql, limpo);
  });

  it("não redefine o core da 150 nem o assert da 142, e os arquivos 149/150 seguem únicos", () => {
    exigir(migration149, [/canceled_at timestamptz null/i]);
    exigir(migration150, [/create function public\.app_maintenance_operation_begin_internal/i]);
    proibir(
      limpo,
      CORE_E_LEGADAS.map((nome) => criaFuncao(nome, { prefixo: true })),
    );
    expect(arquivosDaMigracao(149)).toEqual(["149_maintenance_operation_lifecycle_canceled.sql"]);
    expect(arquivosDaMigracao(150)).toEqual(["150_maintenance_operation_registry_core.sql"]);
  });
});

describe("migration 151 — precheck fail-closed", () => {
  it("o precheck 151 vem antes das 6 CREATE FUNCTION", () => {
    exigirEmOrdem(sql, [
      ["precheck 151", /precheck 151/i],
      ["criação da primeira RPC", /create function public\.app_onboarding_criar_loja/i],
    ]);
  });

  it("exige o core privado 150, o assert 142 e as RPCs legadas 124", () => {
    exigir(limpo, [
      /app_maintenance_operation_begin_internal\(text\) não existe \(migration 150 ausente\)/i,
      /app_assert_business_write_allowed\(uuid,\s*text\) não existe/i,
      /app_criar_loja\(text, text, text, text, text, text, text\) não existe/i,
      /app_criar_categoria\(bigint, text, bigint, bigint, integer\) não existe/i,
    ]);
  });

  it("bloqueia colisão de nome das 6 RPCs antes de criá-las", () => {
    exigir(limpo, [/colisão — alguma das 6 RPCs de onboarding já existe/i]);
    exigir(
      limpo,
      TODAS.map((nome) => `'${nome}'`),
    );
  });

  it("não usa CREATE OR REPLACE", () => {
    proibir(limpo, [/create\s+or\s+replace\s+function/i]);
  });
});

describe("migration 151 — exatamente 6 RPCs de onboarding", () => {
  it("cria as 6 funções esperadas e nenhuma a mais", () => {
    const criadas = funcoesCriadas(limpo);
    expect(criadas).toHaveLength(6);
    expect(new Set(criadas)).toEqual(new Set(TODAS));
  });

  it.each(CONTRATO)("$nome: retorno e parâmetros tipados batem com o contrato", (fn) => {
    const { cabeca } = funcoes[fn.nome];
    exigir(cabeca, [new RegExp(`returns ${fn.ret}`, "i")]);
    exigir(
      cabeca,
      fn.params.map(([nome, tipo]) => new RegExp(`${nome}\\s+${tipo}\\b`, "i")),
    );
  });

  it.each(TODAS)("%s: plpgsql volátil, SECURITY DEFINER e search_path=public", (nome) => {
    exigir(funcoes[nome].cabeca, [
      /language plpgsql/i,
      /\bvolatile\b/i,
      /security definer/i,
      /set search_path\s*=\s*public/i,
    ]);
  });

  it("não substitui nem derruba as RPCs legadas app_criar_loja e app_criar_categoria", () => {
    proibir(limpo, [
      criaFuncao("app_criar_loja"),
      criaFuncao("app_criar_categoria"),
      /drop\s+function\s+public\.app_criar_loja/i,
      /drop\s+function\s+public\.app_criar_categoria/i,
    ]);
    exigir(migration124, [
      /create or replace function public\.app_criar_loja\s*\(/i,
      /create or replace function public\.app_criar_categoria\s*\(/i,
    ]);
  });
});

describe("migration 151 — app_onboarding_criar_loja", () => {
  const corpo = corpoDe("app_onboarding_criar_loja");

  it("abre a operação ONBOARDING antes de chamar app_criar_loja", () => {
    exigirEmOrdem(corpo, [
      ["begin_internal", /app_maintenance_operation_begin_internal\s*\(\s*'ONBOARDING'\s*\)/i],
      ["app_criar_loja", /public\.app_criar_loja\s*\(/i],
    ]);
  });

  it("reaproveita a RPC app_criar_loja, sem duplicar o INSERT nem capturar exceção", () => {
    exigir(corpo, [/v_loja\s*:=\s*public\.app_criar_loja\s*\(/i]);
    proibir(corpo, [/insert\s+into\s+public\.tab_lojas/i, /exception\s+when/i]);
    expect(contar(corpo, /public\.app_criar_loja\s*\(/i)).toBe(1);
  });

  it("vincula a operation_key à loja devolvida e exige exatamente 1 linha", () => {
    exigir(corpo, [
      /v_loja_id\s*:=\s*\(v_loja->>'id'\)::bigint/i,
      /operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*v_loja_id(?::\s*text)?/i,
      /get diagnostics v_row_count\s*=\s*row_count/i,
      /if\s+v_row_count\s*<>\s*1\s+then/i,
    ]);
  });

  it("devolve o JSON da loja acrescido de operation_id", () => {
    exigir(corpo, [
      /return v_loja\s*\|\|\s*jsonb_build_object\(\s*'operation_id'\s*,\s*v_operation_id\s*\)/i,
    ]);
  });

  it("reproduz a autorização de SUPER ADMIN de app_criar_loja", () => {
    exigir(corpo, [/super_admin_required/, /app_caller_email\s*\(\)/]);
  });
});

describe.each(ESCRITORAS)("migration 151 — escritora %s", (nome) => {
  const corpo = corpoDe(nome);

  it("valida id, tipo, status e chave da operação antes de escrever", () => {
    exigir(corpo, [...PREDICADOS_DA_OPERACAO, CHAVE_DA_OPERACAO]);
  });

  it("exige TTL futuro (expires_at > clock_timestamp)", () => {
    exigir(corpo, [TTL_FUTURO]);
  });

  it("chama app_assert_business_write_allowed(p_operation_id, 'ONBOARDING') uma vez", () => {
    expect(contar(corpo, /app_assert_business_write_allowed/i)).toBe(1);
    exigir(corpo, [
      /perform\s+public\.app_assert_business_write_allowed\s*\(\s*p_operation_id\s*,\s*'ONBOARDING'\s*\)/i,
    ]);
  });

  it("trava a linha da operação com FOR UPDATE simples, com todo o predicado", () => {
    const trava = travaDaOperacao(corpo, nome);
    exigir(trava, [
      /\bfor\s+update\b/i,
      ...PREDICADOS_DA_OPERACAO,
      /o\.operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*p_loja_id::text/i,
      TTL_FUTURO,
    ]);
    proibir(trava, [/skip\s+locked/i, /nowait/i, /key\s+share/i]);
  });

  it("segue a ordem SUPER ADMIN, FOR UPDATE, assert e só então a mutação comercial", () => {
    exigirEmOrdem(corpo, [
      ["SUPER ADMIN", /super_admin_required/],
      ["FOR UPDATE", /\bfor\s+update\b/i],
      ["assert", /app_assert_business_write_allowed/i],
      ["mutação comercial", MUTACAO_COMERCIAL[nome]],
    ]);
  });

  it("falha fechado (OPERATION_NOT_IN_FLIGHT) se a linha travada não existir mais", () => {
    const aposTrava = corpo.slice(posicaoDe(corpo, /\bfor\s+update\b/i, "FOR UPDATE"));
    const posNotFound = posicaoDe(aposTrava, /if\s+not\s+found\s+then/i, "IF NOT FOUND");
    const posAssert = posicaoDe(aposTrava, /app_assert_business_write_allowed/i, "assert");
    expect(posAssert).toBeGreaterThan(posNotFound);
    exigir(aposTrava.slice(posNotFound, posAssert), [/ONBOARDING_OPERATION_NOT_IN_FLIGHT/]);
  });

  it("não usa EXISTS sem trava, advisory lock, GUC, KEY SHARE, SKIP LOCKED nem NOWAIT", () => {
    proibir(corpo, [
      /if\s+not\s+exists/i,
      /pg_advisory/i,
      /set_config\s*\(/i,
      /current_setting\s*\(/i,
      /for\s+key\s+share/i,
      /skip\s+locked/i,
      /\bnowait\b/i,
    ]);
  });

  it("mantém a trava até o fim da transação (um só FOR UPDATE, sem COMMIT/ROLLBACK/unlock)", () => {
    proibir(corpo, [/\bcommit\s*;/i, /\brollback\s*;/i, /pg_advisory_unlock/i]);
    expect(contar(corpo, /\bfor\s+update\b/i)).toBe(1);
  });
});

describe("migration 151 — conteúdo próprio de cada escritora", () => {
  it("categoria chama a app_criar_categoria existente, sem INSERT manual", () => {
    const corpo = corpoDe("app_onboarding_criar_categoria");
    exigir(corpo, [/return\s+public\.app_criar_categoria\s*\(/i]);
    proibir(corpo, [/insert\s+into\s+public\.tab_categorias/i]);
    expect(contar(corpo, /public\.app_criar_categoria\s*\(/i)).toBe(1);
  });

  it("seed insere o conjunto padrão do frontend, sem retry nem idempotência artificial", () => {
    const corpo = corpoDe("app_onboarding_seed_formas_pagamento");
    exigir(corpo, [
      /insert\s+into\s+public\.tab_formas_pagamento/i,
      /'Dinheiro'\s*,\s*'dinheiro'\s*,\s*true\s*,\s*p_loja_id/i,
      /'Cartão de Crédito'\s*,\s*'cartao_credito'\s*,\s*false\s*,\s*p_loja_id/i,
      /'Cartão de Débito'\s*,\s*'cartao_debito'\s*,\s*false\s*,\s*p_loja_id/i,
      /'PIX'\s*,\s*'pix'\s*,\s*false\s*,\s*p_loja_id/i,
    ]);
    proibir(corpo, [/on conflict/i, /retry/i]);
    expect(contar(corpo, /insert\s+into\s+public\.tab_formas_pagamento/i)).toBe(1);
  });

  it("emitente não aceita loja_id vindo do jsonb e grava com a loja do parâmetro", () => {
    const corpo = corpoDe("app_onboarding_salvar_emitente");
    proibir(corpo, [
      /p_dados\s*->>\s*'loja_id'/i,
      /p_dados\s*->>\s*'lojaId'/i,
      /jsonb_populate_record/i,
      /nfce_prox_numero\s*=/i,
    ]);
    exigir(corpo, [
      /-\s*'loja_id'/i,
      /values\s*\(\s*p_loja_id\s*,/i,
      /on conflict\s*\(\s*loja_id\s*\)\s*do update/i,
    ]);
  });
});

describe("migration 151 — comparação entre as travas", () => {
  it("exatamente as 3 escritoras comerciais usam FOR UPDATE", () => {
    const comTrava = TODAS.filter((nome) => /\bfor\s+update\b/i.test(corpoDe(nome)));
    expect(comTrava).toEqual(ESCRITORAS);
  });

  it("as 3 escritoras serializam na mesma linha de app_maintenance_operations", () => {
    const travas = new Set(
      ESCRITORAS.map((nome) =>
        travaDaOperacao(corpoDe(nome), nome).replace(/\s+/g, " ").toLowerCase(),
      ),
    );
    expect(travas.size).toBe(1);
    const [trava] = travas;
    exigir(trava, [/o\.id = p_operation_id/, /for update/]);
  });

  it("criar_loja não ganha a trava de escritora e liga a chave depois de criar a loja", () => {
    const corpo = corpoDe("app_onboarding_criar_loja");
    proibir(corpo, [/\bfor\s+update\b/i, /if\s+not\s+exists/i]);
    exigirEmOrdem(corpo, [
      ["begin_internal", /app_maintenance_operation_begin_internal\s*\(\s*'ONBOARDING'\s*\)/i],
      ["app_criar_loja", /public\.app_criar_loja\s*\(/i],
      ["vínculo da chave", /operation_key\s*=\s*'ONBOARDING:loja:'\s*\|\|\s*v_loja_id::text/i],
    ]);
  });
});

describe.each(ENCERRAMENTO)("migration 151 — encerramento %s", (nome) => {
  const corpo = corpoDe(nome);

  it("valida id, tipo, status e chave, mas não exige TTL nem assert", () => {
    exigir(corpo, [...PREDICADOS_DA_OPERACAO, CHAVE_DA_OPERACAO, /if\s+not\s+exists/i]);
    proibir(corpo, [
      /\bfor\s+update\b/i,
      /clock_timestamp\s*\(/i,
      /expires_at\s*>/i,
      /app_assert_business_write_allowed/i,
    ]);
  });
});

describe("migration 151 — delegação ao core 150", () => {
  it("finish chama finish_internal(ONBOARDING, p_success)", () => {
    exigir(corpoDe("app_onboarding_finish"), [CHAMADA_FINISH]);
  });

  it("cancel chama cancel_internal(ONBOARDING)", () => {
    exigir(corpoDe("app_onboarding_cancel"), [CHAMADA_CANCEL]);
  });
});

describe("migration 151 — ACL e dono", () => {
  const assinatura = (fn) => `${fn.nome}\\(${assinaturaComoRegex(fn.args)}\\)`;

  it.each(CONTRATO)("$nome: REVOKE ALL de PUBLIC, anon e service_role", (fn) => {
    exigir(limpo, revogaTodos(["public", "anon", "service_role"], assinatura(fn)));
  });

  it("concede EXECUTE somente a authenticated, nas 6 funções", () => {
    expect(
      contar(limpo, /grant execute on function public\.app_onboarding_\w+\([^)]+\)\s+to authenticated/i),
    ).toBe(6);
    proibir(limpo, [
      /grant execute[^;]*to anon/i,
      /grant execute[^;]*to public/i,
      /grant execute[^;]*to service_role/i,
    ]);
  });

  it.each(CONTRATO)("$nome: dono é postgres", (fn) => {
    exigir(limpo, [donoPostgres(assinatura(fn))]);
  });

  it("o postcheck cobre SECURITY DEFINER, search_path, dono e a ACL de cada papel", () => {
    exigir(limpo, [
      /deveria ser SECURITY DEFINER/i,
      /proconfig deveria conter search_path=public/i,
      /owner deveria ser postgres/i,
      /authenticated deveria ter EXECUTE/i,
      /anon NÃO deveria ter EXECUTE/i,
      /service_role NÃO deveria ter EXECUTE/i,
      /PUBLIC \(grantee=0 no ACL\) NÃO deveria ter EXECUTE/i,
    ]);
  });
});

describe("migration 151 — proibições de escopo", () => {
  it("não muda esquema, índice, trigger, RLS, policy nem publication", () => {
    proibir(limpo, [
      /alter\s+table/i,
      /add\s+column/i,
      /drop\s+column/i,
      /create\s+(unique\s+)?index/i,
      /drop\s+index/i,
      /create\s+trigger/i,
      /drop\s+trigger/i,
      /enable row level security/i,
      /disable row level security/i,
      /create\s+policy/i,
      /drop\s+policy/i,
      /alter\s+publication/i,
    ]);
  });

  it("não cria RPC genérica de operation registry", () => {
    proibir(limpo, [
      criaFuncao("app_maintenance_operation_begin"),
      criaFuncao("app_maintenance_operation_finish"),
      criaFuncao("app_maintenance_operation_cancel"),
      criaFuncao("app_operation_", { prefixo: true }),
    ]);
    exigir(limpo, [/RPC genérica de operation registry não é permitida/i]);
  });

  it("não cria renew/extend nem TTL configurável pelo chamador", () => {
    proibir(limpo, [
      /\bp_ttl\b/i,
      /\bp_expires\b/i,
      /\bp_renew\b/i,
      /\bp_extend\b/i,
      /create\s+function[\s\S]{0,80}(renew|extend|touch)/i,
    ]);
  });

  it("não contém token nem segredo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});
