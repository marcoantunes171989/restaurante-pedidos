// @vitest-environment jsdom
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Caracterização dos mapeadores de dados de supabase.js (reescrita F4): linha do
// banco → objeto do app e o inverso. Cada linha-fuzz (nulos, campos faltando,
// tipos estranhos, números como texto, datas, booleanos, listas vazias) passa
// pelo cliente Supabase falso e o resultado (chamadas, retorno ou erro) vira um
// hash por família, conferido contra o .golden.json — gravado a partir do código
// ANTERIOR à reescrita (supabase.js do commit 93111777).
//
// Para regravar/auditar contra o código antigo: salve o supabase.js antigo em
// src/lib/__supabaseAntigoF4.tmp.js e rode com GRAVAR_GOLDEN=1; sem a variável,
// roda o módulo atual.
const GRAVAR = !!globalThis.process?.env?.GRAVAR_GOLDEN;
const GOLDEN = "src/lib/supabase.reescritaF4.golden.json";
const acumulado = {};
const ctxAtual = () => globalThis.__ctxF4;
const ser = (v) => JSON.stringify(v, (_, x) => (typeof x === "function" ? "[fn]" : x === undefined ? "[undef]" : typeof x === "number" && Number.isNaN(x) ? "[NaN]" : x));

function criarProxy(caminho) {
  return new Proxy(function () {}, {
    get(_, prop) {
      if (prop === "then") {
        const ctx = ctxAtual();
        const chave = caminho.join(".");
        return (res, rej) => {
          ctx.trace.push("await " + chave);
          ctx.n[chave] = (ctx.n[chave] || 0) + 1;
          let r;
          try { r = ctx.roteiro(chave, ctx.n[chave]); } catch (e) { return Promise.reject(e).then(res, rej); }
          return Promise.resolve(r).then(res, rej);
        };
      }
      if (typeof prop === "symbol") return undefined;
      return criarProxy([...caminho, String(prop)]);
    },
    apply(_, __, args) {
      const ctx = ctxAtual();
      const ult = caminho[caminho.length - 1] + "(" + args.map(ser).join(",") + ")";
      const novo = [...caminho.slice(0, -1), ult];
      args.forEach((a) => { if (typeof a === "function") ctx.fns.push(a); });
      ctx.trace.push("call " + novo.join("."));
      return criarProxy(novo);
    },
  });
}
vi.mock("@supabase/supabase-js", () => ({ createClient: () => globalThis.__raizF4 }));
globalThis.__raizF4 = criarProxy([]);

let antigo, novo;
beforeAll(async () => {
  vi.spyOn(Math, "random").mockReturnValue(0.123456);
  const caminhoAntigo = "./__supabase" + "AntigoF4.tmp.js"; // só existe ao regravar o golden
  if (GRAVAR) antigo = await import(/* @vite-ignore */ caminhoAntigo);
  else novo = await import("./supabase.js");
});
afterAll(() => { delete globalThis.__ctxF4; });

async function executar(mod, cen) {
  const ctx = { trace: [], fns: [], n: {}, roteiro: cen.roteiro };
  globalThis.__ctxF4 = ctx;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));
  let saida;
  try {
    try { saida = { ok: await cen.chamar(mod) }; } catch (e) { saida = { erro: e?.message, code: e?.code, nome: e?.name }; }
  } finally { vi.useRealTimers(); }
  return { trace: ctx.trace, saida: JSON.parse(ser(saida)) };
}
async function comparar(cen) {
  const r = await executar(GRAVAR ? antigo : novo, cen);
  const grupo = cen.nome.split(" ")[0];
  const h = (acumulado[grupo] ??= { n: 0, hash: createHash("sha1") });
  h.n += 1;
  h.hash.update(cen.nome + "\n" + ser(r) + "\n");
  return r;
}

