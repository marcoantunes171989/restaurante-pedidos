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
  assinaturaComoRegex,
  concedeExecute,
  contar,
  contarControleTransacao,
  criaFuncao,
  donoPostgres,
  extrairFuncao,
  funcoesCriadas,
  posicaoDe,
  revogaTodos,
} from "./testeFuncoesSql.js";

// Sentinela estrutural da migration 152 (checkout no registro de operações):
// a tabela de claims por pedido, as 5 RPCs do caixa, a autoridade financeira
// calculada no servidor (nada do payload do cliente vale) e a ACL authenticated.
const { bruto: sql, limpo } = lerMigracao("152_checkout_operation_registry_integration.sql");
const migration142 = lerMigracao("142_maintenance_write_assert.sql").bruto;
const migration150 = lerMigracao("150_maintenance_operation_registry_core.sql").bruto;
const migration151 = lerMigracao("151_onboarding_operation_registry_integration.sql").bruto;

const CONTRATO = [
  {
    nome: "app_checkout_begin",
    args: "bigint, text[]",
    params: [
      ["p_loja_id", "bigint"],
      ["p_pedido_ids", "text\\[\\]"],
    ],
  },
  {
    nome: "app_checkout_commit",
    args: "uuid, jsonb",
    params: [
      ["p_operation_id", "uuid"],
      ["p_payload", "jsonb"],
    ],
  },
  {
    nome: "app_checkout_status",
    args: "uuid, bigint, text[]",
    params: [
      ["p_operation_id", "uuid"],
      ["p_loja_id", "bigint"],
      ["p_pedido_ids", "text\\[\\]"],
    ],
  },
  { nome: "app_checkout_fail", args: "uuid", params: [["p_operation_id", "uuid"]] },
  { nome: "app_checkout_cancel", args: "uuid", params: [["p_operation_id", "uuid"]] },
];
// Todas devolvem jsonb.

const CHECKOUT = CONTRATO.map((fn) => fn.nome);
const ONBOARDING = [
  "app_onboarding_criar_loja",
  "app_onboarding_criar_categoria",
  "app_onboarding_seed_formas_pagamento",
  "app_onboarding_salvar_emitente",
  "app_onboarding_finish",
  "app_onboarding_cancel",
];

const funcoes = Object.fromEntries(CHECKOUT.map((nome) => [nome, extrairFuncao(limpo, nome)]));
const corpoDe = (nome) => funcoes[nome].corpo;
const corpoBegin = corpoDe("app_checkout_begin");
const corpoCommit = corpoDe("app_checkout_commit");

const TABELA = "public\\.app_checkout_operation_pedidos";
const BLOCO_TABELA = new RegExp(`create table ${TABELA}\\s*\\(([\\s\\S]*?)\\);`, "i");

// Padrões repetidos entre as seções do commit.
const TRAVA_PEDIDOS = /from\s+public\.tab_pedidos[\s\S]*?order by p\.id asc\s+for update/i;
const TRAVA_OPERACAO = /from\s+public\.app_maintenance_operations o[\s\S]*?for update/i;
const TRAVA_PRODUTOS = /from\s+public\.tab_produtos pr[\s\S]*?order by pr\.id asc\s+for update/i;
const OPERACAO_COMPLETED = /v_op\.status\s*=\s*'COMPLETED'/i;
const INSERT_PAGAMENTO = /insert\s+into\s+public\.tab_pagamentos/i;
const INSERT_CAIXA_MOV = /insert\s+into\s+public\.tab_caixa_mov/i;
const INSERT_FIDELIDADE = /insert\s+into\s+public\.tab_fidelidade_transacoes/i;
const DIGEST_SHA256 =
  /encode\(\s*extensions\.digest\(\s*v_joined\s*,\s*'sha256'\s*\)\s*,\s*'hex'\s*\)/i;
