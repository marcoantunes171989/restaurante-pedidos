// @vitest-environment jsdom
// Fecha uma conta no PDV de verdade (componente real) e confere o que acontece com a NFC-e: emite, relê o cadastro fiscal na hora
// quando o que está em memória está velho, e DIZ por que não emitiu (em vez de mostrar só o recibo, em silêncio).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((consulta) => ({ matches: true, media: consulta, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.stubEnv("VITE_FISCAL_EMISSAO_PDV", "true");
vi.setConfig({ testTimeout: 60000 }); // a 1ª importação do PDV completo é lenta quando a suíte roda em paralelo
// DANFE/NFC-e (fiscal) continua pelo QZ Tray direto em uma impressora por nome, fora do escopo do ACBrMonitor,
// que atende só o cupom NÃO fiscal (pedido do usuário, 06/12/2026).
vi.mock("../../lib/fiscal/qzTray.js", () => ({ imprimirViaQz: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }) }));
// A impressão de 80 mm NÃO fiscal (comprovante, pré-conta etc.) tenta o ACBrMonitor antes da janela do navegador
// (ver pdvCuponsTermicos.js). Aqui ele é simulado para cair sempre rápido na janela, sem esperar uma conexão real.
vi.mock("../../lib/fiscal/acbrEscPos.js", () => ({
  imprimirViaAcbr: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }),
  abrirGavetaViaAcbr: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }),
}));

// ---------------------------------------------------------------- Estado compartilhado dos testes
let raiz = null;
let contenedor = null;
let chamadas = []; // registro de tudo que a tela chamou: "rpc:...", "from:...", "fetch:..."

beforeEach(async () => {
  chamadas = [];
  const { imprimirViaQz } = await import("../../lib/fiscal/qzTray.js");
  imprimirViaQz.mockReset().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" });
  const { imprimirViaAcbr } = await import("../../lib/fiscal/acbrEscPos.js");
  imprimirViaAcbr.mockReset().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" });
});
afterEach(() => {
  if (raiz) act(() => raiz.unmount());
  contenedor?.remove();
  raiz = null;
  contenedor = null;
});

const aguardar = (ms = 30) => act(async () => { await new Promise((resolver) => setTimeout(resolver, ms)); });
const porTestId = (id) => contenedor.querySelector(`[data-testid="${id}"]`);
const botaoFinalizar = () => porTestId("btn-finalizar-f12");
const botaoComTextoExato = (texto) => [...contenedor.querySelectorAll("button")].find((botao) => (botao.textContent || "").trim() === texto);

// Escreve em um campo do jeito que o React percebe (setter nativo + evento input).
async function digitarNoCampo(campo, valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Digita um valor (em centavos, ex.: "5698" = R$ 56,98) no campo "Valor a pagar" e clica em Lançar. */
async function lancarValorNoCampo(centavos) {
  await digitarNoCampo(porTestId("receber-pagamento-valor"), centavos);
  await act(async () => { porTestId("receber-pagamento-lancar").click(); });
}

// ---------------------------------------------------------------- Cenário: uma conta de 2 X-Salada (R$ 51,80 + 10% = R$ 56,98)
const PEDIDOS_DA_CONTA = [{
  id: "P1", lojaId: 9, table: "Externo · Consumo no local", command: "C1", status: "delivered", paymentStatus: "open", createdAtISO: "2026-11-20T10:00:00Z",
  items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 2 }],
}];
const PRODUTOS_DA_LOJA = [{ id: 45, name: "X-Salada", lojaId: 9, active: true, lojaFiscalRegraId: 3, fiscal: { creditoSnAliquota: 1.25 } }];
const CONTEXTO_FISCAL = { lojaFiscalRegras: [{ id: 3, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "101", cstPis: "49", cstCofins: "49" }] };
const CONFIGURACAO_FISCAL = { mapaMeios: { "id:1": "01", "id:4": "17" }, regras: { taxaServico: "outras_despesas" } };
const FORMAS_DINHEIRO_E_PIX = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }, { id: 4, nome: "PIX", tipo: "pix", active: true }];
const OPERADOR_ADMIN = { id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] };
const LOJA_DE_TESTE = { id: 9, nome: "Burger Station" };