// ── Linhas-fuzz determinísticas ────────────────────────────────────────────
const CAMPOS = (
  "loja_id id lote_id produto_id produto_nome campo valor_anterior valor_posterior usuario_id usuario_nome " +
  "criado_em revertido revertido_em quantidade estoque_antes estoque_depois comandas origem nome slug descricao " +
  "preco_base is_personalizado ordem ativo icone plano_id modulo_id pode_acessar tab_modulos data_inicio data_fim " +
  "data_trial_fim preco_mensal observacoes atualizado_em tipo desconto_percent desconto_valor categoria_id " +
  "produto_ids hora_inicio hora_fim dias_semana mostrar_cardapio mostrar_tablet lojaId descontoPercent " +
  "descontoValor produtoIds produtoId categoriaId dataInicio dataFim horaInicio horaFim diasSemana " +
  "mostrarCardapio mostrarTablet canal codigo valor minimo_compra quantidade_total quantidade_usada inicio_em " +
  "fim_em quantidadeTotal minimoCompra inicioEm fimEm min_select max_select obrigatorio grupo_id preco_delta " +
  "dados cst csosn aliquota reducao_base icms_st mva fcp uf_origem uf_destino reducaoBase icmsSt ufOrigem " +
  "ufDestino ex_tipi unidade cest icms_id exTipi icmsId operacao finalidade tipo_calculo tipoCalculo criadoPor " +
  "atualizadoPor atualizado_por fonte observacao cest_sugerido cestSugerido ncm_ref segmento ncmRef regime " +
  "versao_atual regra_id versao tipo_operacao modelo_documento ambito consumidor_final contribuinte_icms " +
  "ncm_codigo cest_codigo cfop_codigo cst_icms icms_aliquota icms_reducao fcp_aliquota cst_pis pis_aliquota " +
  "cst_cofins cofins_aliquota ipi_cst ipi_aliquota ibs_aliquota cbs_aliquota imposto_seletivo beneficio_cbenef " +
  "vigencia_inicio vigencia_fim fonte_referencia publicado_em tipoOperacao modeloDocumento consumidorFinal " +
  "contribuinteIcms ncmCodigo cestCodigo cfopCodigo cstIcms icmsAliquota icmsReducao fcpAliquota cstPis " +
  "pisAliquota cstCofins cofinsAliquota ipiCst ipiAliquota ibsAliquota cbsAliquota impostoSeletivo " +
  "beneficioCbenef vigenciaInicio vigenciaFim fonteReferencia regra_global_id regra_nome versao_importada " +
  "ultima_versao_checada customizada importado_em uf template_id impressora_nome impressora_destino " +
  "impressao_auto impressoraNome impressoraDestino impressaoAuto destino imprime_nfce imprime_nfe " +
  "imprime_venda_balcao imprime_comprovante aberto_por fechado_por valor_abertura valor_fechamento valor_esperado " +
  "diferenca aberto_em fechado_em operador_abertura_id operador_fechamento_id valores_informados " +
  "codigo_conferencia tesouraria_status tesouraria_conferido_por tesouraria_conferido_em proximo_fundo_troco " +
  "caixa_id forma_pagamento_id valor_por_ponto pontos_por_real validade_dias pontosPorReal validadeDias " +
  "valorPorPonto pontos_necessarios pontosNecessarios mesa comanda atendido_em atendido_por pedido_id " +
  "cliente_telefone exp_geral facilidade tempo qualidade cardapio atendimento status_pedido recomendacao " +
  "comentario etiquetas prefixo logo_url modo_uso config_externo funcionamento categoria ordem_exibicao preco " +
  "active tempo_preparo destaque url_imagem ingredientes adicionais visivel_qr visivel_externo is_featured " +
  "featured_label featured_order disponivel setor_id email emailAnterior password senha role perfil cargoId " +
  "cargo_id accessIds ids_acesso permissoesAcoes permissoes_acoes usuario super_admin acao entidade entidade_id " +
  "user_agent codigo_evento nivel_risco usuario_email usuario_perfil dados_anteriores dados_novos resumo_dados " +
  "ip_origem dispositivo navegador analisado status_analise planoId dataTrialFim precoMensal alvo_tipo alvo modo " +
  "demo_fim valor_mensal em total troco detalhes permite_troco motivo plano email_responsavel licenca_bloqueada " +
  "documento licenca_validade config_crm ambiente serie numero chave protocolo valor_total qtd_itens qr_url " +
  "emitida_em device_id user_email plataforma standalone ultima_atividade impressora_id setorId impressoraId " +
  "setor_nome garcom itens erro_msg tentativas precisa_intervencao impresso_em pedidoId setorNome erroMsg " +
  "precisaIntervencao impressoEmISO permiteTroco capacidade localizacao permite_tablet permite_qr table command " +
  "items customer clienteTelefone pagamentoForma pagamentoMomento pagamentoTrocoPara custo estoque " +
  "controla_estoque estoque_minimo preco_promocional visivel_tablet show_on_home disponivel_hoje " +
  "dias_disponibilidade ncm_id cfop_id pis_id cofins_id ipi_id cest_id loja_fiscal_regra_id fiscal rotulo " +
  "numero_dia grupo_cliente cliente status_pagamento preparo_em pronto_em motivo_cancelamento setor_status " +
  "pagamento_forma pagamento_momento pagamento_troco_para entregador_id entregador_nome saiu_entrega_em " +
  "entregue_cliente_em codigo_entrega taxa_entrega vencimento forma_pagamento documento_fiscal_id cliente_id " +
  "empresa_convenio_id pagamento_id numero_cupom_fiscal fechamento_convenio_id nota_individual_id formaPagamento " +
  "category price cost time description badge imageUrl ingredients precoPromocional controlaEstoque estoqueMinimo " +
  "visivelTablet visivelQr visivelExterno isFeatured featuredLabel showOnHome ncmId cfopId pisId cofinsId ipiId " +
  "cestId lojaFiscalRegraId superAdmin telefone endereco matricula_convenio limite_ciclo_convenio " +
  "validade_vinculo_convenio setor_convenio autorizou_desconto_folha pode_comprar_dependentes bloqueado_convenio " +
  "motivo_bloqueio_convenio matriculaConvenio limiteCicloConvenio validadeVinculoConvenio setorConvenio " +
  "autorizouDescontoFolha podeComprarDependentes parente_id tipo_vinculo razao_social nome_fantasia " +
  "documento_tipo cnpj cpf ie contato_nome contato_telefone condicao_vencimento dia_fechamento prazo_dias " +
  "limite_credito email_nfe natureza_cfop_padrao limite_cliente_padrao forma_cobranca desconto_percentual " +
  "bloquear_apos_dias_vencido identificacao_pdv imprimir_comprovante enviar_extrato_mensal aceitar_taxa_servico " +
  "documentoTipo razaoSocial nomeFantasia contatoNome contatoTelefone condicaoVencimento diaFechamento prazoDias " +
  "limiteCredito emailNfe naturezaCfopPadrao limiteClientePadrao formaCobranca descontoPercentual " +
  "bloquearAposDiasVencido identificacaoPdv imprimirComprovante enviarExtratoMensal aceitarTaxaServico " +
  "periodo_inicio periodo_fim pago_em boleto_status boleto_id boleto_url boleto_linha_digitavel " +
  "boleto_codigo_barras composicao titulo corpo rota lido_em "
).trim().split(/\s+/);
const AUSENTE = Symbol("ausente");
const POOL = [
  undefined, null, "", 0, 1, -1, "12,5", "3.5", "abc", true, false, [], [1, 2], {}, { a: 1 }, NaN, " 08:30 ", "7:3", "25:99:99",
  "2026-01-02T03:04:05Z", "externo", "rede", "compartilhada", "valor", "impresso", "pendente", "Admin", AUSENTE, AUSENTE, 99,
];
function linhaFuzz(k) {
  const o = {};
  CAMPOS.forEach((campo, i) => {
    const v = POOL[(k * 7 + i * 13 + (k >> 2) * 3) % POOL.length];
    if (v !== AUSENTE) o[campo] = Array.isArray(v) ? [...v] : (v && typeof v === "object" ? { ...v } : v);
  });
  // Campos-chave com valores coerentes em parte das linhas (para exercitar os caminhos "normais").
  if (k % 3 === 0) Object.assign(o, { id: k + 1, nome: "N" + k, loja_id: k % 5, ativo: k % 2 === 0, perfil: "Admin", ids_acesso: k % 2 ? [] : [1, 2] });
  if (k % 4 === 0) Object.assign(o, { tipo: "rede", canal: "externo", hora_inicio: "09:05:00", status: "impresso", preco: "19.9", custo: "7", itens: [{ a: 1 }] });
  return o;
}
const N = 70;
const LINHAS = Array.from({ length: N }, (_, k) => linhaFuzz(k));
const ENTRADAS = LINHAS.map((l, k) => ({ ...l, ...(k % 2 ? {} : {
  name: "Ana", password: "123456", role: "Op", active: k % 4 === 0, accessIds: [1], lojaId: k, cargoId: "", permissoesAcoes: { a: 1 },
  price: "10", cost: null, time: 5, description: "d", badge: "b", imageUrl: "u", ingredients: [], estoque: 3, categoriaId: k, setorId: k % 3 ? null : 2, impressoraId: k % 5 ? undefined : 4,
  codigo: " ab ", quantidadeTotal: k % 3 ? "" : "7", horaInicio: "9:05", horaFim: "25:99", canal: "xx", pedidoId: k, setorNome: "c", itens: [1],
}) }));