const SEM_TTL = [/clock_timestamp\s*\(/i, /expires_at\s*>/i, /app_assert_business_write_allowed/i];

describe("migration 152 — existência e transação", () => {
  it("o arquivo 152 existe, é legível e é único", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(152)).toEqual(["152_checkout_operation_registry_integration.sql"]);
  });

  it("tem exatamente 1 BEGIN e 1 COMMIT, nenhum ROLLBACK, e termina no COMMIT", () => {
    expect(contarControleTransacao(limpo)).toEqual({ begin: 1, commit: 1, rollback: 0 });
    exigir(sql, [/^\s*begin\s*;/im, /^\s*commit\s*;/im]);
    expect(terminaEmCommit(limpo)).toBe(true);
  });

  it("preserva a 151 e não redefine nenhuma função de onboarding", () => {
    exigir(migration151, [
      /create function public\.app_onboarding_criar_loja/i,
      /create function public\.app_onboarding_cancel/i,
    ]);
    expect(arquivosDaMigracao(151)).toEqual([
      "151_onboarding_operation_registry_integration.sql",
    ]);
    proibir(
      limpo,
      ONBOARDING.map((nome) => criaFuncao(nome)),
    );
  });
});

describe("migration 152 — precheck fail-closed", () => {
  it("o precheck 152 vem antes da claim table e das RPCs", () => {
    exigirEmOrdem(sql, [
      ["precheck 152", /precheck 152/i],
      ["claim table", /create table public\.app_checkout_operation_pedidos/i],
      ["primeira RPC", /create function public\.app_checkout_begin/i],
    ]);
  });

  it("exige core 150, assert 142, digest SHA256 e os writers comerciais", () => {
    exigir(limpo, [
      /app_maintenance_operation_begin_internal\(text\) não existe \(migration 150 ausente\)/i,
      /app_assert_business_write_allowed\(uuid,\s*text\) não existe/i,
      /extensions\.digest\(text, text\)/i,
      /cupom_consumir\(8 args\) não existe/i,
      /app_pedido_marcar_pago\(text, text, text\) não existe/i,
      /app_baixar_estoque_produto\(bigint, jsonb\) não existe/i,
    ]);
  });

  it("bloqueia colisão da claim table e das 5 RPCs", () => {
    exigir(limpo, [
      /colisão — public\.app_checkout_operation_pedidos já existe/i,
      /colisão — alguma das 5 RPCs de checkout já existe/i,
      ...CHECKOUT.map((nome) => `'${nome}'`),
    ]);
  });

  it("não usa CREATE OR REPLACE", () => {
    proibir(limpo, [/create\s+or\s+replace\s+function/i, /create\s+or\s+replace\s+table/i]);
  });
});

describe("migration 152 — claim table", () => {
  const colunas = limpo.match(BLOCO_TABELA)?.[1] ?? "";

  it("cria só a tabela app_checkout_operation_pedidos", () => {
    const tabelas = [...limpo.matchAll(/create table public\.(\w+)/gi)].map((par) => par[1]);
    expect(tabelas).toEqual(["app_checkout_operation_pedidos"]);
    expect(limpo.match(BLOCO_TABELA), "bloco da claim table não encontrado").toBeTruthy();
  });

  it("usa os tipos comprovados das colunas", () => {
    exigir(colunas, [
      /operation_id\s+uuid\s+not null/i,
      /loja_id\s+bigint\s+not null/i,
      /pedido_id\s+text\s+not null/i,
      /claimed_at\s+timestamptz\s+not null/i,
    ]);
  });

  it("a chave primária é (operation_id, pedido_id)", () => {
    exigir(limpo, [/primary key\s*\(\s*operation_id\s*,\s*pedido_id\s*\)/i]);
  });

  it("referencia o registro de operações e não tem unique global de pedido", () => {
    exigir(limpo, [/references public\.app_maintenance_operations\s*\(\s*id\s*\)/i]);
    proibir(colunas, [
      /unique\s*\(\s*pedido_id\s*\)/i,
      /unique\s*\(\s*loja_id\s*,\s*pedido_id\s*\)/i,
    ]);
  });

  it("tem índice de busca por (loja_id, pedido_id)", () => {
    exigir(limpo, [
      new RegExp(
        `create index app_checkout_operation_pedidos_loja_pedido_idx\\s+on ${TABELA}\\s*\\(\\s*loja_id\\s*,\\s*pedido_id\\s*\\)`,
        "i",
      ),
    ]);
  });

  it("liga RLS e não cria policy para o cliente", () => {
    exigir(limpo, [new RegExp(`alter table ${TABELA} enable row level security`, "i"), /não deve ter policies/i]);
    proibir(limpo, [/create\s+policy/i]);
  });

  it.each(["public", "anon", "authenticated", "service_role"])(
    "revoga todo acesso direto de %s à tabela",
    (papel) => {
      exigir(limpo, [new RegExp(`revoke all on table ${TABELA} from ${papel}`, "i")]);
    },
  );

  it("nenhum GRANT toca a tabela", () => {
    proibir(limpo, [new RegExp(`grant\\s+\\w+.*on table ${TABELA}`, "i")]);
  });

  it.each(CHECKOUT)("%s não apaga claims ao terminalizar", (nome) => {
    proibir(corpoDe(nome), [new RegExp(`delete\\s+from\\s+${TABELA}`, "i")]);
  });
});

