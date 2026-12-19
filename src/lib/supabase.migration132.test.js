import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";

/*
 * Migration 132 — criação e atualização autenticadas de pedidos por RPC.
 *
 * O que a migration entrega: app_criar_pedido(...) e sete RPCs de atualização
 * (status, setor pronto, itens, cliente, transferência de mesa, solicitação de
 * conta por mesa e marcação de pago). Elas fecham os últimos caminhos de escrita
 * do fluxo interno autenticado (tablet, PDV, cozinha e caixa) em tab_pedidos,
 * sem reabrir INSERT/UPDATE direto na tabela.
 *
 * Decisões que este arquivo protege (cada bloco abaixo cita a sua):
 *  - R0H-C5C5: autorização por capability no servidor (ids_acesso); transição de
 *    status validada por máquina de estados; solicitar conta e marcar pago como
 *    autoridades distintas; CardapioPublico sem RPC interna; PUBLIC validado por
 *    ACL real (aclexplode, grantee 0).
 *  - R0H-C5C6: solicitar conta é atômico por MESA; marcar pago documenta a
 *    exceção de negócio (caixa pode entregar a partir de recebido/preparando/
 *    finalizado, nunca de cancelado).
 *
 * É um teste sentinela estrutural: lê o SQL real e os textos dos wrappers JS
 * (sem Postgres). Os trechos procurados são a regra; não os altere sem rever a
 * migration.
 */

// ─── Fontes lidas uma vez ────────────────────────────────────────────────────
const CAMINHO_SQL = "supabase/migrations/132_criar_pedido_autenticado_seguro.sql";
const CAMINHO_SQL_131 = "supabase/migrations/131_canonical_application_table_acl_hardening.sql";
const CAMINHO_SQL_130 = "supabase/migrations/130_reparo_acl_helpers_tenant.sql";

const sqlBruto = readFileSync(CAMINHO_SQL, "utf8");
// Mesmo SQL sem os comentários de linha "-- ..." (só o que executa).
const sqlExecutavel = sqlBruto
  .split("\n")
  .map((linha) => linha.replace(/--.*$/, ""))
  .join("\n");

const textoLib = readFileSync("src/lib/supabase.js", "utf8");
// As chamadas de pedido do PDV moraram em App.jsx e hoje estão em lib/appPedidosPdv.js: lemos os dois juntos.
const textoApp = readFileSync("src/App.jsx", "utf8") + "\n" + readFileSync("src/lib/appPedidosPdv.js", "utf8");
const textoCardapioPublico = readFileSync("src/CardapioPublico.jsx", "utf8");
const textoMigration131 = readFileSync(CAMINHO_SQL_131, "utf8");

// ─── Helpers de leitura ──────────────────────────────────────────────────────
const MARCA_CRIACAO = "create or replace function public.";
const MARCA_FIM_UPDATE = "returning * into v_row;";

// Corpo de uma função pelo nome: do "create" dela até o próximo "create" (ou um limite
// folgado). Nunca o arquivo inteiro, para os testes de "não grava X" ficarem precisos.
function extrairFuncao(nome) {
  const inicio = sqlExecutavel.indexOf(`${MARCA_CRIACAO}${nome}(`);
  expect(inicio, `função ${nome} não encontrada`).toBeGreaterThan(-1);
  const proxima = sqlExecutavel.indexOf(MARCA_CRIACAO, inicio + 10);
  return sqlExecutavel.slice(inicio, proxima > -1 ? proxima : inicio + 6000);
}

// Lista de parâmetros de uma função: do "create" até o `returns ...` que a segue.
function assinaturaDaFuncao(nome, tipoRetorno, exigirFechamento = true) {
  const inicio = sqlExecutavel.indexOf(`${MARCA_CRIACAO}${nome}(`);
  const fim = new RegExp(`\\)\\s*\\n\\s*returns ${tipoRetorno}`).exec(sqlExecutavel.slice(inicio));
  if (exigirFechamento) expect(fim).not.toBeNull();
  return sqlExecutavel.slice(inicio, inicio + fim.index);
}

// Trecho do UPDATE principal de uma função (do "update ... set" até o RETURNING).
function trechoDoUpdate(nomeFuncao, inicioUpdate = "update public.tab_pedidos set") {
  const aPartirDe = sqlExecutavel.indexOf(`${MARCA_CRIACAO}${nomeFuncao}(`);
  const inicio = sqlExecutavel.indexOf(inicioUpdate, aPartirDe);
  const fim = sqlExecutavel.indexOf(MARCA_FIM_UPDATE, inicio);
  return { inicio, trecho: sqlExecutavel.slice(inicio, fim) };
}

// Corpo de uma função JS exportada de supabase.js, com janela de `tamanho` caracteres.
function corpoJsLib(nome, tamanho) {
  const inicio = textoLib.indexOf(`export async function ${nome}(`);
  expect(inicio).toBeGreaterThan(-1);
  return textoLib.slice(inicio, inicio + tamanho);
}

// Regex de "capability presente em ids_acesso".
function regexCapability(cap) {
  return new RegExp(`'${cap}' = any\\(coalesce\\(v_caller\\.ids_acesso, '\\{\\}'::text\\[\\]\\)\\)`);
}

const FUNCOES_ATUALIZACAO = [
  "app_pedido_atualizar_status",
  "app_pedido_marcar_setor_pronto",
  "app_pedido_atualizar_itens",
  "app_pedido_atualizar_cliente",
  "app_pedido_transferir_mesa",
  "app_pedido_solicitar_conta_mesa",
  "app_pedido_marcar_pago",
];

// ═════════════════════════════════════════════════════════════════════════════
describe("132 · arquivo e transação", () => {
  it("o arquivo da migration existe e tem conteúdo", () => {
    expect(sqlBruto.length).toBeGreaterThan(0);
  });

  it("roda dentro de uma transação (begin ... commit)", () => {
    expect(sqlBruto).toMatch(/^begin;/m);
    expect(sqlBruto).toMatch(/^commit;/m);
  });

  it("o COMMIT é o último comando executável", () => {
    const semFinal = sqlExecutavel.replace(/\s+$/, "");
    expect(semFinal.toLowerCase().endsWith("commit;")).toBe(true);
  });

  it("existe um único arquivo de migration 132 no diretório", () => {
    const encontrados = readdirSync("supabase/migrations").filter((f) => /^132[_.]/.test(f));
    expect(encontrados).toEqual(["132_criar_pedido_autenticado_seguro.sql"]);
  });

  it("nada executável aparece depois do COMMIT (sem NOTIFY solto)", () => {
    const posCommit = sqlExecutavel.search(/^commit;/m);
    const resto = sqlExecutavel.slice(posCommit + "commit;".length);
    expect(resto.trim()).toBe("");
  });
});