const roteiroTudo = (dados) => () => ({ data: dados, error: null });

describe("mapeadores DB → app (uma linha por cenário)", () => {
  const leituras = [
    ["fetchProdutos", (m) => m.fetchProdutos()],
    ["fetchCupons", (m) => m.fetchCupons(2)],
    ["fetchSetoresCozinha", (m) => m.fetchSetoresCozinha()],
    ["fetchSetoresLoja", (m) => m.fetchSetoresCozinha(3)],
    ["rpcSetoresPublico", (m) => m.rpcSetoresPublico(1)],
    ["fetchImpressoras", (m) => m.fetchImpressoras()],
    ["fetchImpressoesCozinha", (m) => m.fetchImpressoesCozinha(1, { status: "pendente" })],
    ["fetchCategorias", (m) => m.fetchCategorias(1)],
    ["fetchFormasPagamento", (m) => m.fetchFormasPagamento()],
    ["fetchComandas", (m) => m.fetchComandas()],
    ["fetchClientes", (m) => m.fetchClientes()],
    ["fetchUsuarios", (m) => m.fetchUsuarios()],
    ["fetchCargos", (m) => m.fetchCargos()],
    ["fetchLojas", (m) => m.fetchLojas()],
    ["fetchPedidos", (m) => m.fetchPedidos()],
    ["fetchUsuarioPorEmail", (m) => m.fetchUsuarioPorEmail("a@b.com")],
  ];
  it("antigo == novo", async () => {
    for (const [nome, chamar] of leituras) {
      for (let k = 0; k < N; k++) {
        await comparar({ nome: nome + " " + k, chamar, roteiro: roteiroTudo(nome === "fetchUsuarioPorEmail" ? [LINHAS[k]] : [LINHAS[k]]) });
      }
      await comparar({ nome: nome + " todas", chamar, roteiro: roteiroTudo(LINHAS) });
      await comparar({ nome: nome + " vazio", chamar, roteiro: roteiroTudo([]) });
    }
    for (let k = 0; k < N; k++) {
      await comparar({ nome: "mapUsuarioDb " + k, chamar: (m) => m.mapUsuarioDb(LINHAS[k]), roteiro: () => ({}) });
    }
    await comparar({ nome: "mapUsuarioDb nulo", chamar: (m) => [m.mapUsuarioDb(null), m.mapUsuarioDb(undefined), m.mapUsuarioDb(0)], roteiro: () => ({}) });
  }, 300000);
});