// Cadastro fiscal completo da empresa: o caixa confere cada campo antes de reservar o número da nota.
const EMITENTE_COMPLETO = {
  razaoSocial: "Burger Teste Ltda", inscricaoEstadual: "110042490114", crt: "1", cep: "01001000", logradouro: "Rua das Flores",
  numero: "100", bairro: "Centro", municipio: "São Paulo", codigoMunicipioIbge: "3550308", uf: "SP", nfceSerie: 1,
};
// Emitente (como o PDV o guarda em memória) já habilitado para NFC-e em homologação.
const emitenteEmHomologacao = () => ({ ...EMITENTE_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" });
// Emitente como está gravado no banco (colunas em snake_case) em homologação.
const EMITENTE_NO_BANCO_EM_HOMOLOGACAO = {
  id: 1, loja_id: 9, nfce_habilitada: true, nfe_habilitada: false, nfce_ambiente: "homologacao", crt: "1", uf: "SP", razao_social: "Burger Teste Ltda",
  inscricao_estadual: "110042490114", cep: "01001000", logradouro: "Rua das Flores", numero: "100", bairro: "Centro", municipio: "São Paulo",
  codigo_municipio_ibge: "3550308", nfce_serie: 1,
};

// Banco simulado: o que o cadastro fiscal da empresa diz AGORA (pode diferir do que o PDV tinha em memória).
// `regrasFrescas`: resposta de loja_fiscal_regra lida AGORA do banco (pode trazer uma regra que o `ctxFiscal` em memória
// não tem; mesma lógica do cadastro fiscal do emitente, aplicada à regra).
function criarSupabaseComEmitente(emitenteNoBanco, regrasFrescas = null) {
  return {
    auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) },
    rpc: async (nome) => {
      chamadas.push("rpc:" + nome);
      if (nome === "app_fiscal_emitente_da_loja") return { data: { ok: true, emitente: emitenteNoBanco }, error: null };
      if (nome === "app_fiscal_config_venda") return { data: { ok: true, mapa_meios: { "id:1": "01", "id:4": "17" }, taxa_servico_tratamento: "outras_despesas" }, error: null };
      if (nome === "app_fiscal_reservar_documento") return { data: { ok: true, documento_id: "D1", modelo: 65, serie: 1, numero: 7, ambiente: "homologacao", status: "reservado" }, error: null };
      return { data: { ok: true }, error: null };
    },
    from: (tabela) => {
      chamadas.push("from:" + tabela);
      return { select: () => ({ eq: async () => ({ data: tabela === "loja_fiscal_regra" ? (regrasFrescas || []) : [], error: null }) }) };
    },
  };
}

// Resposta padrão do servidor de emissão: nota 7 autorizada. Registra cada chamada em `chamadas`.
const buscaQueAutoriza = async (url, init) => {
  chamadas.push(`fetch:${url}:${JSON.parse(init.body).acao}`);
  return { status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 7 }) };
};

// Servidor de emissão que devolve `emissao` e, para a ação "danfe", o DANFE de exemplo.
function buscaComEmissao(emissao, danfe) {
  return async (url, init) => {
    const corpo = JSON.parse(init.body);
    chamadas.push(`fetch:${url}:${corpo.acao}`);
    if (corpo.acao === "danfe") return { status: 200, json: async () => ({ ok: true, modelo: 65, danfe }) };
    return { status: 200, json: async () => emissao };
  };
}

// Monta o PDV, paga R$ 56,98 em dinheiro e fecha a conta; devolve as baixas feitas e o texto final da tela.
async function fecharConta({ emitenteFiscal, supabase, fetchFn, baixaRetorno, impressoras = [], ctxFiscal = CONTEXTO_FISCAL }) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  globalThis.fetch = fetchFn || buscaQueAutoriza;
  contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  raiz = createRoot(contenedor);
  const baixas = [];
  await act(async () => raiz.render(
    <CashierPdv
      orders={PEDIDOS_DA_CONTA} formasPagamento={FORMAS_DINHEIRO_E_PIX} lojaInfo={LOJA_DE_TESTE} currentUser={OPERADOR_ADMIN} caixaAberto={{ id: 1 }}
      products={PRODUTOS_DA_LOJA} emitenteFiscal={emitenteFiscal} ctxFiscal={ctxFiscal} configFiscalVenda={CONFIGURACAO_FISCAL} supabase={supabase}
      impressoras={impressoras}
      baixarComandas={async (...argumentos) => {
        baixas.push(argumentos);
        return baixaRetorno === undefined ? { alertas: [] } : baixaRetorno === "recusada" ? undefined : baixaRetorno;
      }}
    />,
  ));
  await aguardar(50);
  if (!porTestId("receber-pagamento-valor")) await act(async () => { botaoFinalizar().click(); }); // passo 1 → Pagamento
  await lancarValorNoCampo("5698"); // R$ 56,98 em dinheiro (51,80 + 10% de serviço)
  await aguardar();
  await act(async () => { botaoFinalizar().click(); });
  await aguardar();
  await act(async () => { botaoFinalizar().click(); });
  await aguardar(300);
  return { baixas, tela: contenedor.textContent.replace(/\s+/g, " ") };
}

