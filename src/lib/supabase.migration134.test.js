import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  arquivosDaMigracao,
  comandosSql,
  exigir,
  exigirAntes,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";

// Sentinela estrutural da migration 134 (REL-02E-PROD-DB): lê o SQL real e
// confere que pub_criar_pedido_v2 nasce com o contrato do caller, SECURITY
// DEFINER, ACL fail-closed, preço calculado no servidor e timezone da loja.
const { bruto: sql, limpo: sqlLimpo } = lerMigracao("134_pub_criar_pedido_v2.sql");
const clienteJs = readFileSync("src/lib/supabase.js", "utf8");

const ASSINATURA =
  "public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)";
const FUNCAO = "public\\.pub_criar_pedido_v2\\([^)]+\\)";

// Do CREATE da função até o primeiro REVOKE (ou 50 mil caracteres).
function corpoDaFuncao() {
  const inicio = sqlLimpo.indexOf("create or replace function public.pub_criar_pedido_v2(");
  expect(inicio, "função pub_criar_pedido_v2 não encontrada").toBeGreaterThan(-1);
  const fim = sqlLimpo.indexOf("revoke all", inicio);
  return sqlLimpo.slice(inicio, fim > -1 ? fim : inicio + 50000);
}

const corpo = corpoDaFuncao();

const aclFuncao = (verbo, papel) =>
  new RegExp(`${verbo}\\s+on function ${FUNCAO}\\s+${verbo.startsWith("revoke") ? "from" : "to"} ${papel}`);

describe("migration 134 — existência e transação", () => {
  it("arquivo existe, é legível e é a única 134", () => {
    expect(sql.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(134)).toEqual(["134_pub_criar_pedido_v2.sql"]);
  });

  it("é transacional (begin ... commit)", () => {
    exigir(sql, [/^begin;/m, /^commit;/m]);
  });

  it("não cria a migration 119", () => {
    expect(arquivosDaMigracao(119)).toEqual([]);
    proibir(sqlLimpo, [/119_pub/]);
  });

  it("NOTIFY pgrst reload schema vem depois do COMMIT", () => {
    const posCommit = sqlLimpo.search(/^commit;/m);
    expect(posCommit).toBeGreaterThan(-1);
    const depois = sqlLimpo.slice(posCommit + "commit;".length).toLowerCase();
    exigir(depois, [/notify pgrst,\s*'reload schema'/]);
  });
});

