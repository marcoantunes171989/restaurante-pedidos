import { readFileSync } from "node:fs";
import { it, expect, describe } from "vitest";
import {
  arquivosDaMigracao,
  comandosSql,
  exigir,
  exigirAntes,
  lerMigracao,
  proibir,
} from "./testeMigracaoSql.js";

/*
 * Migration 134 (REL-02E-PROD-DB) — nasce a RPC pública pub_criar_pedido_v2.
 *
 * Sentinela estrutural: lê o SQL real e confere o contrato do chamador, o
 * SECURITY DEFINER, a ACL com falha fechada, o preço calculado no servidor e o
 * fuso horário da loja. Também confere que o cliente JS repassa os mesmos
 * parâmetros nomeados.
 */
const { bruto: sqlBruto, limpo: sqlSemComentarios } = lerMigracao("134_pub_criar_pedido_v2.sql");
const textoClienteSupabase = readFileSync("src/lib/supabase.js", "utf8");

const ASSINATURA_COMPLETA =
  "public.pub_criar_pedido_v2(bigint, text, jsonb, integer, bigint, text, text, text, text, text, numeric, text)";
const REGEX_NOME_FUNCAO = "public\\.pub_criar_pedido_v2\\([^)]+\\)";

// Corpo da função: do CREATE até o primeiro REVOKE (limite de 50 mil caracteres).
function extrairCorpoDaFuncao() {
  const inicio = sqlSemComentarios.indexOf("create or replace function public.pub_criar_pedido_v2(");
  expect(inicio, "função pub_criar_pedido_v2 não encontrada").toBeGreaterThan(-1);
  const fim = sqlSemComentarios.indexOf("revoke all", inicio);
  return sqlSemComentarios.slice(inicio, fim > -1 ? fim : inicio + 50000);
}

const corpoFuncao = extrairCorpoDaFuncao();

// Regex de um comando de ACL sobre a função: "<verbo> on function <f> from|to <papel>".
const comandoAcl = (verbo, papel) => {
  const preposicao = verbo.startsWith("revoke") ? "from" : "to";
  return new RegExp(`${verbo}\\s+on function ${REGEX_NOME_FUNCAO}\\s+${preposicao} ${papel}`);
};

describe("134 · arquivo e transação", () => {
  it("o arquivo existe, tem conteúdo e é o único da série 134", () => {
    expect(sqlBruto.length).toBeGreaterThan(0);
    expect(arquivosDaMigracao(134)).toEqual(["134_pub_criar_pedido_v2.sql"]);
  });

  it("roda numa transação (begin ... commit)", () => {
    exigir(sqlBruto, [/^begin;/m, /^commit;/m]);
  });

  it("não existe migration 119 criada por engano", () => {
    expect(arquivosDaMigracao(119)).toEqual([]);
    proibir(sqlSemComentarios, [/119_pub/]);
  });

  it("o NOTIFY pgrst 'reload schema' vem depois do COMMIT", () => {
    const posCommit = sqlSemComentarios.search(/^commit;/m);
    expect(posCommit).toBeGreaterThan(-1);
    const aposCommit = sqlSemComentarios.slice(posCommit + "commit;".length).toLowerCase();
    exigir(aposCommit, [/notify pgrst,\s*'reload schema'/]);
  });
});