describe("PDV: fechar a conta e a NFC-e", () => {
  it("empresa em homologação: grava a venda, reserva o número, pede a emissão ao servidor e a tela mostra a nota autorizada", async () => {
    const { baixas, tela } = await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO) });
    expect(baixas).toHaveLength(1);
    expect(chamadas).toContain("rpc:app_fiscal_reservar_documento");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("NFC-e nº 7 autorizada");
  });

  it('ctxFiscal.lojaFiscalRegras vazio em memória (realtime perdido): relê a regra da loja AGORA e emite, sem "Sem configuração fiscal"', async () => {
    const regraLidaAgora = { id: 3, loja_id: 9, ncm_codigo: "21069090", cfop_codigo: "5102", csosn: "101", cst_pis: "49", cst_cofins: "49" };
    const { tela } = await fecharConta({
      emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO, [regraLidaAgora]),
      ctxFiscal: { lojaFiscalRegras: [] }, // a aba nunca recebeu (ou perdeu) a atualização por realtime
    });
    expect(chamadas).toContain("from:loja_fiscal_regra");
    expect(tela).not.toContain("Sem configuração fiscal");
    expect(tela).toContain("NFC-e nº 7 autorizada");
  });

  it("janela de emissão: mostra os passos reais da comunicação com a SEFAZ e, no fim, o resultado com a pergunta sobre o cupom", async () => {
    const { tela } = await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO) });
    expect(porTestId("emissao-fiscal-modal")).toBeTruthy();
    expect(tela).toContain("Emissão da NFC-e nº 7");
    expect(tela).toContain("Processo concluído");
    expect(tela).toContain("Venda conferida");
    expect(tela).toContain("Dados fiscais conferidos");
    expect(tela).toContain("Numeração reservada (nº 7)");
    for (const textoNaTela of ["Deseja visualizar o cupom?", "Sim, visualizar", "Não, só salvar"]) {
      expect(tela).toContain(textoNaTela);
    }
  });

  it("cadastro em memória VELHO (simulação) com o banco já em homologação: relê na hora e emite", async () => {
    const cadastroVelho = { lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "simulacao" };
    const { tela } = await fecharConta({ emitenteFiscal: cadastroVelho, supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO) });
    expect(chamadas).toContain("rpc:app_fiscal_emitente_da_loja");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("NFC-e nº 7 autorizada");
  });

  it("cadastro ainda não carregado (null) mas o banco permite emitir: também emite", async () => {
    await fecharConta({ emitenteFiscal: null, supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO) });
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
  });

  it("empresa realmente em simulação: não emite e a tela explica o motivo (não fica só o recibo)", async () => {
    const emitenteEmSimulacao = { id: 1, loja_id: 9, nfce_habilitada: true, nfe_habilitada: false, nfce_ambiente: "simulacao" };
    const { baixas, tela } = await fecharConta({
      emitenteFiscal: { lojaId: 9, nfceHabilitada: true, nfceAmbiente: "simulacao" }, supabase: criarSupabaseComEmitente(emitenteEmSimulacao),
    });
    expect(baixas).toHaveLength(1); // a venda é gravada
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("Nota fiscal não emitida");
    expect(tela).toMatch(/simulação/);
  });

  it("sem nenhum cadastro fiscal: não emite e avisa", async () => {
    const { tela } = await fecharConta({ emitenteFiscal: null, supabase: criarSupabaseComEmitente(null) });
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("Nota fiscal não emitida");
    expect(tela).toMatch(/não carregado/);
  });

  // A janela de emissão (passos da SEFAZ) já mostra o resultado da nota e o botão de abrir o DANFE/cupom:
  // a tela "Pagamento concluído" por cima não repete esse mesmo aviso nem esse botão.
  it("nota emitida: a tela 'Pagamento concluído' não repete o aviso nem o botão da nota (a janela de emissão já mostrou)", async () => {
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO) });
    const botaoFecharJanela = [...contenedor.querySelectorAll('[data-testid="emissao-fiscal-modal"] button')].find((botao) => (botao.textContent || "").trim() === "Fechar");
    await act(async () => { botaoFecharJanela.click(); });
    expect(porTestId("emissao-fiscal-modal")).toBeNull();
    expect(contenedor.textContent).toContain("Pagamento concluído");
    expect([...contenedor.querySelectorAll("button")].some((botao) => (botao.textContent || "").trim().startsWith("Imprimir nota fiscal"))).toBe(false);
  });
});