describe("migration 152 — exatamente 5 RPCs públicas", () => {
  it("cria as 5 funções esperadas e nenhuma a mais", () => {
    const criadas = funcoesCriadas(limpo);
    expect(criadas).toHaveLength(5);
    expect(new Set(criadas)).toEqual(new Set(CHECKOUT));
  });

  it.each(CONTRATO)("$nome: retorna jsonb e tem os parâmetros do contrato", (fn) => {
    const { cabeca } = funcoes[fn.nome];
    exigir(cabeca, [/returns jsonb/i]);
    exigir(
      cabeca,
      fn.params.map(([nome, tipo]) => new RegExp(`${nome}\\s+${tipo}(?!\\w)`, "i")),
    );
  });

  it.each(CHECKOUT)("%s: plpgsql volátil, SECURITY DEFINER e search_path=public", (nome) => {
    exigir(funcoes[nome].cabeca, [
      /language plpgsql/i,
      /\bvolatile\b/i,
      /security definer/i,
      /set search_path\s*=\s*public/i,
    ]);
  });

  it("não cria begin genérico de operation registry", () => {
    proibir(limpo, [
      criaFuncao("app_maintenance_operation_begin"),
      criaFuncao("app_operation_begin"),
      criaFuncao("app_checkout_operation_begin"),
    ]);
    exigir(limpo, [/RPC genérica de operation registry não é permitida/i]);
  });
});