describe("migration 134 — cria somente pub_criar_pedido_v2", () => {
  it("cria pub_criar_pedido_v2", () => {
    exigir(sqlLimpo, [/create or replace function public\.pub_criar_pedido_v2\s*\(/]);
  });

  it("não cria pub_setores_publico nem redefine o legado", () => {
    proibir(sqlLimpo, [
      /create or replace function public\.pub_setores_publico\b/,
      /create or replace function public\.pub_criar_pedido\s*\(/,
      /drop function(?:\s+if exists)?\s+public\.pub_criar_pedido\b/,
    ]);
  });

  it("não usa DROP FUNCTION em assinaturas de pub_criar_pedido_v2", () => {
    proibir(sqlLimpo, [/drop function(?:\s+if exists)?\s+public\.pub_criar_pedido_v2\b/]);
  });

  it("RETURNS text", () => {
    exigir(corpo, [/returns text/i]);
  });
});

describe("migration 134 — segurança", () => {
  it("é SECURITY DEFINER com search_path = public", () => {
    exigir(corpo, [/language plpgsql/i, /security definer/i, /set search_path\s*=\s*public/i]);
  });

  it("REVOKE ALL FROM PUBLIC vem antes do GRANT para anon", () => {
    exigirAntes(
      sqlLimpo,
      ["revoke from public", aclFuncao("revoke all", "public")],
      ["grant to anon", aclFuncao("grant execute", "anon")],
    );
  });

  it("REVOKE ALL FROM anon e authenticated antes de reconceder", () => {
    exigir(sqlLimpo, [aclFuncao("revoke all", "anon"), aclFuncao("revoke all", "authenticated")]);
  });

  it("GRANT EXECUTE TO anon e authenticated", () => {
    exigir(sqlLimpo, [
      aclFuncao("grant execute", "anon"),
      aclFuncao("grant execute", "authenticated"),
    ]);
  });

  it("só concede EXECUTE em função, nunca privilégio direto em tabela", () => {
    const grants = comandosSql(sqlLimpo, "grant");
    expect(grants.length).toBeGreaterThan(0);
    for (const grant of grants.map((g) => g.toLowerCase())) {
      proibir(grant, [/\bon table\b/]);
      exigir(grant, [/\bon function\b/]);
    }
  });

  it("não usa SQL dinâmico com input", () => {
    proibir(corpo, [/\bexecute\s+format\b/i, /\bexecute\s+'/i]);
  });
});

describe("migration 134 — precheck e pós-check", () => {
  it("precheck 'precheck 134:' vem antes do CREATE FUNCTION", () => {
    exigirAntes(
      sqlLimpo,
      ["precheck", /raise exception 'precheck 134:/],
      ["create function", /create or replace function public\.pub_criar_pedido_v2/],
    );
  });

  it("precheck detecta assinatura conflitante existente", () => {
    exigir(sqlLimpo, [
      /assinatura conflitante de pub_criar_pedido_v2/,
      /p\.oid is distinct from v_oid_v2/,
    ]);
  });

  it("validação 'validação 134:' vem depois do último GRANT", () => {
    const posUltimoGrant = sqlLimpo.lastIndexOf("grant execute");
    const posValidacao = sqlLimpo.search(/raise exception 'validação 134:/);
    expect(posUltimoGrant).toBeGreaterThan(-1);
    expect(posValidacao).toBeGreaterThan(posUltimoGrant);
  });

  it("pós-check confere RETURNS text, SECURITY DEFINER, search_path e ACL", () => {
    exigir(sqlLimpo, [
      /prorettype/,
      /'text'::regtype/,
      /prosecdef/,
      /search_path=public/,
      /has_function_privilege\(\s*'anon'/,
      /has_function_privilege\(\s*'authenticated'/,
      /aclexplode\(coalesce\(p\.proacl, acldefault\('f', p\.proowner\)\)\)/,
      /acl\.grantee = 0/,
    ]);
  });

  it("pós-check confirma que o legado pub_criar_pedido continua existindo", () => {
    exigir(sqlLimpo, [/pub_criar_pedido legado desapareceu/, /pub_validar_pedido_mesa/]);
  });
});

describe("migration 134 — contrato do caller", () => {
  // Parâmetro SQL e a forma como o cliente JS o repassa ao RPC.
  const PARAMETROS = [
    ["p_loja_id", "bigint", "lojaId"],
    ["p_canal", "text", "canal"],
    ["p_itens", "jsonb", "itens"],
    ["p_mesa_numero", "integer default null", "mesaNumero"],
    ["p_mesa_id", "bigint\\s+default null", "mesaId"],
    ["p_comanda", "text\\s+default null", "comanda"],
    ["p_cliente", "text\\s+default null", "cliente"],
    ["p_telefone", "text\\s+default null", "telefone"],
    ["p_tipo_entrega", "text\\s+default null", "tipoEntrega"],
    ["p_forma_pagamento_id", "text\\s+default null", "formaPagamentoId"],
    ["p_troco_para", "numeric default null", "trocoPara"],
    ["p_observacao_pedido", "text\\s+default null", "observacaoPedido"],
  ];

  it("assinatura PostgreSQL bate com os 12 parâmetros nomeados", () => {
    exigir(sqlLimpo, [ASSINATURA]);
    exigir(
      sqlLimpo,
      PARAMETROS.map(([nome, tipo]) => new RegExp(`${nome}\\s+${tipo}`)),
    );
  });

  it("rpcCriarPedidoPublicoV2 chama pub_criar_pedido_v2 com os mesmos nomes", () => {
    exigir(clienteJs, [/supabase\.rpc\('pub_criar_pedido_v2'/]);
    exigir(
      clienteJs,
      PARAMETROS.map(([nome, , variavel]) => new RegExp(`${nome}:\\s*${variavel}`)),
    );
  });
});

describe("migration 134 — validações server-side", () => {
  it("valida loja (existe, ativo, licenca_bloqueada, canal, modo_uso)", () => {
    exigir(corpo, [
      /from public\.tab_lojas/,
      /v_loja\.ativo is not true/,
      /licenca_bloqueada/,
      /modo_uso/,
      /aceitaPedidoExterno/,
    ]);
  });

  it("valida produto (loja, ativo, disponível, visibilidade do canal)", () => {
    exigir(corpo, [
      /from public\.tab_produtos/,
      /loja_id = p_loja_id/,
      /v_prod\.ativo is not true/,
      /visivel_qr/,
      /visivel_externo/,
    ]);
  });

  it("valida optionIds contra tab_opcoes / tab_grupos_opcoes", () => {
    exigir(corpo, [
      /optionIds/,
      /from public\.tab_opcoes/,
      /tab_grupos_opcoes/,
      /preco_delta/,
      /min_select/,
      /max_select/,
      /obrigatorio/,
    ]);
  });

  it("usa o prefixo PPV2: nas mensagens funcionais", () => {
    exigir(corpo, [
      /PPV2:/,
      /PPV2: Estabelecimento indisponível no momento\./,
      /PPV2: Mesa não encontrada ou inativa/,
    ]);
  });
});

describe("migration 134 — preço, timezone, combo, estoque, fila", () => {
  it("preço unitário vem do produto, não do payload do item", () => {
    proibir(corpo, [/v_item\s*->>\s*'price'/, /v_item\s*->\s*'price'/]);
    exigir(corpo, [/v_prod\.preco/]);
  });

  it("timezone usa funcionamento.timezone com fallback America/Sao_Paulo", () => {
    exigir(corpo, [/funcionamento/, /v_func->>'timezone'/, /America\/Sao_Paulo/]);
    proibir(corpo, [/pub_loja_aberta\s*\(/]);
  });

  it("não insere em tab_impressoes_cozinha", () => {
    proibir(sqlLimpo, [/insert\s+into\s+public\.tab_impressoes_cozinha/i]);
  });

  it("não baixa estoque", () => {
    proibir(sqlLimpo, [
      /tab_estoque_mov/,
      /estoque\s*=\s*estoque\s*-/i,
      /update public\.tab_produtos[\s\S]*estoque/i,
    ]);
  });

  it("gera ID no padrão PED- e persiste status recebido/aberto", () => {
    exigir(corpo, [/'PED-'/, /'recebido'/, /'aberto'/]);
  });

  it("combos usam comboPromoId só no cálculo, sem comboId persistido", () => {
    exigir(corpo, [/comboPromoId/, /tipo.*combo|'combo'/, /- 'comboPromoId'/]);
    proibir(corpo, [/->>'comboId'|-'comboId'|"comboId"/]);
  });
});