// ── Quando a NFC-e é emitida: só no fechamento da conta, com o total coberto ─────────────────────────────────────────
describe("PDV: a nota só sai no fechamento, com o valor total coberto (conta dividida em vários pagamentos)", () => {
  let reservas = [];
  beforeEach(() => { reservas = []; });

  // Banco que, além de responder como o simulado, guarda os parâmetros de cada reserva de número.
  function criarBancoQueGuardaReservas() {
    const banco = criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO);
    return { ...banco, rpc: async (nome, parametros) => { if (nome === "app_fiscal_reservar_documento") reservas.push(parametros); return banco.rpc(nome, parametros); } };
  }

  async function montarCaixa(pedidos = PEDIDOS_DA_CONTA) {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    globalThis.fetch = buscaQueAutoriza;
    contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    raiz = createRoot(contenedor);
    const baixas = [];
    const propriedades = {
      formasPagamento: FORMAS_DINHEIRO_E_PIX, lojaInfo: LOJA_DE_TESTE, currentUser: OPERADOR_ADMIN, caixaAberto: { id: 1 },
      products: PRODUTOS_DA_LOJA, emitenteFiscal: emitenteEmHomologacao(), ctxFiscal: CONTEXTO_FISCAL, configFiscalVenda: CONFIGURACAO_FISCAL,
      supabase: criarBancoQueGuardaReservas(), baixarComandas: async (...argumentos) => { baixas.push(argumentos); return { alertas: [] }; },
    };
    await act(async () => raiz.render(<CashierPdv orders={pedidos} {...propriedades} />));
    await aguardar(50);
    return { baixas, rerender: (novosPedidos) => act(async () => raiz.render(<CashierPdv orders={novosPedidos} {...propriedades} />)) };
  }

  // Escolhe a forma (indo ao passo de pagamento se preciso) e lança o valor em centavos.
  const receberNaForma = async (forma, centavos) => {
    if (!porTestId("receber-pagamento-valor")) await act(async () => { botaoFinalizar().click(); });
    await act(async () => { botaoComTextoExato(forma).click(); });
    await lancarValorNoCampo(centavos);
    await aguardar();
  };

  it("pagando em DUAS formas: com só a 1ª parcela o botão não fecha e nada é gravado nem emitido; com o total coberto, fecha e emite UMA nota com as duas formas", async () => {
    const { baixas } = await montarCaixa();
    await receberNaForma("PIX", "2000"); // R$ 20,00 de R$ 56,98
    expect(botaoFinalizar().disabled).toBe(true);
    await act(async () => { botaoFinalizar().click(); });
    await aguardar();
    expect(baixas).toHaveLength(0);
    expect(reservas).toHaveLength(0);
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");

    await receberNaForma("Dinheiro", "3698"); // R$ 36,98 → total coberto (20,00 + 36,98 = 56,98)
    expect(botaoFinalizar().disabled).toBe(false);
    expect(baixas).toHaveLength(0); // registrar o recebimento ainda não fecha a venda nem emite a nota
    expect(reservas).toHaveLength(0);
    await act(async () => { botaoFinalizar().click(); });
    await aguardar();
    await act(async () => { botaoFinalizar().click(); });
    await aguardar(300);

    expect(baixas).toHaveLength(1);
    expect(reservas).toHaveLength(1); // uma nota só
    const venda = reservas[0].p_rascunho.venda;
    expect(venda.pagamentos.map((pagamento) => pagamento.meio)).toEqual(["17", "01"]);
    expect(venda.pagamentos.map((pagamento) => pagamento.valor)).toEqual([20, 36.98]);
    expect(venda.totais).toMatchObject({ vNF: 56.98, vPag: 56.98, vTroco: 0 });
    expect(chamadas.filter((chamada) => chamada === "fetch:/api/fiscal-emitir:emitir")).toHaveLength(1);
  });

  it("valor recebido MENOR que o total: 'Fechar conta' fica bloqueado e avisa quanto falta (nenhuma nota)", async () => {
    const { baixas } = await montarCaixa();
    await receberNaForma("PIX", "5000"); // R$ 50,00 de R$ 56,98
    expect(botaoFinalizar().disabled).toBe(true);
    await act(async () => { botaoFinalizar().click(); });
    await aguardar();
    expect(baixas).toHaveLength(0);
    expect(reservas).toHaveLength(0);
  });

  it("duas contas separadas (itens separados em outra mesa): cada uma fecha e emite a SUA nota, com o SEU total e chave própria", async () => {
    const contaA = { ...PEDIDOS_DA_CONTA[0], id: "P1", table: "Mesa 3", command: "C1", items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 1 }] }; // 25,90 + 10% = 28,49
    const contaB = { ...PEDIDOS_DA_CONTA[0], id: "P2", table: "Mesa 4", command: "C2", items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 2 }] }; // 51,80 + 10% = 56,98
    const fecharContaSeparada = async (pedidos, centavos) => {
      const { baixas } = await montarCaixa(pedidos);
      await receberNaForma("PIX", centavos);
      await act(async () => { botaoFinalizar().click(); });
      await aguardar();
      await act(async () => { botaoFinalizar().click(); });
      await aguardar(300);
      expect(baixas).toHaveLength(1);
      act(() => raiz.unmount());
      contenedor.remove();
      raiz = null;
      contenedor = null;
    };
    await fecharContaSeparada([contaA], "2849");
    await fecharContaSeparada([contaB], "5698");
    expect(reservas).toHaveLength(2);
    expect(reservas.map((reserva) => reserva.p_rascunho.venda.totais.vNF)).toEqual([28.49, 56.98]);
    expect(new Set(reservas.map((reserva) => reserva.p_idempotency_key)).size).toBe(2); // nunca a mesma nota duas vezes
  });
});

// NFC-e: a janela de impressão abre no clique de pagar e a nota imprime SOZINHA assim que a SEFAZ autoriza.
// O QR Code é simulado para não depender da biblioteca real.
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,AAAA" } }));