describe("132 · pré-verificação e validação final com falha fechada", () => {
  it("o precheck ('precheck 132:') vem antes do primeiro CREATE FUNCTION", () => {
    const posPrecheck = sqlExecutavel.search(/raise exception 'precheck 132:/);
    const posCriacao = sqlExecutavel.search(/create or replace function public\.app_criar_pedido/);
    expect(posPrecheck).toBeGreaterThan(-1);
    expect(posCriacao).toBeGreaterThan(-1);
    expect(posPrecheck).toBeLessThan(posCriacao);
  });

  it("a validação final ('validação 132:') vem depois do último GRANT", () => {
    const posUltimoGrant = sqlExecutavel.lastIndexOf("grant execute on function public.app_pedido_marcar_pago");
    const posValidacao = sqlExecutavel.search(/raise exception 'validação 132:/);
    expect(posUltimoGrant).toBeGreaterThan(-1);
    expect(posValidacao).toBeGreaterThan(-1);
    expect(posUltimoGrant).toBeLessThan(posValidacao);
  });

  it("a validação final confere SECURITY DEFINER e search_path=public em pg_proc", () => {
    expect(sqlExecutavel).toMatch(/p\.prosecdef,\s*p\.proconfig/);
    expect(sqlExecutavel).toMatch(/search_path=public/);
  });

  it("o precheck exige tab_usuarios.ids_acesso (base da autorização por capability no servidor)", () => {
    expect(sqlExecutavel).toMatch(/'email','ativo','super_admin','loja_id','ids_acesso'/);
  });
});

describe("132 · app_criar_pedido (SECURITY DEFINER)", () => {
  it("é declarada com security definer e search_path fixo", () => {
    expect(sqlExecutavel).toMatch(/create or replace function public\.app_criar_pedido\(/);
    expect(sqlExecutavel).toMatch(/security definer\s+set search_path = public/);
  });

  it("o id do pedido nasce no servidor: não há parâmetro p_id", () => {
    const listaParametros = assinaturaDaFuncao("app_criar_pedido", "public\\.tab_pedidos");
    expect(listaParametros)
      .not.toMatch(/p_id\s/);
    expect(sqlExecutavel).toMatch(/v_id\s*:=\s*'PED-'/);
  });

  it("status e status_pagamento iniciais são literais do servidor ('recebido'/'aberto'), não parâmetros", () => {
    expect(sqlBruto).toMatch(/'recebido',\s*-- status inicial/);
    expect(sqlBruto).toMatch(/'aberto',\s*-- status_pagamento inicial/);
    const listaParametros = assinaturaDaFuncao("app_criar_pedido", "public\\.tab_pedidos");
    expect(listaParametros)
      .not.toMatch(/p_status\b/);
  });

  it("exige capability no servidor: tablet OU cashier (ou super_admin); não confia só no canAccess do front", () => {
    const textoFuncao = extrairFuncao("app_criar_pedido");
    expect(textoFuncao).toMatch(regexCapability("tablet"));
    expect(textoFuncao).toMatch(regexCapability("cashier"));
    expect(textoFuncao)
      .toMatch(/if not coalesce\(v_caller\.super_admin, false\) then\s*\n\s*if not \(/);
  });
});

describe("132 · a loja (tenant) é sempre resolvida no servidor", () => {
  it("quem não é super usa v_caller.loja_id, nunca o p_loja_id cru", () => {
    expect(sqlExecutavel).toMatch(/v_loja\s*:=\s*v_caller\.loja_id;/);
  });

  it("super precisa informar p_loja_id e ele é conferido contra tab_lojas", () => {
    expect(sqlExecutavel).toMatch(/if\s+p_loja_id\s+is\s+null\s+then\s*\n\s*raise exception 'loja_obrigatoria';/);
    expect(sqlExecutavel).toMatch(/not exists \(select 1 from public\.tab_lojas l where l\.id = p_loja_id\)/);
  });

  it("o chamador precisa existir e estar ativo (not_authenticated / forbidden)", () => {
    expect(sqlExecutavel).toMatch(/raise exception 'not_authenticated';/);
    expect(sqlExecutavel).toMatch(/coalesce\(v_caller\.ativo, false\) is not true then\s*\n\s*raise exception 'forbidden';/);
  });

  it("o INSERT grava loja_id a partir de v_loja, não de parâmetro", () => {
    const inicio = sqlExecutavel.indexOf("insert into public.tab_pedidos (");
    const fim = sqlExecutavel.indexOf(MARCA_FIM_UPDATE, inicio);
    const trechoInsert = sqlExecutavel.slice(inicio, fim);
    expect(trechoInsert).toMatch(/v_loja/);
    expect(trechoInsert).not.toMatch(/p_loja_id/);
  });
});

describe("132 · validações mínimas de mesa, comanda e itens na criação", () => {
  it("mesa vazia é recusada (mesa_obrigatoria)", () => {
    expect(sqlExecutavel).toMatch(/raise exception 'mesa_obrigatoria';/);
  });

  it("comanda vazia é recusada (comanda_obrigatoria)", () => {
    expect(sqlExecutavel).toMatch(/raise exception 'comanda_obrigatoria';/);
  });

  it("itens deve ser array JSON não vazio (itens_obrigatorios)", () => {
    expect(sqlExecutavel).toMatch(/jsonb_typeof\(p_itens\)\s*<>\s*'array'/);
    expect(sqlExecutavel).toMatch(/jsonb_array_length\(p_itens\)\s*=\s*0/);
    expect(sqlExecutavel).toMatch(/raise exception 'itens_obrigatorios';/);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// R0H-C5C5 · bloqueio 1 — autorização funcional no servidor.
// A matriz de capabilities vem dos canAccess() reais de cada tela chamadora.
describe("R0H-C5C5 · 1 · autorização por capability no servidor", () => {
  const CAPABILITIES_POR_FUNCAO = {
    app_pedido_marcar_setor_pronto: ["kitchen"], app_pedido_atualizar_itens: ["cashier"],
    app_pedido_atualizar_cliente: ["cashier"], app_pedido_transferir_mesa: ["cashier"],
    app_pedido_solicitar_conta_mesa: ["tablet", "cashier"], app_pedido_marcar_pago: ["cashier"],
  };

  for (const [funcao, capacidades] of Object.entries(CAPABILITIES_POR_FUNCAO)) {
    it(`${funcao} confere ${capacidades.join("/")} em ids_acesso (ativo=true não basta)`, () => {
      const textoFuncao = extrairFuncao(funcao);
      for (const cap of capacidades) {
        expect(textoFuncao).toMatch(regexCapability(cap));
      }
    });

    it(`${funcao} deixa o super_admin passar pela checagem (mesmo padrão do tenant)`, () => {
      const textoFuncao = extrairFuncao(funcao);
      expect(textoFuncao)
        .toMatch(/if not coalesce\(v_caller\.super_admin, false\) then/);
    });
  }

  it("app_pedido_atualizar_status decide a capability pela TRANSIÇÃO (kitchen/cashier/tablet), não por uma capability única", () => {
    const textoFuncao = extrairFuncao("app_pedido_atualizar_status");
    expect(textoFuncao)
      .toMatch(/v_cap_ok := 'kitchen' = any\(v_ids\) or 'cashier' = any\(v_ids\);/);
    expect(textoFuncao)
      .toMatch(/v_cap_ok := 'kitchen' = any\(v_ids\) or 'tablet' = any\(v_ids\);/);
    expect(textoFuncao)
      .toMatch(/v_cap_ok := 'kitchen' = any\(v_ids\);/);
    expect(textoFuncao)
      .toMatch(/if not v_cap_ok then\s*\n\s*raise exception 'forbidden';/);
  });

  it("nenhuma das sete RPCs de atualização autoriza só com ativo=true: todas consultam ids_acesso", () => {
    for (const funcao of FUNCOES_ATUALIZACAO) {
      const textoFuncao = extrairFuncao(funcao);
      expect(textoFuncao)
        .toMatch(/ids_acesso/);
    }
  });
});

// R0H-C5C5 · bloqueio 2 — máquina de estados do status, no servidor.
describe("R0H-C5C5 · 2 · máquina de estados do status", () => {
  const ORIGEM_RECEBIDO = /v_pedido\.status = 'recebido'\s+and v_status in \(([^)]*)\)/;
  const ORIGEM_PREPARANDO = /v_pedido\.status = 'preparando' and v_status in \(([^)]*)\)/;

  it("a transição é validada (não só o destino) e falha com transicao_status_invalida", () => {
    const textoFuncao = extrairFuncao("app_pedido_atualizar_status");
    expect(textoFuncao)
      .toMatch(/raise exception 'transicao_status_invalida';/);
    expect(textoFuncao)
      .toMatch(/v_pedido\.status = 'recebido'\s+and v_status in \('preparando', 'finalizado', 'cancelado'\)/);
    expect(textoFuncao)
      .toMatch(/v_pedido\.status = 'preparando' and v_status in \('finalizado', 'cancelado'\)/);
    expect(textoFuncao)
      .toMatch(/v_pedido\.status = 'finalizado' and v_status in \('entregue', 'cancelado'\)/);
  });

  it("a partir de 'finalizado' só a cozinha cancela (tablet não)", () => {
    const textoFuncao = extrairFuncao("app_pedido_atualizar_status");
    expect(textoFuncao).toMatch(
      /if v_pedido\.status = 'finalizado' then\s*\n\s*v_cap_ok := 'kitchen' = any\(v_ids\);/,
    );
  });

  it("'recebido' e 'preparando' não pulam direto para 'entregue' (só via 'finalizado')", () => {
    const textoFuncao = extrairFuncao("app_pedido_atualizar_status");
    const origemRecebido = ORIGEM_RECEBIDO.exec(textoFuncao);
    const origemPreparando = ORIGEM_PREPARANDO.exec(textoFuncao);
    expect(origemRecebido).not.toBeNull();
    expect(origemPreparando).not.toBeNull();
    expect(origemRecebido[1]).not.toMatch(/entregue/);
    expect(origemPreparando[1]).not.toMatch(/entregue/);
  });

  it("marcar_setor_pronto usa a mesma transicao_status_invalida e nunca cancela nem entrega", () => {
    const textoFuncao = extrairFuncao("app_pedido_marcar_setor_pronto");
    expect(textoFuncao)
      .toMatch(/raise exception 'transicao_status_invalida';/);
    expect(textoFuncao)
      .not.toMatch(/'cancelado'/);
    expect(textoFuncao)
      .not.toMatch(/'entregue'/);
  });

  it("marcar_pago recusa 'entregue' quando o pedido já está cancelado", () => {
    const textoFuncao = extrairFuncao("app_pedido_marcar_pago");
    expect(textoFuncao)
      .toMatch(/if v_status = 'entregue' and v_pedido\.status = 'cancelado' then\s*\n\s*raise exception 'transicao_status_invalida';/);
  });
});

// R0H-C5C5 · bloqueio 3 — pedir a conta e registrar o pagamento são poderes separados.
describe("R0H-C5C5 · 3 · solicitar conta × marcar pago", () => {
  it("a antiga app_pedido_atualizar_pagamento (genérica) não existe mais", () => {
    expect(sqlExecutavel).not.toMatch(/app_pedido_atualizar_pagamento/);
  });

  it("solicitar_conta_mesa não recebe status nem status_pagamento; recebe p_mesa text", () => {
    const listaParametros = assinaturaDaFuncao("app_pedido_solicitar_conta_mesa", "setof public\\.tab_pedidos");
    expect(listaParametros)
      .not.toMatch(/p_status/);
    expect(listaParametros)
      .toMatch(/p_mesa\s+text/);
  });

  it("solicitar_conta_mesa só fixa 'solicitado'; 'pago' aparece apenas como filtro de leitura", () => {
    const textoFuncao = extrairFuncao("app_pedido_solicitar_conta_mesa");
    expect(textoFuncao)
      .toMatch(/status_pagamento = 'solicitado'/);
    // status_pagamento <> 'pago' é só o filtro que exclui pedidos já pagos (igual a currentTableOrders), nunca atribuição.
    expect(textoFuncao)
      .not.toMatch(/status_pagamento\s*=\s*'pago'/);
    expect(textoFuncao)
      .toMatch(/status_pagamento <> 'pago'/);
  });

  it("marcar_pago não recebe status_pagamento: o servidor fixa 'pago'", () => {
    const listaParametros = assinaturaDaFuncao("app_pedido_marcar_pago", "public\\.tab_pedidos");
    expect(listaParametros)
      .not.toMatch(/p_status_pagamento/);
    const textoFuncao = extrairFuncao("app_pedido_marcar_pago");
    expect(textoFuncao)
      .toMatch(/status_pagamento = 'pago'/);
  });

  it("marcar_pago só aceita p_status nulo ou 'entregue' (nunca o enum inteiro)", () => {
    const textoFuncao = extrairFuncao("app_pedido_marcar_pago");
    expect(textoFuncao)
      .toMatch(/if v_status is not null and v_status <> 'entregue' then\s*\n\s*raise exception 'status_invalido';/);
  });

  it("as duas exigem capabilities diferentes: tablet/cashier para pedir a conta, só cashier para pagar", () => {
    const funcaoSolicitar = extrairFuncao("app_pedido_solicitar_conta_mesa");
    const funcaoPagar = extrairFuncao("app_pedido_marcar_pago");
    expect(funcaoSolicitar)
      .toMatch(/'tablet' = any/);
    expect(funcaoPagar)
      .not.toMatch(/'tablet' = any/);
    expect(funcaoPagar)
      .toMatch(/'cashier' = any/);
  });
});

// R0H-C5C5 · bloqueio 4 — o cardápio público nunca chama RPC interna de pedido.
describe("R0H-C5C5 · 4 · CardapioPublico.jsx sem RPC administrativa de pedido", () => {
  const WRAPPERS_PROIBIDOS = [
    "atualizarPedido", "atualizarStatusPedido", "marcarSetorProntoPedido",
    "atualizarItensPedido", "atualizarClientePedido", "transferirMesaPedido",
    "atualizarPagamentoPedido", "solicitarContaPedido", "solicitarContaMesa",
    "marcarPagoPedido",
  ];

  for (const wrapper of WRAPPERS_PROIBIDOS) {
    it(`não referencia ${wrapper}`, () => {
      expect(textoCardapioPublico).not.toMatch(new RegExp(`\\b${wrapper}\\b`));
    });
  }

  it("não faz INSERT/UPDATE direto em tab_pedidos", () => {
    expect(textoCardapioPublico).not.toMatch(/\.from\(\s*['"]tab_pedidos['"]\s*\)/);
  });

  it("confirmarSolicitarConta usa só a RPC pública (o fallback morto foi removido)", () => {
    const inicio = textoCardapioPublico.indexOf("async function confirmarSolicitarConta()");
    expect(inicio).toBeGreaterThan(-1);
    const textoFuncao = textoCardapioPublico.slice(inicio, inicio + 1200);
    expect(textoFuncao)
      .toMatch(/rpcSolicitarContaPublico/);
    expect(textoFuncao)
      .not.toMatch(/\belse\b/);
  });
});

// R0H-C5C5 · bloqueio 5 — PUBLIC é validado pela ACL real, não por has_function_privilege.
describe("R0H-C5C5 · 5 · validação de PUBLIC via aclexplode (grantee 0)", () => {
  it("não usa has_function_privilege('public', ...)", () => {
    expect(sqlExecutavel).not.toMatch(/has_function_privilege\('public',/);
  });

  it("usa aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) com grantee = 0 e EXECUTE", () => {
    expect(sqlExecutavel).toMatch(/aclexplode\(coalesce\(p\.proacl, acldefault\('f', p\.proowner\)\)\)/);
    expect(sqlExecutavel).toMatch(/acl\.grantee = 0/);
    expect(sqlExecutavel).toMatch(/acl\.privilege_type = 'EXECUTE'/);
  });

  it("a expressão é literalmente a mesma já consolidada na migration 130", () => {
    const expressaoPadrao = "aclexplode(coalesce(p.proacl, acldefault('f', p.proowner)))";
    const sql130 = readFileSync(CAMINHO_SQL_130, "utf8");
    expect(sql130).toContain(expressaoPadrao);
    expect(sqlExecutavel).toContain(expressaoPadrao);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
describe("132 · ACL das oito RPCs (anon fora, authenticated dentro, PUBLIC fora)", () => {
  const RPCS = [
    { fn: "app_criar_pedido", listaParametros: "app_criar_pedido(text, text, jsonb, text, text, text, text, numeric, bigint)" },
    { fn: "app_pedido_atualizar_status", listaParametros: "app_pedido_atualizar_status(text, text, text)" },
    { fn: "app_pedido_marcar_setor_pronto", listaParametros: "app_pedido_marcar_setor_pronto(text, text, text[])" },
    { fn: "app_pedido_atualizar_itens", listaParametros: "app_pedido_atualizar_itens(text, jsonb)" },
    { fn: "app_pedido_atualizar_cliente", listaParametros: "app_pedido_atualizar_cliente(text, text, text)" },
    { fn: "app_pedido_transferir_mesa", listaParametros: "app_pedido_transferir_mesa(text, text)" },
    { fn: "app_pedido_solicitar_conta_mesa", listaParametros: "app_pedido_solicitar_conta_mesa(text, bigint)" },
    { fn: "app_pedido_marcar_pago", listaParametros: "app_pedido_marcar_pago(text, text, text)" },
  ];
  // Só estas duas recebem p_loja_id: uma cria o pedido e a outra busca por mesa. As demais
  // localizam o pedido por id e herdam a loja da linha existente.
  const RECEBEM_P_LOJA_ID = new Set(["app_criar_pedido", "app_pedido_solicitar_conta_mesa"]);

  for (const { fn, listaParametros } of RPCS) {
    it(`${fn}: revoga tudo e concede EXECUTE somente a authenticated`, () => {
      const revoke = new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\)\\s*\\n?\\s*from public, anon, authenticated;`);
      const grant = new RegExp(`grant execute on function public\\.${fn}\\([^)]*\\)\\s*\\n?\\s*to authenticated;`);
      expect(sqlExecutavel).toMatch(revoke);
      expect(sqlExecutavel).toMatch(grant);
    });

    it(`${fn}: security definer com search_path fixo`, () => {
      const textoFuncao = extrairFuncao(fn);
      expect(textoFuncao)
        .toMatch(/security definer\s+set search_path = public/);
    });

    it(`${fn}: consta na validação final com a listaParametros exata`, () => {
      expect(sqlExecutavel).toContain(`'${listaParametros}'`);
    });

    if (!RECEBEM_P_LOJA_ID.has(fn)) {
      it(`${fn}: localiza o pedido por id e não recebe p_loja_id`, () => {
        const parametrosDaFuncao = assinaturaDaFuncao(fn, "public\\.tab_pedidos");
        expect(parametrosDaFuncao)
          .not.toMatch(/p_loja_id/);
      });
    }
  }

  it("nenhum GRANT EXECUTE executável cita anon", () => {
    const concessoes = sqlExecutavel.match(/grant execute[^;]*;/gi) || [];
    for (const concessao of concessoes) {
      expect(concessao.toLowerCase()).not.toMatch(/\banon\b/);
    }
  });
});

describe("132 · sem GRANT/REVOKE genérico ou perigoso", () => {
  it("não há GRANT ALL", () => {
    expect(sqlExecutavel.toLowerCase()).not.toMatch(/grant all\b/);
  });

  it("não há GRANT/REVOKE de select/insert/update/delete direto em tab_pedidos", () => {
    expect(sqlExecutavel.toLowerCase()).not.toMatch(
      /\b(grant|revoke)\b[^;]*\b(select|insert|update|delete)\b[^;]*\bon\s+(table\s+)?(public\.)?tab_pedidos\b/,
    );
  });

  it("a validação final confirma que authenticated e anon não têm INSERT nem UPDATE direto em tab_pedidos", () => {
    expect(sqlExecutavel).toMatch(/has_table_privilege\('authenticated', 'public\.tab_pedidos', 'insert'\)/);
    expect(sqlExecutavel).toMatch(/has_table_privilege\('anon', 'public\.tab_pedidos', 'insert'\)/);
    expect(sqlExecutavel).toMatch(/has_table_privilege\('authenticated', 'public\.tab_pedidos', 'update'\)/);
    expect(sqlExecutavel).toMatch(/has_table_privilege\('anon', 'public\.tab_pedidos', 'update'\)/);
  });

  it("nenhum GRANT/REVOKE menciona service_role", () => {
    const comandosAcl = sqlExecutavel.match(/\b(grant|revoke)\b[^;]*;/gi) || [];
    expect(comandosAcl.length).toBeGreaterThan(0);
    for (const comando of comandosAcl) {
      expect(comando.toLowerCase()).not.toContain("service_role");
    }
  });
});

describe("132 · não mexe no esquema de tab_pedidos, na 131 nem nas RPCs públicas", () => {
  it("sem ALTER TABLE nem CREATE POLICY sobre tab_pedidos", () => {
    expect(sqlExecutavel).not.toMatch(/alter table\s+public\.tab_pedidos/i);
    expect(sqlExecutavel).not.toMatch(/create policy[^;]*tab_pedidos/i);
  });

  it("não redefine pub_criar_pedido, pub_criar_pedido_v2, pub_solicitar_conta nem app_listar_pedidos", () => {
    expect(sqlExecutavel).not.toMatch(/create or replace function public\.pub_criar_pedido\b/);
    expect(sqlExecutavel).not.toMatch(/create or replace function public\.pub_criar_pedido_v2\b/);
    expect(sqlExecutavel).not.toMatch(/create or replace function public\.pub_solicitar_conta\b/);
    expect(sqlExecutavel).not.toMatch(/create or replace function public\.app_listar_pedidos\b/);
  });

  it("a migration 131 continua byte a byte igual (SHA-256)", () => {
    const hash = createHash("sha256").update(textoMigration131).digest("hex");
    expect(hash)
      .toBe("b52f23523b86d35e3e60f905b28b544b82529201c71058a44a9f4d4272be7278");
  });
});

describe("132 · cada RPC de atualização grava só os campos que lhe cabem", () => {
  it("atualizar_status: status, preparo_em, pronto_em e motivo_cancelamento", () => {
    const { trecho } = trechoDoUpdate("app_pedido_atualizar_status");
    expect(trecho).toMatch(/status\s*=/);
    expect(trecho).toMatch(/preparo_em\s*=/);
    expect(trecho).toMatch(/pronto_em\s*=/);
    expect(trecho).toMatch(/motivo_cancelamento\s*=/);
    expect(trecho).not.toMatch(/\bitens\s*=/);
    expect(trecho).not.toMatch(/\bmesa\s*=/);
    expect(trecho).not.toMatch(/\bcliente\s*=/);
    expect(trecho).not.toMatch(/status_pagamento\s*=/);
  });

  it("marcar_setor_pronto: setor_status, status e pronto_em", () => {
    const { trecho } = trechoDoUpdate("app_pedido_marcar_setor_pronto");
    expect(trecho).toMatch(/setor_status\s*=/);
    expect(trecho).toMatch(/status\s*=/);
    expect(trecho).toMatch(/pronto_em\s*=/);
    expect(trecho).not.toMatch(/\bitens\s*=/);
    expect(trecho).not.toMatch(/\bmesa\s*=/);
    expect(trecho).not.toMatch(/\bcliente\s*=/);
  });

  it("atualizar_itens: somente itens", () => {
    const { inicio, trecho } = trechoDoUpdate("app_pedido_atualizar_itens", "update public.tab_pedidos set itens");
    expect(inicio).toBeGreaterThan(-1);
    expect(trecho).toMatch(/\bitens = p_itens\b/);
    expect(trecho).not.toMatch(/\bstatus\s*=/);
    expect(trecho).not.toMatch(/\bmesa\s*=/);
    expect(trecho).not.toMatch(/\bcliente\s*=/);
  });

  it("atualizar_cliente: cliente e cliente_telefone", () => {
    const { trecho } = trechoDoUpdate("app_pedido_atualizar_cliente");
    expect(trecho).toMatch(/cliente\s*=/);
    expect(trecho).toMatch(/cliente_telefone\s*=/);
    expect(trecho).not.toMatch(/\bstatus\s*=/);
    expect(trecho).not.toMatch(/\bitens\s*=/);
    expect(trecho).not.toMatch(/\bmesa\s*=/);
  });

  it("transferir_mesa: somente mesa", () => {
    const { inicio, trecho } = trechoDoUpdate("app_pedido_transferir_mesa", "update public.tab_pedidos set mesa");
    expect(inicio).toBeGreaterThan(-1);
    expect(trecho).toMatch(/\bmesa = v_mesa\b/);
    expect(trecho).not.toMatch(/\bstatus\s*=/);
    expect(trecho).not.toMatch(/\bitens\s*=/);
    expect(trecho).not.toMatch(/\bcliente\s*=/);
  });

  it("solicitar_conta_mesa: somente status_pagamento, em bloco (id = any(v_ids))", () => {
    const inicio = sqlExecutavel.indexOf("update public.tab_pedidos set status_pagamento = 'solicitado'");
    expect(inicio).toBeGreaterThan(-1);
    const fim = sqlExecutavel.indexOf("returning *;", inicio);
    expect(fim).toBeGreaterThan(-1);
    const trecho = sqlExecutavel.slice(inicio, fim);
    expect(trecho).not.toMatch(/\bstatus\s*=(?!_pagamento)/);
    expect(trecho).not.toMatch(/\bitens\s*=/);
    expect(trecho).not.toMatch(/\bmesa\s*=/);
    expect(trecho).not.toMatch(/pagamento_forma\s*=/);
    expect(trecho).toMatch(/where id = any\(v_ids\)/);
  });

  it("marcar_pago: status_pagamento, pagamento_forma e status", () => {
    const { trecho } = trechoDoUpdate("app_pedido_marcar_pago");
    expect(trecho).toMatch(/status_pagamento = 'pago'/);
    expect(trecho).toMatch(/pagamento_forma\s*=/);
    expect(trecho).toMatch(/\bstatus\s*=/);
    expect(trecho).not.toMatch(/\bitens\s*=/);
    expect(trecho).not.toMatch(/\bmesa\s*=/);
    expect(trecho).not.toMatch(/\bcliente\s*=/);
  });
});

describe("132 · validações mínimas das RPCs de atualização (falha fechada)", () => {
  it("marcar_setor_pronto recusa setor vazio e não recebe jsonb do navegador", () => {
    const listaParametros = assinaturaDaFuncao("app_pedido_marcar_setor_pronto", "public\\.tab_pedidos", false);
    expect(listaParametros)
      .not.toMatch(/jsonb/);
    expect(listaParametros)
      .toMatch(/p_setor\s+text/);
    expect(listaParametros)
      .toMatch(/p_setores_presentes\s+text\[\]/);
    expect(sqlExecutavel).toMatch(/raise exception 'setor_obrigatorio';/);
  });

  it("atualizar_itens recusa o que não for array JSON (array vazio segue permitido)", () => {
    const textoFuncao = extrairFuncao("app_pedido_atualizar_itens");
    expect(textoFuncao)
      .toMatch(/jsonb_typeof\(p_itens\)\s*<>\s*'array'/);
    expect(textoFuncao)
      .not.toMatch(/jsonb_array_length/);
    expect(textoFuncao)
      .toMatch(/raise exception 'itens_invalidos';/);
  });

  it("transferir_mesa recusa mesa vazia", () => {
    const textoFuncao = extrairFuncao("app_pedido_transferir_mesa");
    expect(textoFuncao)
      .toMatch(/raise exception 'mesa_obrigatoria';/);
  });

  it("pedido inexistente vira pedido_nao_encontrado nas seis RPCs que buscam por id", () => {
    // solicitar_conta_mesa busca por mesa e usa 'nenhum_pedido_na_mesa' no lugar.
    const ocorrencias = sqlExecutavel.match(/raise exception 'pedido_nao_encontrado';/g) || [];
    expect(ocorrencias.length)
      .toBe(6);
  });

  it("solicitar_conta_mesa recusa mesa sem pedido elegível (nenhum_pedido_na_mesa)", () => {
    const textoFuncao = extrairFuncao("app_pedido_solicitar_conta_mesa");
    expect(textoFuncao)
      .toMatch(/if v_total = 0 then\s*\n\s*raise exception 'nenhum_pedido_na_mesa';/);
  });
});

describe("132 · o front usa as RPCs (src/lib/supabase.js), sem INSERT/UPDATE direto", () => {
  const FIM_INSERIR_PEDIDO = "\nexport async function atualizarStatusPedido";

  // Corpo de inserirPedido até a próxima função exportada (ou 800 caracteres).
  function corpoInserirPedido() {
    const inicio = textoLib.indexOf("export async function inserirPedido(p) {");
    const fim = textoLib.indexOf(FIM_INSERIR_PEDIDO, inicio);
    return { inicio, textoFuncao: textoLib.slice(inicio, fim > -1 ? fim : inicio + 800) };
  }

  it("inserirPedido chama supabase.rpc('app_criar_pedido', ...)", () => {
    const inicio = textoLib.indexOf("export async function inserirPedido(p) {");
    expect(inicio).toBeGreaterThan(-1);
    const textoFuncao = textoLib.slice(inicio, inicio + 800);
    expect(textoFuncao)
      .toMatch(/supabase\.rpc\(\s*'app_criar_pedido'/);
  });

  it("inserirPedido não usa mais .from('tab_pedidos').insert(...)", () => {
    const { textoFuncao } = corpoInserirPedido();
    expect(textoFuncao)
      .not.toMatch(/\.from\(\s*['"]tab_pedidos['"]\s*\)\s*\.insert\(/);
  });

  it("inserirPedido não envia p.id (o servidor gera o id)", () => {
    const { textoFuncao } = corpoInserirPedido();
    expect(textoFuncao)
      .not.toMatch(/p_id:\s*p\.id/);
    expect(textoFuncao)
      .not.toMatch(/p\.id,?\s*\n/);
  });

  it("nada em supabase.js faz INSERT ou UPDATE direto em tab_pedidos", () => {
    expect(textoLib).not.toMatch(/\.from\(\s*['"]tab_pedidos['"]\s*\)\s*\.insert\(/);
    expect(textoLib).not.toMatch(/\.from\(\s*['"]tab_pedidos['"]\s*\)\s*\.update\(/);
  });

  it("atualizarPedido genérica e a antiga app_pedido_atualizar_pagamento não existem mais", () => {
    expect(textoLib).not.toMatch(/export async function atualizarPedido\(/);
    expect(textoLib).not.toMatch(/export async function atualizarPagamentoPedido\(/);
    expect(textoLib).not.toMatch(/supabase\.rpc\(\s*'app_pedido_atualizar_pagamento'/);
  });

  it("app_criar_mesa (RPC de referência em produção) segue chamada do mesmo jeito", () => {
    expect(textoLib).toMatch(/supabase\.rpc\('app_criar_mesa'/);
  });

  const WRAPPERS_E_RPCS = [
    { wrapper: "atualizarStatusPedido", rpc: "app_pedido_atualizar_status" },
    { wrapper: "marcarSetorProntoPedido", rpc: "app_pedido_marcar_setor_pronto" },
    { wrapper: "atualizarItensPedido", rpc: "app_pedido_atualizar_itens" },
    { wrapper: "atualizarClientePedido", rpc: "app_pedido_atualizar_cliente" },
    { wrapper: "transferirMesaPedido", rpc: "app_pedido_transferir_mesa" },
    { wrapper: "marcarPagoPedido", rpc: "app_pedido_marcar_pago" },
  ];

  for (const { wrapper, rpc } of WRAPPERS_E_RPCS) {
    it(`${wrapper} chama supabase.rpc('${rpc}', ...) sem p_loja_id`, () => {
      const textoFuncao = corpoJsLib(wrapper, 500);
      expect(textoFuncao)
        .toMatch(new RegExp(`supabase\\.rpc\\(\\s*'${rpc}'`));
      expect(textoFuncao)
        .not.toMatch(/p_loja_id/);
    });
  }

  it("solicitarContaMesa chama a RPC por mesa com p_mesa e p_loja_id (não mais por pedido)", () => {
    const textoFuncao = corpoJsLib("solicitarContaMesa", 500);
    expect(textoFuncao)
      .toMatch(/supabase\.rpc\(\s*'app_pedido_solicitar_conta_mesa'/);
    expect(textoFuncao)
      .toMatch(/p_mesa:/);
    expect(textoFuncao)
      .toMatch(/p_loja_id:/);
  });

  it("solicitarContaPedido (por pedido, Promise.all, não atômica) não existe mais", () => {
    expect(textoLib).not.toMatch(/export async function solicitarContaPedido\(/);
    expect(textoLib).not.toMatch(/supabase\.rpc\(\s*'app_pedido_solicitar_conta'\s*,/);
  });

  it("marcarSetorProntoPedido manda p_setor e p_setores_presentes, não mais p_setor_status", () => {
    const textoFuncao = corpoJsLib("marcarSetorProntoPedido", 500);
    expect(textoFuncao)
      .toMatch(/p_setor:/);
    expect(textoFuncao)
      .toMatch(/p_setores_presentes:/);
    expect(textoFuncao)
      .not.toMatch(/p_setor_status/);
  });

  it("o App chama os novos wrappers e nenhum nome antigo sobrou", () => {
    for (const { wrapper } of WRAPPERS_E_RPCS) {
      expect(textoApp).toMatch(new RegExp(`\\b${wrapper}\\(`));
    }
    expect(textoApp).toMatch(/\bsolicitarContaMesa\(/);
    expect(textoApp).not.toMatch(/\batualizarPedido\b/);
    expect(textoApp).not.toMatch(/\batualizarPagamentoPedido\b/);
    expect(textoApp).not.toMatch(/\bsolicitarContaPedido\b/);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// R0H-C5C6 · ponto 1 — pedir a conta é atômico por MESA (reproduz requestBill).
describe("R0H-C5C6 · 1 · solicitar conta respeita a regra real e é atômico por mesa", () => {
  const FUNCAO_PEDIR_CONTA = "async function requestBill()";
  const UPDATE_CONTA_MESA = "update public.tab_pedidos set status_pagamento";

  it("requestBill chama solicitarContaMesa uma vez por mesa, sem Promise.all por pedido", () => {
    const inicio = textoApp.indexOf(FUNCAO_PEDIR_CONTA);
    expect(inicio).toBeGreaterThan(-1);
    const textoFuncao = textoApp.slice(inicio, inicio + 1300);
    expect(textoFuncao)
      .toMatch(/solicitarContaMesa\(currentTable/);
    expect(textoFuncao)
      .not.toMatch(/Promise\.all/);
  });

  it("requestBill ainda confere no cliente que tudo foi entregue (defesa extra, não a única barreira)", () => {
    const inicio = textoApp.indexOf(FUNCAO_PEDIR_CONTA);
    const textoFuncao = textoApp.slice(inicio, inicio + 900);
    expect(textoFuncao)
      .toMatch(/currentTableOrders\.every\(\(o\) => o\.status === "delivered"\)/);
  });

  it("a RPC trava (FOR UPDATE) todos os pedidos elegíveis da mesa ANTES de validar ou atualizar qualquer um", () => {
    const textoFuncao = extrairFuncao("app_pedido_solicitar_conta_mesa");
    const posLoop = textoFuncao.indexOf("for v_pedido in");
    const posValidacao = textoFuncao.indexOf("if v_nao_entregues > 0 then");
    const posUpdate = textoFuncao.indexOf(UPDATE_CONTA_MESA);
    expect(posLoop).toBeGreaterThan(-1);
    expect(posValidacao).toBeGreaterThan(posLoop);
    expect(posUpdate).toBeGreaterThan(posValidacao);
    expect(textoFuncao.slice(posLoop, posLoop + 300)).toMatch(/for update\s*\n\s*loop/);
  });

  it("um pedido não entregue barra a solicitação inteira antes de qualquer UPDATE (nada parcial)", () => {
    const textoFuncao = extrairFuncao("app_pedido_solicitar_conta_mesa");
    const posRecusa = textoFuncao.indexOf("raise exception 'pedido_nao_entregue';");
    const posUpdate = textoFuncao.indexOf(UPDATE_CONTA_MESA);
    expect(posRecusa).toBeGreaterThan(-1);
    expect(posUpdate).toBeGreaterThan(posRecusa);
  });

  it("'todos entregues' é contado sobre todos os pedidos elegíveis da mesa (v_nao_entregues no loop)", () => {
    const textoFuncao = extrairFuncao("app_pedido_solicitar_conta_mesa");
    expect(textoFuncao)
      .toMatch(/if v_pedido\.status <> 'entregue' then\s*\n\s*v_nao_entregues := v_nao_entregues \+ 1;/);
  });

  it("um único UPDATE (where id = any(v_ids)) atualiza todos, em vez de um loop de UPDATEs", () => {
    const textoFuncao = extrairFuncao("app_pedido_solicitar_conta_mesa");
    const updates = textoFuncao.match(/update public\.tab_pedidos set/g) || [];
    expect(updates.length).toBe(1);
    expect(textoFuncao)
      .toMatch(/where id = any\(v_ids\)/);
  });

  it("o escopo é a MESA (loja_id + mesa), como em currentTableOrders; comanda não entra", () => {
    const textoFuncao = extrairFuncao("app_pedido_solicitar_conta_mesa");
    expect(textoFuncao)
      .toMatch(/where mesa = v_mesa and loja_id = v_loja/);
    expect(textoFuncao)
      .not.toMatch(/comanda/);
  });
});

// R0H-C5C6 · ponto 2 — marcar pago × máquina de estados: exceção de negócio documentada.
describe("R0H-C5C6 · 2 · marcar pago e a exceção documentada da máquina de estados", () => {
  const ORIGEM_RECEBIDO = /v_pedido\.status = 'recebido'\s+and v_status in \(([^)]*)\)/;
  const ORIGEM_PREPARANDO = /v_pedido\.status = 'preparando' and v_status in \(([^)]*)\)/;

  it("marcar_pago entrega a partir de recebido/preparando/finalizado (exceção do CashierPdv.jsx:contasAbertas); só cancelado é barrado", () => {
    const textoFuncao = extrairFuncao("app_pedido_marcar_pago");
    // A única origem barrada é 'cancelado'. Não há restrição extra a 'finalizado': isso seria a
    // máquina estrita de atualizar_status, que não vale aqui.
    expect(textoFuncao)
      .toMatch(/if v_status = 'entregue' and v_pedido\.status = 'cancelado' then/);
    expect(textoFuncao)
      .not.toMatch(/v_pedido\.status = 'finalizado'/);
    expect(textoFuncao)
      .not.toMatch(/transicao_status_invalida.*\n.*recebido/);
  });

  it("a exceção está documentada no SQL: origem, capability, ponto de chamada e motivo", () => {
    const posicao = sqlBruto.indexOf("EXCEÇÃO DE NEGÓCIO COMPROVADA");
    expect(posicao).toBeGreaterThan(-1);
    const documentacao = sqlBruto.slice(posicao - 50, posicao + 2200);
    expect(documentacao).toMatch(/Estado de origem/);
    expect(documentacao).toMatch(/Capability/);
    expect(documentacao).toMatch(/Call site/);
    expect(documentacao).toMatch(/Por que existe/);
    expect(documentacao).toMatch(/pendentePreparo/);
    expect(documentacao).toMatch(/CashierPdv\.jsx/);
  });

  it("a exceção é só de marcar_pago (cashier); atualizar_status mantém a máquina estrita", () => {
    const funcaoStatus = extrairFuncao("app_pedido_atualizar_status");
    expect(funcaoStatus)
      .toMatch(/v_pedido\.status = 'finalizado' and v_status in \('entregue', 'cancelado'\)/);
    expect(funcaoStatus)
      .not.toMatch(/v_pedido\.status = 'recebido'[^)]*'entregue'/);
  });

  it("recebido -> entregue não acontece via atualizar_status", () => {
    const textoFuncao = extrairFuncao("app_pedido_atualizar_status");
    const origem = ORIGEM_RECEBIDO.exec(textoFuncao);
    expect(origem).not.toBeNull();
    expect(origem[1]).not.toMatch(/entregue/);
  });

  it("preparando -> entregue não acontece via atualizar_status", () => {
    const textoFuncao = extrairFuncao("app_pedido_atualizar_status");
    const origem = ORIGEM_PREPARANDO.exec(textoFuncao);
    expect(origem).not.toBeNull();
    expect(origem[1]).not.toMatch(/entregue/);
  });

  it("cancelado nunca vira entregue: não é origem em atualizar_status e é barrado em marcar_pago", () => {
    const funcaoStatus = extrairFuncao("app_pedido_atualizar_status");
    expect(funcaoStatus)
      .not.toMatch(/v_pedido\.status = 'cancelado'/);
    const funcaoPago = extrairFuncao("app_pedido_marcar_pago");
    expect(funcaoPago)
      .toMatch(/v_pedido\.status = 'cancelado' then\s*\n\s*raise exception 'transicao_status_invalida';/);
  });

  it("baixarComandas (App) chama marcarPagoPedido com 'entregue' sem depender do status atual: prova real da exceção", () => {
    const inicio = textoApp.indexOf("async function baixarComandas(");
    expect(inicio).toBeGreaterThan(-1);
    // Função inteira: o caminho direto ficou como reserva do fechamento no servidor (migration 218).
    const textoFuncao = textoApp.slice(inicio, textoApp.indexOf("async function registrarComandas(", inicio));
    expect(textoFuncao)
      .toMatch(/marcarPagoPedido\(o\.id, formaLabel \|\| null, manterStatus \? null : "entregue"\)/);
    // `alvo` (pedidos afetados) filtra por paymentStatus e exclui SÓ o cancelado (trava da migration 212:
    // cancelado não recebe pagamento). Recebido e em preparo seguem elegíveis, preservando a exceção.
    const posAlvo = textoFuncao.indexOf("const alvo = orders.filter(");
    expect(posAlvo).toBeGreaterThan(-1);
    const linhaAlvo = textoFuncao.slice(posAlvo, textoFuncao.indexOf(";", posAlvo));
    expect(linhaAlvo.match(/\.status\b[^&|)]*/g)).toEqual(['.status !== "cancelled"']);
  });

  it("pdvContas.js trata pedidos 'received'/'preparing' como elegíveis a pagamento (pendentePreparo): prova da exceção", () => {
    const textoContas = readFileSync("src/pages/pdv/pdvContas.js", "utf8");
    expect(textoContas).toMatch(/if \(o\.status === "received" \|\| o\.status === "preparing"\) conta\.pendentePreparo = true;/);
  });
});