describe("134 · cria apenas pub_criar_pedido_v2", () => {
  it("define pub_criar_pedido_v2", () => {
    exigir(sqlSemComentarios, [/create or replace function public\.pub_criar_pedido_v2\s*\(/]);
  });

  it("não cria pub_setores_publico nem redefine a versão legada", () => {
    proibir(sqlSemComentarios, [
      /create or replace function public\.pub_setores_publico\b/,
      /create or replace function public\.pub_criar_pedido\s*\(/,
      /drop function(?:\s+if exists)?\s+public\.pub_criar_pedido\b/,
    ]);
  });

  it("não faz DROP FUNCTION de nenhuma assinatura de pub_criar_pedido_v2", () => {
    proibir(sqlSemComentarios, [/drop function(?:\s+if exists)?\s+public\.pub_criar_pedido_v2\b/]);
  });

  it("retorna text", () => {
    exigir(corpoFuncao, [/returns text/i]);
  });
});

describe("134 · segurança", () => {
  it("SECURITY DEFINER com search_path = public", () => {
    exigir(corpoFuncao, [/language plpgsql/i, /security definer/i, /set search_path\s*=\s*public/i]);
  });

  it("o REVOKE de PUBLIC precede o GRANT para anon", () => {
    exigirAntes(
      sqlSemComentarios,
      ["revoke from public", comandoAcl("revoke all", "public")],
      ["grant to anon", comandoAcl("grant execute", "anon")],
    );
  });

  it("revoga tudo de anon e authenticated antes de conceder de novo", () => {
    exigir(sqlSemComentarios, [comandoAcl("revoke all", "anon"), comandoAcl("revoke all", "authenticated")]);
  });

  it("concede EXECUTE a anon e a authenticated", () => {
    exigir(sqlSemComentarios, [
      comandoAcl("grant execute", "anon"),
      comandoAcl("grant execute", "authenticated"),
    ]);
  });

  it("todo GRANT é sobre função; nenhum privilégio direto em tabela", () => {
    const concessoes = comandosSql(sqlSemComentarios, "grant");
    expect(concessoes.length).toBeGreaterThan(0);
    for (const concessao of concessoes.map((c) => c.toLowerCase())) {
      proibir(concessao, [/\bon table\b/]);
      exigir(concessao, [/\bon function\b/]);
    }
  });

  it("sem SQL dinâmico montado com entrada do usuário", () => {
    proibir(corpoFuncao, [/\bexecute\s+format\b/i, /\bexecute\s+'/i]);
  });
});

describe("134 · pré-verificação e pós-verificação", () => {
  it("o precheck ('precheck 134:') vem antes do CREATE FUNCTION", () => {
    exigirAntes(
      sqlSemComentarios,
      ["precheck", /raise exception 'precheck 134:/],
      ["create function", /create or replace function public\.pub_criar_pedido_v2/],
    );
  });

  it("o precheck detecta assinatura conflitante já existente", () => {
    exigir(sqlSemComentarios, [
      /assinatura conflitante de pub_criar_pedido_v2/,
      /p\.oid is distinct from v_oid_v2/,
    ]);
  });

  it("a validação final ('validação 134:') vem depois do último GRANT", () => {
    const posUltimoGrant = sqlSemComentarios.lastIndexOf("grant execute");
    const posValidacao = sqlSemComentarios.search(/raise exception 'validação 134:/);
    expect(posUltimoGrant).toBeGreaterThan(-1);
    expect(posValidacao).toBeGreaterThan(posUltimoGrant);
  });

  it("o pós-check confere retorno text, SECURITY DEFINER, search_path e ACL", () => {
    exigir(sqlSemComentarios, [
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

  it("o pós-check garante que o pub_criar_pedido legado continua existindo", () => {
    exigir(sqlSemComentarios, [/pub_criar_pedido legado desapareceu/, /pub_validar_pedido_mesa/]);
  });
});

describe("134 · contrato com o chamador", () => {
  // [parâmetro SQL, tipo (como regex), nome da variável que o cliente JS repassa].
  const PARAMETROS_DA_RPC = [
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

  it("a assinatura no PostgreSQL traz os 12 parâmetros nomeados", () => {
    exigir(sqlSemComentarios, [ASSINATURA_COMPLETA]);
    exigir(
      sqlSemComentarios,
      PARAMETROS_DA_RPC.map(([nome, tipo]) => new RegExp(`${nome}\\s+${tipo}`)),
    );
  });

  it("rpcCriarPedidoPublicoV2 chama pub_criar_pedido_v2 com os mesmos nomes", () => {
    exigir(textoClienteSupabase, [/supabase\.rpc\('pub_criar_pedido_v2'/]);
    exigir(
      textoClienteSupabase,
      PARAMETROS_DA_RPC.map(([nome, , variavel]) => new RegExp(`${nome}:\\s*${variavel}`)),
    );
  });
});

describe("134 · validações feitas no servidor", () => {
  it("valida a loja: existência, ativa, licença, canal e modo de uso", () => {
    exigir(corpoFuncao, [
      /from public\.tab_lojas/,
      /v_loja\.ativo is not true/,
      /licenca_bloqueada/,
      /modo_uso/,
      /aceitaPedidoExterno/,
    ]);
  });

  it("valida o produto: loja, ativo, disponível e visível no canal", () => {
    exigir(corpoFuncao, [
      /from public\.tab_produtos/,
      /loja_id = p_loja_id/,
      /v_prod\.ativo is not true/,
      /visivel_qr/,
      /visivel_externo/,
    ]);
  });

  it("valida optionIds contra tab_opcoes e tab_grupos_opcoes", () => {
    exigir(corpoFuncao, [
      /optionIds/,
      /from public\.tab_opcoes/,
      /tab_grupos_opcoes/,
      /preco_delta/,
      /min_select/,
      /max_select/,
      /obrigatorio/,
    ]);
  });

  it("as mensagens funcionais levam o prefixo PPV2:", () => {
    exigir(corpoFuncao, [
      /PPV2:/,
      /PPV2: Estabelecimento indisponível no momento\./,
      /PPV2: Mesa não encontrada ou inativa/,
    ]);
  });
});

describe("134 · preço, fuso, combo, estoque e fila de impressão", () => {
  it("o preço unitário vem do cadastro do produto, nunca do item enviado", () => {
    proibir(corpoFuncao, [/v_item\s*->>\s*'price'/, /v_item\s*->\s*'price'/]);
    exigir(corpoFuncao, [/v_prod\.preco/]);
  });

  it("o fuso vem de funcionamento.timezone, com America/Sao_Paulo de reserva", () => {
    exigir(corpoFuncao, [/funcionamento/, /v_func->>'timezone'/, /America\/Sao_Paulo/]);
    proibir(corpoFuncao, [/pub_loja_aberta\s*\(/]);
  });

  it("não insere na fila de impressão da cozinha (tab_impressoes_cozinha)", () => {
    proibir(sqlSemComentarios, [/insert\s+into\s+public\.tab_impressoes_cozinha/i]);
  });

  it("não baixa estoque", () => {
    proibir(sqlSemComentarios, [
      /tab_estoque_mov/,
      /estoque\s*=\s*estoque\s*-/i,
      /update public\.tab_produtos[\s\S]*estoque/i,
    ]);
  });

  it("gera o id no padrão PED- e grava status recebido / aberto", () => {
    exigir(corpoFuncao, [/'PED-'/, /'recebido'/, /'aberto'/]);
  });

  it("o combo usa comboPromoId só no cálculo e não persiste comboId", () => {
    exigir(corpoFuncao, [/comboPromoId/, /tipo.*combo|'combo'/, /- 'comboPromoId'/]);
    proibir(corpoFuncao, [/->>'comboId'|-'comboId'|"comboId"/]);
  });
});