// DANFE de exemplo devolvido pela ação "danfe" do servidor.
const DANFE_DE_EXEMPLO = {
  numero: 7, serie: 1, chave: "3".repeat(44), urlChave: "https://www.nfce.fazenda.sp.gov.br/consulta", dhEmi: "2026-11-20T15:00:00Z", homologacao: true,
  qrCode: "https://qr", emitente: { cnpj: "44422195000133", nome: "Burger Station", endereco: "Rua A, 1" },
  itens: [{ cProd: "45", xProd: "X-Salada", qCom: 2, uCom: "UN", vUnCom: 25.9, vProd: 51.8 }],
  totais: { qtdItens: 1, vProd: 51.8, vNF: 56.98 }, pagamentos: [{ tPag: "01", vPag: 56.98 }], troco: 0,
  protocolo: { nProt: "135", dhRecbto: "2026-11-20T15:00:05Z" }, consumidor: null,
};
const TITULO_DO_DANFE = "Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica";

// Janela de impressão falsa: guarda o que for escrito e registra o fechamento.
function criarJanelaDeImpressao() {
  const janela = { escritos: [], closed: false, document: { write(html) { janela.escritos.push(html); }, open() {}, close() {} }, close() { janela.closed = true; } };
  return janela;
}
const janelaTemDanfe = (janela) => janela.escritos.join("").includes(TITULO_DO_DANFE);

describe("PDV: o DANFE/cupom só é visualizado sob demanda (não abre sozinho)", () => {
  let janela = null;
  let aberturas = 0;
  // Cada teste começa sem nenhuma janela aberta.
  beforeEach(() => {
    aberturas = 0;
    janela = criarJanelaDeImpressao();
    vi.spyOn(window, "open").mockImplementation(() => { aberturas += 1; return janela; });
  });

  it("autorizada: não abre janela sozinha; ao clicar 'Sim, visualizar' mostra o cupom sem imprimir sozinho", async () => {
    const { tela } = await fecharConta({
      emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO),
      fetchFn: buscaComEmissao({ ok: true, situacao: "autorizada", numero: 7 }, DANFE_DE_EXEMPLO),
    });
    expect(aberturas).toBe(0); // nada abre sozinho ao fechar a conta
    expect(tela).toContain("Deseja visualizar o cupom?");
    const botaoVisualizar = botaoComTextoExato("Sim, visualizar");
    await act(async () => { botaoVisualizar.click(); });
    await aguardar();
    expect(aberturas).toBe(1);
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:danfe");
    const cupomAberto = janela.escritos.join("");
    expect(cupomAberto).toContain(TITULO_DO_DANFE);
    expect(cupomAberto).not.toContain("window.onload"); // só visualização: não imprime sozinho ao carregar
    expect(cupomAberto).toContain('onclick="window.print()"'); // o operador decide se e quando imprime
    expect(cupomAberto).toContain("QR Code da NFC-e");
    expect(contenedor.textContent).toContain("cupom aberto para visualização");
  });

  it("'Não, só salvar' não abre janela alguma e confirma que a nota já ficou salva", async () => {
    const { tela } = await fecharConta({
      emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO),
      fetchFn: buscaComEmissao({ ok: true, situacao: "autorizada", numero: 7 }, DANFE_DE_EXEMPLO),
    });
    expect(tela).toContain("Deseja visualizar o cupom?");
    const botaoSalvar = botaoComTextoExato("Não, só salvar");
    await act(async () => { botaoSalvar.click(); });
    expect(aberturas).toBe(0);
    expect(contenedor.textContent).toContain("Nota salva. Veja em Fiscal › Notas Emitidas quando quiser imprimir.");
  });

  it("nota rejeitada pela SEFAZ: não abre nada nem pergunta; a tela explica o motivo", async () => {
    const { tela } = await fecharConta({
      emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO),
      fetchFn: buscaComEmissao({ ok: false, situacao: "rejeitada", cStat: 373, xMotivo: "Rejeição: teste" }, DANFE_DE_EXEMPLO),
    });
    expect(aberturas).toBe(0);
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:danfe"); // sem nota, sem DANFE
    expect(tela).not.toContain("Deseja visualizar");
    expect(tela).toContain("rejeitada");
  });

  it("loja com emissão desligada: a janela nem chega a abrir", async () => {
    await fecharConta({
      emitenteFiscal: { lojaId: 9, nfceHabilitada: true, nfceAmbiente: "simulacao" },
      supabase: criarSupabaseComEmitente({ ...EMITENTE_NO_BANCO_EM_HOMOLOGACAO, nfce_ambiente: "simulacao" }),
    });
    expect(aberturas).toBe(0);
  });
});