describe("mapeadores app → DB (escrita)", () => {
  const resp = (k) => ({ data: LINHAS[k % N], error: null });
  const escritas = [
    ["inserirProduto", (m, e) => m.inserirProduto(e)],
    ["atualizarProduto", (m, e) => m.atualizarProduto(3, e)],
    ["inserirCupom", (m, e) => m.inserirCupom(e, e.lojaId)],
    ["atualizarCupom", (m, e) => m.atualizarCupom(3, e)],
    ["validarCupom", (m, e) => m.validarCupom({ lojaId: e.lojaId, codigo: e.codigo, valorConta: e.valor, canal: e.canal })],
    ["consumirCupom", (m, e) => m.consumirCupom({ cupomId: e.id, lojaId: e.lojaId, valorConta: e.valor, valorDesconto: e.minimoCompra, mesa: e.mesa, comandas: e.itens, clienteTelefone: e.telefone, canal: e.canal })],
    ["inserirSetorCozinha", (m, e) => m.inserirSetorCozinha(e)],
    ["atualizarSetorCozinha", (m, e) => m.atualizarSetorCozinha(3, e)],
    ["inserirImpressora", (m, e) => m.inserirImpressora(e)],
    ["atualizarImpressora", (m, e) => m.atualizarImpressora(3, e)],
    ["inserirCategoria", (m, e) => m.inserirCategoria(e.nome, e.lojaId, { setorId: e.setorId, impressoraId: e.impressoraId, ordem: e.ordem })],
    ["atualizarCategoria", (m, e) => m.atualizarCategoria(3, e)],
    ["inserirImpressoesCozinha", (m, e) => m.inserirImpressoesCozinha([e, {}])],
    ["atualizarImpressaoCozinha", (m, e) => m.atualizarImpressaoCozinha(3, e)],
    ["inserirUsuario", (m, e) => m.inserirUsuario(e)],
    ["atualizarUsuario", (m, e) => m.atualizarUsuario(3, e)],
    ["inserirFormaPagamento", (m, e) => m.inserirFormaPagamento(e)],
    ["inserirCliente", (m, e) => m.upsertCliente({ nome: e.nome, telefone: e.telefone, lojaId: e.lojaId })],
  ];
  it("antigo == novo", async () => {
    for (const [nome, chamar] of escritas) {
      for (let k = 0; k < N; k++) {
        const e = ENTRADAS[k];
        await comparar({ nome: nome + " " + k, chamar: (m) => chamar(m, e), roteiro: () => resp(k) });
      }
    }
    await comparar({ nome: "inserirImpressoesCozinha erroColuna", chamar: (m) => m.inserirImpressoesCozinha([ENTRADAS[0]]), roteiro: (k, n) => (n === 1 ? { data: null, error: { message: "column impressora_id does not exist" } } : resp(1)) });
  }, 300000);
});