describe.each(CHECKOUT)("migration 152 — autorização do caixa em %s", (nome) => {
  const corpo = corpoDe(nome);

  it("exige chamador autenticado e ativo", () => {
    exigir(corpo, [
      /app_caller_email\s*\(\)/,
      /not_authenticated/,
      /coalesce\(\s*v_caller\.ativo\s*,\s*false\s*\)\s+is not true/i,
      /forbidden/,
    ]);
  });

  it("replica o acesso do caixa (super_admin ou loja do chamador com cashier), sem exigir super admin", () => {
    exigir(corpo, [/v_caller\.super_admin/i, /'cashier'\s*=\s*any\s*\(/i]);
    proibir(corpo, [/super_admin_required/]);
  });
});

describe("migration 152 — app_checkout_begin", () => {
  it("canonicaliza (únicos e ordenados) e não depende da ordem recebida", () => {
    exigir(corpoBegin, [
      /select distinct btrim\(x\)/i,
      /array_agg\(\s*x\s+order by x\s*\)/i,
      /array_to_string\(\s*v_ids\s*,\s*','\s*\)/i,
    ]);
  });

  it("monta a operation_key canônica (1 pedido ou SHA256 do conjunto) com teto de 200", () => {
    exigir(corpoBegin, [
      /'CHECKOUT:loja:'\s*\|\|\s*p_loja_id::text\s*\|\|\s*':pedido:'/i,
      /'CHECKOUT:loja:'\s*\|\|\s*p_loja_id::text\s*\|\|\s*':set:'/i,
      /length\(\s*v_key\s*\)\s*>\s*200/i,
    ]);
  });

  it("usa extensions.digest (schema comprovado) sem criar extensão", () => {
    exigir(corpoBegin, [DIGEST_SHA256]);
    proibir(limpo, [/create\s+extension/i]);
  });

  it("trava tab_pedidos em ordem de id antes de registrar as claims", () => {
    exigirEmOrdem(corpoBegin, [
      ["trava dos pedidos", TRAVA_PEDIDOS],
      ["insert das claims", new RegExp(`insert\\s+into\\s+${TABELA}`, "i")],
    ]);
  });

  it("exige pedidos encontrados, da mesma loja, e recusa pedido já pago", () => {
    exigir(corpoBegin, [
      /CHECKOUT_PEDIDOS_NOT_FOUND/,
      /CHECKOUT_PEDIDOS_LOJA_MISMATCH/,
      /status_pagamento\s*=\s*'pago'/i,
      /CHECKOUT_PEDIDO_ALREADY_PAID/,
    ]);
  });

  it("acha claims sobrepostas, trava as operações em ordem e recusa claim ativa", () => {
    exigir(corpoBegin, [
      /from\s+public\.app_checkout_operation_pedidos c/i,
      /c\.pedido_id\s*=\s*any\s*\(\s*v_ids\s*\)/i,
      /from\s+public\.app_maintenance_operations o[\s\S]*?where o\.id = v_op_id[\s\S]*?for update/i,
      /order by 1 asc/i,
      /o\.status\s*=\s*'IN_FLIGHT'/i,
      /o\.expires_at\s*>\s*clock_timestamp\s*\(\)/i,
      /CHECKOUT_CLAIM_ACTIVE/,
    ]);
  });

  it("expira IN_FLIGHT vencida com os timestamps do lifecycle atual", () => {
    exigir(corpoBegin, [
      /status\s*=\s*'EXPIRED'/i,
      /expired_at\s*=\s*now\(\)/i,
      /expires_at\s*<=\s*clock_timestamp\s*\(\)/i,
      /completed_at is null/i,
      /failed_at is null/i,
      /canceled_at is null/i,
    ]);
  });

  it("abre CHECKOUT, vincula a chave e grava as claims na mesma transação, sem mutação comercial", () => {
    exigirEmOrdem(corpoBegin, [
      ["begin_internal", /app_maintenance_operation_begin_internal\s*\(\s*'CHECKOUT'\s*\)/i],
      ["vínculo da chave", /operation_key\s*=\s*v_key/i],
      ["insert das claims", new RegExp(`insert\\s+into\\s+${TABELA}`, "i")],
    ]);
    proibir(corpoBegin, [
      INSERT_PAGAMENTO,
      /app_pedido_marcar_pago/i,
      /app_baixar_estoque_produto/i,
      /cupom_consumir/i,
    ]);
  });

  it("devolve operation_id, operation_key, pedido_ids canônicos e expires_at", () => {
    exigir(corpoBegin, [
      /jsonb_build_object\(/i,
      /'operation_id'/i,
      /'operation_key'/i,
      /'pedido_ids'/i,
      /'expires_at'/i,
    ]);
  });
});

describe("migration 152 — app_checkout_commit: fluxo", () => {
  it("a autoridade estrutural vem das claims, não do JSON do cliente", () => {
    exigir(corpoCommit, [
      /from\s+public\.app_checkout_operation_pedidos c/i,
      /-\s*'loja_id'\s*-\s*'lojaId'/i,
      /-\s*'pedido_ids'\s*-\s*'pedidoIds'/i,
      /p_operation_id/i,
    ]);
  });

  it("trava os pedidos em ordem de id e só depois a linha da operação", () => {
    exigirEmOrdem(corpoCommit, [
      ["trava dos pedidos", TRAVA_PEDIDOS],
      ["trava da operação", TRAVA_OPERACAO],
    ]);
  });

  it("COMPLETED responde idempotente antes de qualquer mutação comercial", () => {
    exigir(corpoCommit, [OPERACAO_COMPLETED, /'idempotent'\s*,\s*true/i, /'status'\s*,\s*'COMPLETED'/i]);
    exigirEmOrdem(corpoCommit, [
      ["COMPLETED", OPERACAO_COMPLETED],
      ["marcar pago", /app_pedido_marcar_pago/i],
    ]);
  });

  it("FAILED, CANCELED e EXPIRED recusam", () => {
    exigir(corpoCommit, [
      /v_op\.status in\s*\(\s*'FAILED'\s*,\s*'CANCELED'\s*,\s*'EXPIRED'\s*\)/i,
      /CHECKOUT_OPERATION_TERMINAL/,
    ]);
  });

  it("IN_FLIGHT exige TTL futuro e o assert de CHECKOUT", () => {
    exigir(corpoCommit, [
      /v_op\.expires_at\s*<=\s*clock_timestamp\s*\(\)/i,
      /CHECKOUT_OPERATION_TTL_EXPIRED/,
      /perform\s+public\.app_assert_business_write_allowed\s*\(\s*p_operation_id\s*,\s*'CHECKOUT'\s*\)/i,
    ]);
  });

  it("revalida pedidos não pagos depois do assert e antes do cupom", () => {
    exigirEmOrdem(corpoCommit, [
      ["assert", /app_assert_business_write_allowed/i],
      ["pedido já pago", /CHECKOUT_PEDIDO_ALREADY_PAID/],
      ["cupom", /cupom_consumir/i],
    ]);
  });

  it("pacote comercial atômico: cupom, pagar, estoque, pagamento, caixa, fidelidade e finish(true)", () => {
    exigirEmOrdem(corpoCommit, [
      ["cupom", /public\.cupom_consumir\s*\(/i],
      ["marcar pago", /public\.app_pedido_marcar_pago\s*\(/i],
      ["estoque", /update\s+public\.tab_produtos/i],
      ["pagamento", INSERT_PAGAMENTO],
      ["caixa", INSERT_CAIXA_MOV],
      ["fidelidade", INSERT_FIDELIDADE],
      [
        "finish true",
        /app_maintenance_operation_finish_internal\s*\(\s*p_operation_id\s*,\s*'CHECKOUT'\s*,\s*true\s*\)/i,
      ],
    ]);
    exigir(corpoCommit, [/v_cupom_res->>'ok'/i, /CHECKOUT_CUPOM_CONSUMO_FAILED/]);
  });

  it("trava produtos por id ASC e não usa a RPC de estoque que engole erro", () => {
    exigir(corpoCommit, [TRAVA_PRODUTOS, /order by pr\.id asc\s+limit 1/i]);
    proibir(corpoCommit, [/app_baixar_estoque_produto/i, /exception\s+when\s+others/i]);
  });

  it("a auditoria fica fora do pacote crítico", () => {
    proibir(corpoCommit, [/tab_auditoria/i, /app_auditar/i]);
  });

  it("a ordem total das travas termina com caixa depois dos produtos", () => {
    exigirEmOrdem(corpoCommit, [
      ["pedidos", TRAVA_PEDIDOS],
      ["operação", TRAVA_OPERACAO],
      ["regra de fidelidade", /from\s+public\.tab_fidelidade_regras[\s\S]*?for update/i],
      ["clientes", /from\s+public\.tab_clientes[\s\S]*?for update/i],
      ["produtos", TRAVA_PRODUTOS],
      ["caixas", /from\s+public\.tab_caixas[\s\S]*?order by c\.id asc\s+for update/i],
    ]);
  });
});

describe("migration 152 — app_checkout_commit: autoridade financeira no servidor", () => {
  const corpo = corpoCommit;

  it("a loja vem das claims, não do payload", () => {
    exigir(corpo, [/min\(\s*c\.loja_id\s*\)/i, /from\s+public\.app_checkout_operation_pedidos c/i]);
    proibir(corpo, [
      /v_loja_id\s*:=\s*[\s\S]{0,120}v_payload/i,
      /v_payload\s*->>\s*'loja_id'/i,
      /v_payload\s*->>\s*'lojaId'/i,
    ]);
  });

  it("os pedidos vêm das claims, não do payload", () => {
    exigir(corpo, [/array_agg\(\s*c\.pedido_id\s+order by\s+c\.pedido_id\s*\)/i]);
    proibir(corpo, [
      /v_ids\s*:=\s*[\s\S]{0,120}v_payload/i,
      /v_payload\s*->>\s*'pedido_ids'/i,
      /v_payload\s*->\s*'pedido_ids'/i,
    ]);
  });

  it("as comandas são derivadas de tab_pedidos, não do payload", () => {
    exigir(corpo, [
      /select distinct btrim\(\s*p\.comanda\s*\)/i,
      /from\s+public\.tab_pedidos p/i,
      /-\s*'comandas'/i,
    ]);
    proibir(corpo, [
      /jsonb_array_elements_text\(\s*v_payload\s*->\s*'comandas'/i,
      /v_comandas\s*:=\s*[\s\S]{0,160}v_payload\s*->\s*'comandas'/i,
    ]);
  });

  it("o total é calculado a partir dos itens persistidos", () => {
    exigir(corpo, [
      /item->>'price'/i,
      /item->>'quantity'/i,
      /into\s+v_subtotal/i,
      /v_total_pre_cupom\s*:=/i,
    ]);
    proibir(corpo, [
      /v_total\s*:=\s*coalesce\(\s*nullif\(\s*v_payload\s*->>\s*'total'/i,
      /v_payload\s*->>\s*'total'/i,
    ]);
  });

  it("total negativo é recusado antes de gravar o pagamento", () => {
    exigir(corpo, [/v_subtotal\s*<\s*0/i, /v_total\s*<\s*0/i, /CHECKOUT_TOTAL_NEGATIVE/]);
    exigirEmOrdem(corpo, [
      ["total negativo", /CHECKOUT_TOTAL_NEGATIVE/],
      ["pagamento", INSERT_PAGAMENTO],
    ]);
  });

  it("o troco é recebido menos devido, nunca vem do payload", () => {
    exigir(corpo, [
      /into\s+v_recebido/i,
      /v_troco\s*:=\s*round\(\s*greatest\(\s*0\s*,\s*v_recebido\s*-\s*v_total/i,
    ]);
    proibir(corpo, [/v_payload\s*->>\s*'troco'/i, /v_troco\s*:=\s*coalesce\(\s*nullif\(\s*v_payload/i]);
  });

  it("troco negativo é impossível e recusado antes do pagamento", () => {
    exigir(corpo, [
      /greatest\(\s*0\s*,\s*v_recebido\s*-\s*v_total/i,
      /v_troco\s*<\s*0/i,
      /CHECKOUT_TROCO_NEGATIVE/,
    ]);
    exigirEmOrdem(corpo, [
      ["troco negativo", /CHECKOUT_TROCO_NEGATIVE/],
      ["pagamento", INSERT_PAGAMENTO],
    ]);
  });

  it("o caixa precisa ser da loja das claims e não vem do payload", () => {
    exigir(corpo, [
      /from\s+public\.tab_caixas c/i,
      /c\.loja_id\s*=\s*v_loja_id/i,
      /v_caixa\.loja_id\s+is distinct from\s+v_loja_id/i,
    ]);
    proibir(corpo, [/v_payload\s*->>\s*'caixa_id'/i, /v_payload\s*->>\s*'caixaId'/i]);
  });

  it("o caixa precisa estar aberto", () => {
    exigir(corpo, [/c\.status\s*=\s*'aberto'/i, /v_caixa\.status\s+is distinct from\s+'aberto'/i]);
  });

  it("sem caixa válido não grava movimento de caixa", () => {
    exigirEmOrdem(corpo, [
      ["trava do caixa", /from\s+public\.tab_caixas[\s\S]*?for update/i],
      ["desvio sem caixa", /if v_caixa_id is not null then/i],
      ["movimento de caixa", INSERT_CAIXA_MOV],
    ]);
    exigir(corpo, [/v_caixa_id\s*:=\s*null/i, /v_caixa_id\s*:=\s*v_caixa\.id/i]);
  });

  it("fidelidade não aceita lista arbitrária do cliente", () => {
    exigir(corpo, [/-\s*'fidelidade_transacoes'/i]);
    proibir(corpo, [
      /v_payload\s*->\s*'fidelidade_transacoes'/i,
      /jsonb_array_elements\(\s*v_payload\s*->\s*'fidelidade_transacoes'/i,
      /v_fid_item\s*->>\s*'pontos'/i,
      /v_fid_item\s*->>\s*'cliente_id'/i,
    ]);
  });

  it("não permite adjust no checkout, só redeem e earn", () => {
    proibir(corpo, [/'adjust'/i]);
    exigir(corpo, [/'redeem'/i, /'earn'/i]);
  });

  it("earn usa a regra e o cliente atuais", () => {
    exigir(corpo, [
      /from\s+public\.tab_fidelidade_regras r/i,
      /r\.valor_por_ponto\s*>\s*0/i,
      /floor\(\s*v_valor_earn\s*\/\s*v_fid_regra\.valor_por_ponto/i,
      /from\s+public\.tab_clientes c/i,
      /c\.telefone\s*=\s*v_tel/i,
      /tipo,\s*[\s\S]*?'earn'/i,
    ]);
  });

  it("redeem usa a regra e o saldo atuais", () => {
    exigir(corpo, [
      /r\.pontos_por_real\s*>\s*0/i,
      /v_fid_regra\.pontos_por_real/i,
      /sum\(\s*t\.pontos\s*\)/i,
      /from\s+public\.tab_fidelidade_transacoes t/i,
      /~?\*?\s*'pontos'/i,
      /tipo,\s*[\s\S]*?'redeem'/i,
      /-v_pts/i,
    ]);
  });

  it("retry de COMPLETED não repete pagamento, caixa nem fidelidade", () => {
    const posCompleted = posicaoDe(corpo, OPERACAO_COMPLETED, "COMPLETED");
    for (const [rotulo, padrao] of [
      ["pagamento", INSERT_PAGAMENTO],
      ["caixa", INSERT_CAIXA_MOV],
      ["fidelidade", INSERT_FIDELIDADE],
    ]) {
      expect(posicaoDe(corpo, padrao, rotulo), `${rotulo} deveria vir depois de COMPLETED`).toBeGreaterThan(
        posCompleted,
      );
    }
    const antesDoPagamento = corpo.slice(posCompleted, posicaoDe(corpo, INSERT_PAGAMENTO));
    exigir(antesDoPagamento, [/'idempotent'\s*,\s*true/i, /return jsonb_build_object/i]);
    proibir(antesDoPagamento, [INSERT_PAGAMENTO, INSERT_CAIXA_MOV, INSERT_FIDELIDADE]);
  });

  it("o SECURITY DEFINER replica as invariantes comerciais do INSERT de pagamento", () => {
    exigir(corpo, [
      /left join public\.tab_comandas c on c\.codigo\s*=\s*btrim\(\s*informado\.codigo\s*\)/i,
      /c\.loja_id\s+is distinct from\s+v_loja_id/i,
      /coalesce\(\s*v_total\s*,\s*-1\s*\)\s*>=\s*0/i,
      /coalesce\(\s*v_troco\s*,\s*-1\s*\)\s*>=\s*0/i,
      /jsonb_typeof\(\s*v_detalhes\s*\)\s*=\s*'array'/i,
      /if v_pag_ok then/i,
    ]);
    exigirEmOrdem(corpo, [
      ["política das comandas", /cardinality\(\s*v_comandas\s*\)/i],
      ["pagamento", INSERT_PAGAMENTO],
    ]);
  });
});

describe("migration 152 — status, fail e cancel", () => {
  it("status reconcilia por operation_id ou por loja + pedidos canônicos, sem mutar nada", () => {
    const corpo = corpoDe("app_checkout_status");
    exigir(corpo, [
      /p_operation_id is not null/i,
      DIGEST_SHA256,
      /'found'/i,
      /'operation_id'/i,
      /'operation_key'/i,
      /'status'/i,
      /'expires_at'/i,
      /'pedido_ids'/i,
    ]);
    proibir(corpo, [
      /insert\s+into/i,
      /update\s+public\./i,
      /delete\s+from/i,
      /app_maintenance_operation_begin_internal/i,
      /app_assert_business_write_allowed/i,
    ]);
  });

  it("fail chama finish_internal(CHECKOUT, false) sem exigir TTL e sem converter COMPLETED", () => {
    const corpo = corpoDe("app_checkout_fail");
    exigir(corpo, [
      /app_maintenance_operation_finish_internal\s*\(\s*p_operation_id\s*,\s*'CHECKOUT'\s*,\s*false\s*\)/i,
      OPERACAO_COMPLETED,
      /CHECKOUT_OPERATION_ALREADY_COMPLETED/,
    ]);
    proibir(corpo, SEM_TTL);
  });

  it("cancel chama cancel_internal(CHECKOUT) só em IN_FLIGHT, sem exigir TTL", () => {
    const corpo = corpoDe("app_checkout_cancel");
    exigir(corpo, [
      /app_maintenance_operation_cancel_internal\s*\(\s*p_operation_id\s*,\s*'CHECKOUT'\s*\)/i,
      /v_op\.status is distinct from 'IN_FLIGHT'/i,
    ]);
    proibir(corpo, SEM_TTL);
  });
});

describe("migration 152 — ACL autenticada", () => {
  const assinatura = (fn) => `${fn.nome}\\(${assinaturaComoRegex(fn.args)}\\)`;

  it.each(CONTRATO)("$nome: REVOKE ALL de PUBLIC, anon e service_role", (fn) => {
    exigir(limpo, revogaTodos(["public", "anon", "service_role"], assinatura(fn)));
  });

  it("concede EXECUTE só a authenticated, nas 5 funções", () => {
    expect(
      contar(limpo, /grant execute on function public\.app_checkout_\w+\([^)]+\)\s+to authenticated/i),
    ).toBe(5);
    proibir(limpo, [
      /grant execute[^;]*to anon/i,
      /grant execute[^;]*to public/i,
      /grant execute[^;]*to service_role/i,
    ]);
    exigir(limpo, CONTRATO.map((fn) => concedeExecute(assinatura(fn), "authenticated")));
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

describe("migration 152 — proibições de escopo", () => {
  it("não redefine core 150, assert 142, a 151 nem os writers legados", () => {
    exigir(migration150, [/create function public\.app_maintenance_operation_begin_internal/i]);
    exigir(migration142, [/create function public\.app_assert_business_write_allowed/i]);
    proibir(
      limpo,
      [
        "app_maintenance_operation_begin_internal",
        "app_maintenance_operation_finish_internal",
        "app_maintenance_operation_cancel_internal",
        "app_assert_business_write_allowed",
        "cupom_consumir",
        "app_pedido_marcar_pago",
        "app_baixar_estoque_produto",
        "app_onboarding_criar_loja",
      ].map((nome) => criaFuncao(nome, { prefixo: true })),
    );
  });

  it("não altera tabelas comerciais nem triggers globais", () => {
    proibir(limpo, [
      /alter\s+table\s+public\.tab_/i,
      /alter\s+table\s+public\.app_maintenance_operations/i,
      /create\s+trigger/i,
      /drop\s+trigger/i,
      /alter\s+publication/i,
    ]);
  });

  it("não contém token nem segredo", () => {
    proibir(sql, SEGREDOS_PROIBIDOS);
  });
});