// O setor Impressoras aceita mais de uma impressora marcada "imprime sozinho" por tipo de documento (não só uma):
// cada uma marcada recebe a sua própria cópia da NFC-e, automaticamente.
describe("PDV: mais de uma impressora marcada para NFC-e", () => {
  const IMPRESSORA_CAIXA_01 = { id: 1, nome: "Caixa 01", ativo: true, imprimeNfce: true, impressaoAuto: true };
  const IMPRESSORA_CAIXA_02 = { id: 2, nome: "Caixa 02", ativo: true, imprimeNfce: true, impressaoAuto: true };
  const buscaAutorizada = () => buscaComEmissao({ ok: true, situacao: "autorizada", numero: 7 }, DANFE_DE_EXEMPLO);
  const bancoPadrao = () => criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO);

  let janelasAbertas = [];
  beforeEach(() => {
    janelasAbertas = [];
    vi.spyOn(window, "open").mockImplementation(() => {
      const janela = criarJanelaDeImpressao();
      janelasAbertas.push(janela);
      return janela;
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("2 impressoras marcadas (NFC-e): abrem 2 janelas no clique e as 2 recebem a nota, sem precisar de 'Sim, visualizar'", async () => {
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: bancoPadrao(), fetchFn: buscaAutorizada(), impressoras: [IMPRESSORA_CAIXA_01, IMPRESSORA_CAIXA_02] });
    // 2 das 3 primeiras janelas são as cópias da NFC-e (a 3ª é a 2ª via "cupom não fiscal").
    expect(janelasAbertas.length).toBeGreaterThanOrEqual(2);
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:danfe");
    const janelasComDanfe = janelasAbertas.filter(janelaTemDanfe);
    expect(janelasComDanfe).toHaveLength(2);
    janelasComDanfe.forEach((janela) => { expect(janela.escritos.join("")).toContain("window.print()"); expect(janela.closed).toBe(false); });
  });

  it("com QZ Tray disponível nesta máquina: sai direto na impressora pelo Destino e a janela aberta no clique nunca é escrita", async () => {
    const { imprimirViaQz } = await import("../../lib/fiscal/qzTray.js");
    imprimirViaQz.mockResolvedValue({ ok: true });
    const impressoraComDestino = { id: 1, nome: "Caixa 01", destino: "EPSON TM-T20 (Caixa 01)", ativo: true, imprimeNfce: true, impressaoAuto: true };
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: bancoPadrao(), fetchFn: buscaAutorizada(), impressoras: [impressoraComDestino] });
    expect(imprimirViaQz).toHaveBeenCalledWith("EPSON TM-T20 (Caixa 01)", expect.any(String), { larguraMm: 80 });
    expect(janelasAbertas.filter(janelaTemDanfe)).toHaveLength(0); // nunca escrita: quem imprimiu foi o QZ Tray, não a janela
  });

  it("uma das 2 impressoras com pop-up bloqueado: a outra ainda imprime normalmente", async () => {
    let aberturasFeitas = 0;
    vi.spyOn(window, "open").mockImplementation(() => {
      aberturasFeitas += 1;
      if (aberturasFeitas === 1) return null; // o navegador bloqueou a 1ª
      const janela = criarJanelaDeImpressao();
      janelasAbertas.push(janela);
      return janela;
    });
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: bancoPadrao(), fetchFn: buscaAutorizada(), impressoras: [IMPRESSORA_CAIXA_01, IMPRESSORA_CAIXA_02] });
    expect(janelasAbertas.filter(janelaTemDanfe)).toHaveLength(1);
  });

  it("rejeitada pela SEFAZ: as 2 janelas abertas no clique são fechadas em branco (nenhuma fica pendurada)", async () => {
    const rejeicao = buscaComEmissao({ ok: false, situacao: "rejeitada", cStat: 373, xMotivo: "Rejeição: teste" }, DANFE_DE_EXEMPLO);
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: bancoPadrao(), fetchFn: rejeicao, impressoras: [IMPRESSORA_CAIXA_01, IMPRESSORA_CAIXA_02] });
    expect(janelasAbertas.length).toBe(2);
    janelasAbertas.forEach((janela) => expect(janela.closed).toBe(true));
  });
});

// A NFC-e depende do PAGAMENTO gravado, e não do estoque ou do histórico: uma falha nessas etapas não pode deixar a venda sem nota.
describe("PDV: NFC-e quando a baixa da venda falha em parte", () => {
  it("estoque ou histórico falharam, mas os pedidos já constam como PAGOS: a NFC-e sai mesmo assim", async () => {
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO), baixaRetorno: { alertas: [], erro: true, pagamentoGravado: true } });
    expect(chamadas).toContain("rpc:app_fiscal_reservar_documento");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
  });

  it("pagamento NÃO gravado (erro antes de marcar como pago): nenhum número é reservado", async () => {
    const baixaComErro = { alertas: [], erro: true };
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO), baixaRetorno: baixaComErro });
    expect(chamadas).not.toContain("rpc:app_fiscal_reservar_documento"); // nenhum número reservado
  });

  it("pagamento recusado (sem permissão ou já pago, sem retorno): não reserva número nem emite", async () => {
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO), baixaRetorno: "recusada" });
    expect(chamadas).not.toContain("rpc:app_fiscal_reservar_documento"); // nem reserva
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");
  });
});