describe("escutarPedidos", () => {
  it("antigo == novo", async () => {
    for (const modo of ["linhas", "vazio", "erro"]) {
      const cen = {
        nome: "escutarPedidos " + modo,
        roteiro: (k) => {
          if (k.startsWith("channel") || k.startsWith("removeChannel")) return undefined;
          if (modo === "erro") return { data: null, error: { message: "x" } };
          return { data: modo === "linhas" ? LINHAS.slice(0, 5) : [], error: null };
        },
        chamar: (m) => { const mudancas = []; const cancelar = m.escutarPedidos((l) => mudancas.push(l)); return { cancelar, mudancas }; },
      };
      const modulo = GRAVAR ? antigo : novo;
      const ctx = { trace: [], fns: [], n: {}, roteiro: cen.roteiro };
      globalThis.__ctxF4 = ctx;
      vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
      vi.setSystemTime(new Date("2026-01-02T03:04:05.000Z"));
      const { cancelar, mudancas } = cen.chamar(modulo);
      for (const fn of [...ctx.fns]) { try { fn("SUBSCRIBED"); } catch (e) { ctx.trace.push("fn-erro " + e.message); } }
      for (let i = 0; i < 8; i++) await vi.advanceTimersByTimeAsync(400);
      if (typeof cancelar === "function") cancelar();
      vi.useRealTimers();
      const h = (acumulado.escutarPedidos ??= { n: 0, hash: createHash("sha1") });
      h.n += 1;
      h.hash.update(cen.nome + "\n" + ser({ trace: ctx.trace, mudancas }) + "\n");
    }
  }, 60000);
});

describe("conferência final", () => {
  it("o comportamento é idêntico ao anterior à reescrita", () => {
    const atual = Object.fromEntries(Object.entries(acumulado).map(([g, h]) => [g, { n: h.n, hash: h.hash.digest("hex") }]));
    if (GRAVAR) { writeFileSync(GOLDEN, JSON.stringify(atual, null, 2) + "\n"); return; }
    expect(atual).toEqual(JSON.parse(readFileSync(GOLDEN, "utf8")));
  });
});