// Venda paga que ficou SEM nota (emissão interrompida ou com falha antes de reservar o número): fica na fila do aparelho e o
// caixa emite de novo com "Emitir agora", sem risco de duplicar.
describe("PDV: venda sem nota fiscal (recuperação)", () => {
  const CHAVE_DA_FILA = "pp.vendasSemNota.v1";
  const filaDeVendasSemNota = () => JSON.parse(localStorage.getItem(CHAVE_DA_FILA) || "[]");
  beforeEach(() => { try { localStorage.clear(); } catch { /* sem storage */ } });

  // Banco cuja reserva de número falha enquanto `reservaLiberada.valor` for falso.
  const criarBancoComReservaInstavel = (reservaLiberada) => {
    const banco = criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO);
    return {
      ...banco,
      rpc: async (nome, parametros) => (nome === "app_fiscal_reservar_documento" && !reservaLiberada.valor
        ? (chamadas.push("rpc:" + nome), { data: null, error: { message: "timeout do banco" } })
        : banco.rpc(nome, parametros)),
    };
  };

  it("a reserva do número falhou: a venda continua paga, fica na fila e aparece o aviso com Emitir agora; ao emitir, sai da fila", async () => {
    const reservaLiberada = { valor: false };
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarBancoComReservaInstavel(reservaLiberada) });
    expect(filaDeVendasSemNota()).toHaveLength(1); // ficou na fila
    // fecha a janela de pagamento concluído
    const botaoVoltar = [...contenedor.querySelectorAll("button")].find((botao) => /Voltar ao PDV/.test(botao.textContent || ""));
    await act(async () => { botaoVoltar?.click(); });
    await aguardar();
    expect(porTestId("vendas-sem-nota")).not.toBeNull();
    expect(contenedor.textContent).toContain("Venda sem nota fiscal");

    reservaLiberada.valor = true; // o banco voltou
    chamadas.length = 0;
    await act(async () => { porTestId("emitir-venda-sem-nota").click(); });
    await aguardar(300);
    expect(chamadas).toContain("rpc:app_fiscal_reservar_documento");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
    expect(filaDeVendasSemNota()).toHaveLength(0); // a nota existe: sai da fila
    expect(porTestId("vendas-sem-nota")).toBeNull();
  });

  it("venda com nota emitida normalmente não deixa nada na fila", async () => {
    await fecharConta({ emitenteFiscal: emitenteEmHomologacao(), supabase: criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO) });
    expect(filaDeVendasSemNota()).toHaveLength(0);
  });
});

// Endereço de entrega (migration 207): aparece no comprovante impresso depois do pagamento.
describe("PDV: comprovante de entrega com o endereço", () => {
  const ENDERECO_DO_PEDIDO = { CEP: "01310100", xLgr: "Avenida Paulista", nro: "1000", xCpl: "", xBairro: "Bela Vista", xMun: "São Paulo", UF: "SP", cMun: "3550308" };
  const PEDIDO_DE_ENTREGA = [{ ...PEDIDOS_DA_CONTA[0], table: "Externo · Entrega", command: "EXT-000001", customer: "Maria Teste" }];
  let textoImpresso = "";
  beforeEach(() => {
    textoImpresso = "";
    // spyOn (e não atribuição): um bloco anterior deixa window.open espionado e atribuir por cima não troca a espiã.
    vi.spyOn(window, "open").mockImplementation(() => ({ document: { open() {}, write(trecho) { textoImpresso += trecho; }, close() {} }, close() {}, focus() {}, print() {} }));
    try { localStorage.clear(); } catch { /* sem storage */ }
  });
  afterEach(() => { vi.restoreAllMocks(); });

  async function fecharEImprimir({ numeroNaNota = null } = {}) {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    globalThis.fetch = async () => ({ status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 7 }) });
    const banco = criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO);
    const supabase = {
      ...banco,
      rpc: async (nome, parametros) => (nome === "app_pedido_endereco_entrega"
        ? { data: { ok: true, enderecos: [{ pedido_id: "P1", endereco: ENDERECO_DO_PEDIDO }] }, error: null }
        : banco.rpc(nome, parametros)),
    };
    contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    raiz = createRoot(contenedor);
    await act(async () => raiz.render(
      <CashierPdv
        orders={PEDIDO_DE_ENTREGA} formasPagamento={[{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }]} lojaInfo={LOJA_DE_TESTE} currentUser={OPERADOR_ADMIN}
        caixaAberto={{ id: 1 }} products={PRODUTOS_DA_LOJA} emitenteFiscal={emitenteEmHomologacao()} ctxFiscal={CONTEXTO_FISCAL}
        configFiscalVenda={{ ...CONFIGURACAO_FISCAL, entregaNfce: { ativo: true } }} supabase={supabase} baixarComandas={async () => ({ alertas: [] })}
      />,
    ));
    await aguardar(50);
    const campoPeloTitulo = (titulo) => [...contenedor.querySelectorAll("label")].find((rotulo) => rotulo.querySelector("span")?.textContent === titulo)?.querySelector("input");
    await act(async () => { botaoFinalizar().click(); }); // → Pagamento
    await lancarValorNoCampo("5180"); // entrega não tem taxa de serviço
    await aguardar();
    await act(async () => { botaoFinalizar().click(); }); // → Fechar
    await aguardar();
    if (numeroNaNota) {
      await act(async () => { [...contenedor.querySelectorAll("label")].find((rotulo) => rotulo.textContent.includes("Entrega a domicílio")).querySelector("input").click(); });
      expect(campoPeloTitulo("Rua").value).toBe("Avenida Paulista"); // veio do pedido
      await digitarNoCampo(porTestId("campo-documento-nota"), "529.982.247-25");
      await digitarNoCampo(campoPeloTitulo("Número"), numeroNaNota);
    }
    await act(async () => { botaoFinalizar().click(); }); // fecha
    await aguardar(300);
    textoImpresso = "";
    const botaoImprimir = [...document.querySelectorAll("button")].find((botao) => (botao.textContent || "").trim().startsWith("Imprimir retirada / entrega"));
    await act(async () => { botaoImprimir.click(); });
    // abrirCupomTermico agora é assíncrono (tenta o ACBrMonitor antes de cair na janela do navegador, ver
    // pdvCuponsTermicos.js); sem esta espera, a leitura de `textoImpresso` corre antes de o fallback escrever o conteúdo.
    await aguardar(50);
  }

  it("sem endereço digitado na nota: imprime o que foi informado no pedido", async () => {
    await fecharEImprimir();
    expect(textoImpresso).toContain("COMPROVANTE DE ENTREGA");
    expect(textoImpresso).toContain("Avenida Paulista, 1000 · Bela Vista · São Paulo - SP · CEP 01310100");
  });

  it("operador corrigiu o endereço na nota: imprime o corrigido", async () => {
    await fecharEImprimir({ numeroNaNota: "2000" });
    expect(textoImpresso).toContain("Avenida Paulista, 2000");
    expect(textoImpresso).not.toContain("Avenida Paulista, 1000");
  });
});

// CPF/CNPJ informado no passo "Fechar" tem de chegar ao rascunho da nota (e daí ao XML).
describe("PDV: CPF/CNPJ na nota", () => {
  let reservas = [];
  beforeEach(() => { reservas = []; try { localStorage.clear(); } catch { /* sem storage */ } });

  async function fecharComDocumento(documento, { viaTecla = false } = {}) {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    globalThis.fetch = buscaQueAutoriza;
    const banco = criarSupabaseComEmitente(EMITENTE_NO_BANCO_EM_HOMOLOGACAO);
    const supabase = { ...banco, rpc: async (nome, parametros) => { if (nome === "app_fiscal_reservar_documento") reservas.push(parametros); return banco.rpc(nome, parametros); } };
    contenedor = document.createElement("div");
    document.body.appendChild(contenedor);
    raiz = createRoot(contenedor);
    await act(async () => raiz.render(
      <CashierPdv
        orders={PEDIDOS_DA_CONTA} formasPagamento={FORMAS_DINHEIRO_E_PIX} lojaInfo={LOJA_DE_TESTE} currentUser={OPERADOR_ADMIN} caixaAberto={{ id: 1 }}
        products={PRODUTOS_DA_LOJA} emitenteFiscal={emitenteEmHomologacao()} ctxFiscal={CONTEXTO_FISCAL} configFiscalVenda={CONFIGURACAO_FISCAL}
        supabase={supabase} baixarComandas={async () => ({ alertas: [] })}
      />,
    ));
    await aguardar(50);
    await act(async () => { botaoFinalizar().click(); }); // → Pagamento
    await lancarValorNoCampo("5698");
    await aguardar();
    await act(async () => { botaoFinalizar().click(); }); // → Fechar
    await aguardar();
    if (documento != null) await digitarNoCampo(porTestId("campo-documento-nota"), documento);
    if (viaTecla) await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F9", bubbles: true })); });
    else await act(async () => { botaoFinalizar().click(); }); // fecha e emite
    await aguardar(300);
  }

  it("CPF digitado no passo Fechar vai para o rascunho da nota", async () => {
    await fecharComDocumento("529.982.247-25");
    expect(reservas).toHaveLength(1);
    expect(reservas[0].p_rascunho.cpf).toBe("52998224725");
  });

  it("fechar com a tecla F9 (Pagar; era F12/Finalizar antes do remapeamento de 04/12/2026) depois de digitar o CPF: o CPF vai na nota (não o valor antigo)", async () => {
    await fecharComDocumento("529.982.247-25", { viaTecla: true });
    expect(reservas).toHaveLength(1);
    expect(reservas[0].p_rascunho.cpf).toBe("52998224725");
  });

  it("CNPJ digitado também vai para o rascunho", async () => {
    await fecharComDocumento("11222333000181");
    expect(reservas[0].p_rascunho.cpf).toBe("11222333000181");
  });

  it("sem documento: o rascunho sai sem CPF", async () => {
    await fecharComDocumento(null);
    expect(reservas[0].p_rascunho.cpf).toBe("");
  });

  it("documento inválido: não fecha e avisa (nada é reservado)", async () => {
    await fecharComDocumento("12345678900");
    expect(reservas).toHaveLength(0);
  });
});
