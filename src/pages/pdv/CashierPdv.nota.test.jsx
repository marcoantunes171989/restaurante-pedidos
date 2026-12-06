// @vitest-environment jsdom
// Fecha uma conta no PDV de verdade (componente real) e confere o que acontece com a NFC-e: emite, relê o cadastro fiscal na
// hora quando o que está em memória está velho, e DIZ por que não emitiu (em vez de mostrar só o recibo, em silêncio).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.stubEnv("VITE_FISCAL_EMISSAO_PDV", "true");
vi.setConfig({ testTimeout: 60000 }); // a 1ª importação do PDV completo é lenta quando a suíte roda em paralelo
// DANFE/NFC-e (fiscal) continua pelo QZ Tray direto numa impressora por nome — fora do escopo
// do ACBrMonitor, que é só pro cupom NÃO fiscal (pedido do usuário, 06/12/2026).
vi.mock("../../lib/fiscal/qzTray.js", () => ({ imprimirViaQz: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }) }));
// Impressão de 80mm NÃO fiscal (comprovante, pré-conta, etc.) tenta o ACBrMonitor antes da
// janela do navegador (ver pdvCuponsTermicos.js) — mockado aqui pra sempre cair rápido no
// fallback de janela, sem esperar uma conexão de verdade (qz-tray) que não existe no teste.
vi.mock("../../lib/fiscal/acbrEscPos.js", () => ({
  imprimirViaAcbr: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }),
  abrirGavetaViaAcbr: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }),
}));

let root, el, chamadas;
beforeEach(async () => {
  chamadas = [];
  const { imprimirViaQz } = await import("../../lib/fiscal/qzTray.js");
  imprimirViaQz.mockReset().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" });
  const { imprimirViaAcbr } = await import("../../lib/fiscal/acbrEscPos.js");
  imprimirViaAcbr.mockReset().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" });
});
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });
const esperar = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

/** Digita um valor (em centavos, ex.: "5698" = R$ 56,98) no campo "Valor a pagar" e clica em Lançar. */
async function lancarValorCampo(centavos) {
  const campo = el.querySelector('[data-testid="receber-pagamento-valor"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, centavos);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { el.querySelector('[data-testid="receber-pagamento-lancar"]').click(); });
}

const ORDERS = [{ id: "P1", lojaId: 9, table: "Externo · Consumo no local", command: "C1", status: "delivered", paymentStatus: "open", createdAtISO: "2026-11-20T10:00:00Z",
  items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 2 }] }];
const PRODUTOS = [{ id: 45, name: "X-Salada", lojaId: 9, active: true, lojaFiscalRegraId: 3, fiscal: { creditoSnAliquota: 1.25 } }];
const CTX = { lojaFiscalRegras: [{ id: 3, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "101", cstPis: "49", cstCofins: "49" }] };
const CONFIG = { mapaMeios: { "id:1": "01", "id:4": "17" }, regras: { taxaServico: "outras_despesas" } };

// Banco simulado: o que o cadastro fiscal da empresa diz AGORA (pode diferir do que o PDV tinha em memória).
// `regrasFrescas`: resposta de loja_fiscal_regra lida AGORA do banco (pode trazer uma regra que o
// `ctxFiscal` em memória não tem — mesma lógica do cadastro fiscal do emitente, aplicada à regra).
function supabaseCom(emitenteNoBanco, regrasFrescas = null) {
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
const EMIT_BANCO_HML = { id: 1, loja_id: 9, nfce_habilitada: true, nfe_habilitada: false, nfce_ambiente: "homologacao", crt: "1", uf: "SP", razao_social: "Burger Teste Ltda", inscricao_estadual: "110042490114", cep: "01001000", logradouro: "Rua das Flores", numero: "100", bairro: "Centro", municipio: "São Paulo", codigo_municipio_ibge: "3550308", nfce_serie: 1 };

async function fecharConta({ emitenteFiscal, supabase, fetchFn, baixaRetorno, impressoras = [], ctxFiscal = CTX }) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  globalThis.fetch = fetchFn || (async (url, init) => { chamadas.push(`fetch:${url}:${JSON.parse(init.body).acao}`); return { status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 7 }) }; });
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  const baixas = [];
  await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={[{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }, { id: 4, nome: "PIX", tipo: "pix", active: true }]}
    lojaInfo={{ id: 9, nome: "Burger Station" }} currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }}
    products={PRODUTOS} emitenteFiscal={emitenteFiscal} ctxFiscal={ctxFiscal} configFiscalVenda={CONFIG} supabase={supabase} impressoras={impressoras}
    baixarComandas={async (...a) => { baixas.push(a); return baixaRetorno === undefined ? { alertas: [] } : baixaRetorno === "recusada" ? undefined : baixaRetorno; }} />));
  await esperar(50);
  if (!el.querySelector('[data-testid="receber-pagamento-valor"]')) await act(async () => { el.querySelector("[data-testid=\"btn-finalizar-f12\"]").click(); }); // passo 1 → Pagamento
  await lancarValorCampo("5698"); // R$ 56,98 em dinheiro (51,80 + 10% de serviço)
  await esperar();
  await act(async () => { el.querySelector("[data-testid=\"btn-finalizar-f12\"]").click(); });
  await esperar();
  await act(async () => { el.querySelector("[data-testid=\"btn-finalizar-f12\"]").click(); });
  await esperar(300);
  return { baixas, tela: el.textContent.replace(/\s+/g, " ") };
}

// Cadastro fiscal completo da empresa (o caixa confere tudo antes de reservar o número da nota).
const EMIT_COMPLETO = { razaoSocial: "Burger Teste Ltda", inscricaoEstadual: "110042490114", crt: "1", cep: "01001000", logradouro: "Rua das Flores", numero: "100", bairro: "Centro", municipio: "São Paulo", codigoMunicipioIbge: "3550308", uf: "SP", nfceSerie: 1 };

describe("PDV: fechar a conta e a NFC-e", () => {
  it("empresa em homologação: grava a venda, reserva o número e pede a emissão ao servidor; tela mostra a nota autorizada", async () => {
    const emit = { ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" };
    const { baixas, tela } = await fecharConta({ emitenteFiscal: emit, supabase: supabaseCom(EMIT_BANCO_HML) });
    expect(baixas).toHaveLength(1);
    expect(chamadas).toContain("rpc:app_fiscal_reservar_documento");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("NFC-e nº 7 autorizada");
  });
  it('ctxFiscal.lojaFiscalRegras vazio em memória (realtime perdido) — relê a regra da loja AGORA e emite, sem "Sem configuração fiscal"', async () => {
    const emit = { ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" };
    const regraFresca = { id: 3, loja_id: 9, ncm_codigo: "21069090", cfop_codigo: "5102", csosn: "101", cst_pis: "49", cst_cofins: "49" };
    const { tela } = await fecharConta({
      emitenteFiscal: emit, supabase: supabaseCom(EMIT_BANCO_HML, [regraFresca]),
      ctxFiscal: { lojaFiscalRegras: [] }, // a aba nunca recebeu (ou perdeu) a atualização por realtime
    });
    expect(chamadas).toContain("from:loja_fiscal_regra");
    expect(tela).not.toContain("Sem configuração fiscal");
    expect(tela).toContain("NFC-e nº 7 autorizada");
  });
  it("modal de emissão: mostra os passos reais da comunicação com a SEFAZ e, ao final, o resultado com o botão de imprimir", async () => {
    const emit = { ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" };
    const { tela } = await fecharConta({ emitenteFiscal: emit, supabase: supabaseCom(EMIT_BANCO_HML) });
    expect(el.querySelector('[data-testid="emissao-fiscal-modal"]')).toBeTruthy();
    expect(tela).toContain("Emissão da NFC-e nº 7");
    expect(tela).toContain("Processo concluído");
    expect(tela).toContain("Venda conferida");
    expect(tela).toContain("Dados fiscais conferidos");
    expect(tela).toContain("Numeração reservada (nº 7)");
    expect(tela).toContain("Deseja visualizar o cupom?");
    expect(tela).toContain("Sim, visualizar");
    expect(tela).toContain("Não, só salvar");
  });
  it("cadastro em memória VELHO (simulação) mas o banco já está em homologação: relê na hora e emite", async () => {
    const velho = { lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "simulacao" };
    const { tela } = await fecharConta({ emitenteFiscal: velho, supabase: supabaseCom(EMIT_BANCO_HML) });
    expect(chamadas).toContain("rpc:app_fiscal_emitente_da_loja");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("NFC-e nº 7 autorizada");
  });
  it("cadastro ainda não carregado (null) mas o banco emite: também emite", async () => {
    await fecharConta({ emitenteFiscal: null, supabase: supabaseCom(EMIT_BANCO_HML) });
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
  });
  it("empresa realmente em simulação: não emite e a tela explica o motivo (não fica só o recibo)", async () => {
    const sim = { id: 1, loja_id: 9, nfce_habilitada: true, nfe_habilitada: false, nfce_ambiente: "simulacao" };
    const { baixas, tela } = await fecharConta({ emitenteFiscal: { lojaId: 9, nfceHabilitada: true, nfceAmbiente: "simulacao" }, supabase: supabaseCom(sim) });
    expect(baixas).toHaveLength(1); // a venda é gravada
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("Nota fiscal não emitida");
    expect(tela).toMatch(/simulação/);
  });
  it("sem cadastro fiscal nenhum: não emite e avisa", async () => {
    const { tela } = await fecharConta({ emitenteFiscal: null, supabase: supabaseCom(null) });
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");
    expect(tela).toContain("Nota fiscal não emitida");
    expect(tela).toMatch(/não carregado/);
  });
  // O modal de emissão (passos da SEFAZ) já mostra o resultado da nota e o botão de abrir o
  // DANFE/cupom: a tela "Pagamento concluído" por cima não repete esse mesmo aviso/botão.
  it("nota emitida: a tela 'Pagamento concluído' não repete o aviso/botão da nota (o modal de emissão já mostrou)", async () => {
    const emit = { ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" };
    await fecharConta({ emitenteFiscal: emit, supabase: supabaseCom(EMIT_BANCO_HML) });
    const fecharModal = [...el.querySelectorAll('[data-testid="emissao-fiscal-modal"] button')].find((b) => (b.textContent || "").trim() === "Fechar");
    await act(async () => { fecharModal.click(); });
    expect(el.querySelector('[data-testid="emissao-fiscal-modal"]')).toBeNull();
    expect(el.textContent).toContain("Pagamento concluído");
    expect([...el.querySelectorAll("button")].some((b) => (b.textContent || "").trim().startsWith("Imprimir nota fiscal"))).toBe(false);
  });
});

// ── Quando a NFC-e é emitida: só no fechamento da conta, com o total coberto ─────────────────────────────────────────
describe("PDV: a nota só sai no fechamento, com o valor total coberto (conta dividida em vários pagamentos)", () => {
  let reservas;
  beforeEach(() => { reservas = []; });
  function bancoCapturando() {
    const base = supabaseCom(EMIT_BANCO_HML);
    return { ...base, rpc: async (nome, p) => { if (nome === "app_fiscal_reservar_documento") reservas.push(p); return base.rpc(nome, p); } };
  }
  async function montar(orders = ORDERS) {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    globalThis.fetch = async (url, init) => { chamadas.push(`fetch:${url}:${JSON.parse(init.body).acao}`); return { status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 7 }) }; };
    el = document.createElement("div"); document.body.appendChild(el);
    root = createRoot(el);
    const baixas = [];
    const props = {
      formasPagamento: [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }, { id: 4, nome: "PIX", tipo: "pix", active: true }],
      lojaInfo: { id: 9, nome: "Burger Station" }, currentUser: { id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }, caixaAberto: { id: 1 },
      products: PRODUTOS, emitenteFiscal: { ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" }, ctxFiscal: CTX, configFiscalVenda: CONFIG,
      supabase: bancoCapturando(), baixarComandas: async (...a) => { baixas.push(a); return { alertas: [] }; },
    };
    await act(async () => root.render(<CashierPdv orders={orders} {...props} />));
    await esperar(50);
    return { baixas, rerender: (novas) => act(async () => root.render(<CashierPdv orders={novas} {...props} />)) };
  }
  const botao = (txt) => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === txt);
  const receber = async (forma, centavos) => {
    if (!el.querySelector('[data-testid="receber-pagamento-valor"]')) await act(async () => { fecharConta().click(); });
    await act(async () => { botao(forma).click(); });
    await lancarValorCampo(centavos);
    await esperar();
  };
  const fecharConta = () => el.querySelector("[data-testid=\"btn-finalizar-f12\"]");

  it("pagando em DUAS formas: com só a 1ª parcela o botão não fecha e nada é gravado nem emitido; com o total coberto, fecha e emite UMA nota com as duas formas", async () => {
    const { baixas } = await montar();
    await receber("PIX", "2000"); // R$ 20,00 de R$ 56,98
    expect(fecharConta().disabled).toBe(true);
    await act(async () => { fecharConta().click(); });
    await esperar();
    expect(baixas).toHaveLength(0);
    expect(reservas).toHaveLength(0);
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");

    await receber("Dinheiro", "3698"); // R$ 36,98 → total coberto (20,00 + 36,98 = 56,98)
    expect(fecharConta().disabled).toBe(false);
    expect(baixas).toHaveLength(0); // registrar o recebimento ainda não fecha a venda nem emite a nota
    expect(reservas).toHaveLength(0);
    await act(async () => { fecharConta().click(); });
    await esperar();
    await act(async () => { fecharConta().click(); });
    await esperar(300);

    expect(baixas).toHaveLength(1);
    expect(reservas).toHaveLength(1); // uma nota só
    const venda = reservas[0].p_rascunho.venda;
    expect(venda.pagamentos.map((p) => p.meio)).toEqual(["17", "01"]);
    expect(venda.pagamentos.map((p) => p.valor)).toEqual([20, 36.98]);
    expect(venda.totais).toMatchObject({ vNF: 56.98, vPag: 56.98, vTroco: 0 });
    expect(chamadas.filter((c) => c === "fetch:/api/fiscal-emitir:emitir")).toHaveLength(1);
  });
  it("valor recebido MENOR que o total: 'Fechar conta' fica bloqueado e avisa quanto falta (nenhuma nota)", async () => {
    const { baixas } = await montar();
    await receber("PIX", "5000"); // R$ 50,00 de R$ 56,98
    expect(fecharConta().disabled).toBe(true);
    await act(async () => { fecharConta().click(); });
    await esperar();
    expect(baixas).toHaveLength(0);
    expect(reservas).toHaveLength(0);
  });
  it("duas contas separadas (itens separados em outra mesa): cada uma fecha e emite a SUA nota, com o SEU total e chave própria", async () => {
    const contaA = { ...ORDERS[0], id: "P1", table: "Mesa 3", command: "C1", items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 1 }] }; // 25,90 + 10% = 28,49
    const contaB = { ...ORDERS[0], id: "P2", table: "Mesa 4", command: "C2", items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 2 }] }; // 51,80 + 10% = 56,98
    const fechar = async (orders, centavos) => {
      const { baixas } = await montar(orders);
      await receber("PIX", centavos);
      await act(async () => { fecharConta().click(); }); await esperar();
      await act(async () => { fecharConta().click(); }); await esperar(300);
      expect(baixas).toHaveLength(1);
      act(() => root.unmount()); el.remove(); root = el = null;
    };
    await fechar([contaA], "2849");
    await fechar([contaB], "5698");
    expect(reservas).toHaveLength(2);
    expect(reservas.map((r) => r.p_rascunho.venda.totais.vNF)).toEqual([28.49, 56.98]);
    expect(new Set(reservas.map((r) => r.p_idempotency_key)).size).toBe(2); // nunca a mesma nota duas vezes
  });
});

// NFC-e: a janela de impressão abre no clique de pagar e a nota imprime SOZINHA assim que a SEFAZ autoriza.
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,AAAA" } }));
describe("PDV: visualizar o DANFE/cupom sob demanda (não abre sozinho)", () => {
  const DANFE = { numero: 7, serie: 1, chave: "3".repeat(44), urlChave: "https://www.nfce.fazenda.sp.gov.br/consulta", dhEmi: "2026-11-20T15:00:00Z", homologacao: true, qrCode: "https://qr", emitente: { cnpj: "44422195000133", nome: "Burger Station", endereco: "Rua A, 1" },
    itens: [{ cProd: "45", xProd: "X-Salada", qCom: 2, uCom: "UN", vUnCom: 25.9, vProd: 51.8 }], totais: { qtdItens: 1, vProd: 51.8, vNF: 56.98 }, pagamentos: [{ tPag: "01", vPag: 56.98 }], troco: 0, protocolo: { nProt: "135", dhRecbto: "2026-11-20T15:00:05Z" }, consumidor: null };
  let janela, abertas;
  beforeEach(() => {
    abertas = 0;
    janela = { escritos: [], closed: false, document: { write(h) { janela.escritos.push(h); }, open() {}, close() {} }, close() { janela.closed = true; } };
    vi.spyOn(window, "open").mockImplementation(() => { abertas += 1; return janela; });
  });
  const resposta = (emissao) => async (url, init) => {
    const b = JSON.parse(init.body); chamadas.push(`fetch:${url}:${b.acao}`);
    if (b.acao === "danfe") return { status: 200, json: async () => ({ ok: true, modelo: 65, danfe: DANFE }) };
    return { status: 200, json: async () => emissao };
  };
  const emit = () => ({ ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" });

  it("autorizada: não abre janela sozinha; ao clicar 'Sim, visualizar', mostra o cupom sem imprimir sozinho", async () => {
    const { tela } = await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), fetchFn: resposta({ ok: true, situacao: "autorizada", numero: 7 }) });
    expect(abertas).toBe(0); // nada abre sozinho ao fechar a conta
    expect(tela).toContain("Deseja visualizar o cupom?");
    const visualizar = [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "Sim, visualizar");
    await act(async () => { visualizar.click(); });
    await esperar();
    expect(abertas).toBe(1);
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:danfe");
    const html = janela.escritos.join("");
    expect(html).toContain("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica");
    expect(html).not.toContain("window.onload"); // só visualização: não dispara a impressão sozinho ao carregar
    expect(html).toContain('onclick="window.print()"'); // botão na tela: o operador decide se e quando imprime
    expect(html).toContain("QR Code da NFC-e");
    expect(el.textContent).toContain("cupom aberto para visualização");
  });
  it("'Não, só salvar': não abre nenhuma janela e confirma que a nota já está salva", async () => {
    const { tela } = await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), fetchFn: resposta({ ok: true, situacao: "autorizada", numero: 7 }) });
    expect(tela).toContain("Deseja visualizar o cupom?");
    const salvar = [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "Não, só salvar");
    await act(async () => { salvar.click(); });
    expect(abertas).toBe(0);
    expect(el.textContent).toContain("Nota salva. Veja em Fiscal › Notas Emitidas quando quiser imprimir.");
  });
  it("rejeitada pela SEFAZ: não abre nada nem pergunta (a tela explica o motivo)", async () => {
    const { tela } = await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), fetchFn: resposta({ ok: false, situacao: "rejeitada", cStat: 373, xMotivo: "Rejeição: teste" }) });
    expect(abertas).toBe(0);
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:danfe");
    expect(tela).not.toContain("Deseja visualizar");
    expect(tela).toContain("rejeitada");
  });
  it("loja sem emissão ligada: nem abre a janela", async () => {
    await fecharConta({ emitenteFiscal: { lojaId: 9, nfceHabilitada: true, nfceAmbiente: "simulacao" }, supabase: supabaseCom({ ...EMIT_BANCO_HML, nfce_ambiente: "simulacao" }) });
    expect(abertas).toBe(0);
  });
});

// Setor Impressoras aceita mais de uma impressora marcada "imprime sozinho" por tipo de documento
// (não só uma): cada uma marcada recebe a sua própria cópia da NFC-e, automaticamente.
describe("PDV: mais de uma impressora marcada para NFC-e", () => {
  const emit = () => ({ ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" });
  const DANFE = { numero: 7, serie: 1, chave: "3".repeat(44), urlChave: "https://www.nfce.fazenda.sp.gov.br/consulta", dhEmi: "2026-11-20T15:00:00Z", homologacao: true, qrCode: "https://qr", emitente: { cnpj: "44422195000133", nome: "Burger Station", endereco: "Rua A, 1" },
    itens: [{ cProd: "45", xProd: "X-Salada", qCom: 2, uCom: "UN", vUnCom: 25.9, vProd: 51.8 }], totais: { qtdItens: 1, vProd: 51.8, vNF: 56.98 }, pagamentos: [{ tPag: "01", vPag: 56.98 }], troco: 0, protocolo: { nProt: "135", dhRecbto: "2026-11-20T15:00:05Z" }, consumidor: null };
  const resposta = (emissao) => async (url, init) => {
    const b = JSON.parse(init.body); chamadas.push(`fetch:${url}:${b.acao}`);
    if (b.acao === "danfe") return { status: 200, json: async () => ({ ok: true, modelo: 65, danfe: DANFE }) };
    return { status: 200, json: async () => emissao };
  };
  let janelasAbertas;
  beforeEach(() => {
    janelasAbertas = [];
    vi.spyOn(window, "open").mockImplementation(() => {
      const j = { escritos: [], closed: false, document: { write(h) { j.escritos.push(h); }, open() {}, close() {} }, close() { j.closed = true; } };
      janelasAbertas.push(j);
      return j;
    });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("2 impressoras marcadas (NFC-e): abrem 2 janelas no clique e as 2 recebem a nota, sem precisar de 'Sim, visualizar'", async () => {
    const impressoras = [
      { id: 1, nome: "Caixa 01", ativo: true, imprimeNfce: true, impressaoAuto: true },
      { id: 2, nome: "Caixa 02", ativo: true, imprimeNfce: true, impressaoAuto: true },
    ];
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), fetchFn: resposta({ ok: true, situacao: "autorizada", numero: 7 }), impressoras });
    // 2 das 3 primeiras janelas são as cópias da NFC-e (a 3ª é a 2ª via "cupom não fiscal").
    expect(janelasAbertas.length).toBeGreaterThanOrEqual(2);
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:danfe");
    const comDanfe = janelasAbertas.filter((j) => j.escritos.join("").includes("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica"));
    expect(comDanfe).toHaveLength(2);
    comDanfe.forEach((j) => { expect(j.escritos.join("")).toContain("window.print()"); expect(j.closed).toBe(false); });
  });

  it("com QZ Tray disponível nesta máquina: sai direto na impressora pelo Destino, a janela aberta no clique nunca é escrita", async () => {
    const { imprimirViaQz } = await import("../../lib/fiscal/qzTray.js");
    imprimirViaQz.mockResolvedValue({ ok: true });
    const impressoras = [{ id: 1, nome: "Caixa 01", destino: "EPSON TM-T20 (Caixa 01)", ativo: true, imprimeNfce: true, impressaoAuto: true }];
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), fetchFn: resposta({ ok: true, situacao: "autorizada", numero: 7 }), impressoras });
    expect(imprimirViaQz).toHaveBeenCalledWith("EPSON TM-T20 (Caixa 01)", expect.any(String), { larguraMm: 80 });
    const comDanfe = janelasAbertas.filter((j) => j.escritos.join("").includes("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica"));
    expect(comDanfe).toHaveLength(0); // nunca escrita: quem imprimiu foi o QZ Tray, não a janela
  });

  it("uma das 2 impressoras com pop-up bloqueado: a outra ainda imprime normalmente", async () => {
    const impressoras = [
      { id: 1, nome: "Caixa 01", ativo: true, imprimeNfce: true, impressaoAuto: true },
      { id: 2, nome: "Caixa 02", ativo: true, imprimeNfce: true, impressaoAuto: true },
    ];
    let chamada = 0;
    vi.spyOn(window, "open").mockImplementation(() => {
      chamada += 1;
      if (chamada === 1) return null; // navegador bloqueou a 1ª
      const j = { escritos: [], closed: false, document: { write(h) { j.escritos.push(h); }, open() {}, close() {} }, close() { j.closed = true; } };
      janelasAbertas.push(j);
      return j;
    });
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), fetchFn: resposta({ ok: true, situacao: "autorizada", numero: 7 }), impressoras });
    const comDanfe = janelasAbertas.filter((j) => j.escritos.join("").includes("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica"));
    expect(comDanfe).toHaveLength(1);
  });

  it("rejeitada pela SEFAZ: as 2 janelas abertas no clique são fechadas em branco (nenhuma fica pendurada)", async () => {
    const impressoras = [
      { id: 1, nome: "Caixa 01", ativo: true, imprimeNfce: true, impressaoAuto: true },
      { id: 2, nome: "Caixa 02", ativo: true, imprimeNfce: true, impressaoAuto: true },
    ];
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), fetchFn: resposta({ ok: false, situacao: "rejeitada", cStat: 373, xMotivo: "Rejeição: teste" }), impressoras });
    expect(janelasAbertas.length).toBe(2);
    janelasAbertas.forEach((j) => expect(j.closed).toBe(true));
  });
});

// A NFC-e depende do PAGAMENTO gravado, não do estoque/histórico: falha nessas etapas não pode deixar a venda sem nota.
describe("PDV: NFC-e quando a baixa da venda tem falha parcial", () => {
  const emit = () => ({ ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" });
  it("estoque/histórico falhou mas os pedidos já constam como PAGOS: a NFC-e é emitida mesmo assim", async () => {
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), baixaRetorno: { alertas: [], erro: true, pagamentoGravado: true } });
    expect(chamadas).toContain("rpc:app_fiscal_reservar_documento");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
  });
  it("pagamento NÃO gravado (erro antes de marcar como pago): nenhum número de nota é reservado", async () => {
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), baixaRetorno: { alertas: [], erro: true } });
    expect(chamadas).not.toContain("rpc:app_fiscal_reservar_documento");
  });
  it("pagamento recusado (sem permissão / já pago: sem retorno): não reserva número nem emite", async () => {
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML), baixaRetorno: "recusada" });
    expect(chamadas).not.toContain("rpc:app_fiscal_reservar_documento");
    expect(chamadas).not.toContain("fetch:/api/fiscal-emitir:emitir");
  });
});

// Venda paga que ficou SEM nota (emissão interrompida ou com falha antes de reservar o número): fica na fila do aparelho e o caixa
// emite de novo com "Emitir agora", sem risco de duplicar.
describe("PDV: venda sem nota fiscal (recuperação)", () => {
  const emit = () => ({ ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" });
  beforeEach(() => { try { localStorage.clear(); } catch { /* sem storage */ } });
  const banco = (reservaOk) => {
    const base = supabaseCom(EMIT_BANCO_HML);
    return { ...base, rpc: async (nome, p) => (nome === "app_fiscal_reservar_documento" && !reservaOk.valor ? (chamadas.push("rpc:" + nome), { data: null, error: { message: "timeout do banco" } }) : base.rpc(nome, p)) };
  };

  it("a reserva do número falhou: a venda continua paga, fica na fila e aparece o aviso com Emitir agora; ao emitir, sai da fila", async () => {
    const reservaOk = { valor: false };
    await fecharConta({ emitenteFiscal: emit(), supabase: banco(reservaOk) });
    expect(JSON.parse(localStorage.getItem("pp.vendasSemNota.v1") || "[]")).toHaveLength(1); // ficou na fila
    // fecha a janela de pagamento concluído
    const voltar = [...el.querySelectorAll("button")].find((b) => /Voltar ao PDV/.test(b.textContent || ""));
    await act(async () => { voltar?.click(); }); await esperar();
    expect(el.querySelector("[data-testid=\"vendas-sem-nota\"]")).not.toBeNull();
    expect(el.textContent).toContain("Venda sem nota fiscal");

    reservaOk.valor = true; // o banco voltou
    chamadas.length = 0;
    await act(async () => { el.querySelector("[data-testid=\"emitir-venda-sem-nota\"]").click(); });
    await esperar(300);
    expect(chamadas).toContain("rpc:app_fiscal_reservar_documento");
    expect(chamadas).toContain("fetch:/api/fiscal-emitir:emitir");
    expect(JSON.parse(localStorage.getItem("pp.vendasSemNota.v1") || "[]")).toHaveLength(0); // a nota existe: sai da fila
    expect(el.querySelector("[data-testid=\"vendas-sem-nota\"]")).toBeNull();
  });
  it("venda com nota emitida normalmente não deixa nada na fila", async () => {
    await fecharConta({ emitenteFiscal: emit(), supabase: supabaseCom(EMIT_BANCO_HML) });
    expect(JSON.parse(localStorage.getItem("pp.vendasSemNota.v1") || "[]")).toHaveLength(0);
  });
});

// Endereço de entrega (migration 207): aparece no comprovante impresso depois do pagamento.
describe("PDV: comprovante de entrega com o endereço", () => {
  const ENDERECO = { CEP: "01310100", xLgr: "Avenida Paulista", nro: "1000", xCpl: "", xBairro: "Bela Vista", xMun: "São Paulo", UF: "SP", cMun: "3550308" };
  const ENTREGA = [{ ...ORDERS[0], table: "Externo · Entrega", command: "EXT-000001", customer: "Maria Teste" }];
  let impresso;
  beforeEach(() => {
    impresso = "";
    // spyOn (e não atribuição): um bloco anterior deixa window.open espionado, e atribuir por cima não troca a espiã.
    vi.spyOn(window, "open").mockImplementation(() => ({ document: { open() {}, write(s) { impresso += s; }, close() {} }, close() {}, focus() {}, print() {} }));
    try { localStorage.clear(); } catch { /* sem storage */ }
  });
  afterEach(() => { vi.restoreAllMocks(); });

  async function fecharEImprimir({ numeroNaNota = null } = {}) {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    globalThis.fetch = async () => ({ status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 7 }) });
    const base = supabaseCom(EMIT_BANCO_HML);
    const supabase = { ...base, rpc: async (nome, p) => (nome === "app_pedido_endereco_entrega" ? { data: { ok: true, enderecos: [{ pedido_id: "P1", endereco: ENDERECO }] }, error: null } : base.rpc(nome, p)) };
    el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={ENTREGA} formasPagamento={[{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }]}
      lojaInfo={{ id: 9, nome: "Burger Station" }} currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }}
      products={PRODUTOS} emitenteFiscal={{ ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" }} ctxFiscal={CTX}
      configFiscalVenda={{ ...CONFIG, entregaNfce: { ativo: true } }} supabase={supabase} baixarComandas={async () => ({ alertas: [] })} />));
    await esperar(50);
    const principal = () => el.querySelector("[data-testid=\"btn-finalizar-f12\"]");
    const campo = (titulo) => [...el.querySelectorAll("label")].find((l) => l.querySelector("span")?.textContent === titulo)?.querySelector("input");
    const digitar = async (input, v) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { principal().click(); }); // → Pagamento
    await lancarValorCampo("5180"); // entrega não tem taxa de serviço
    await esperar();
    await act(async () => { principal().click(); }); // → Fechar
    await esperar();
    if (numeroNaNota) {
      await act(async () => { [...el.querySelectorAll("label")].find((l) => l.textContent.includes("Entrega a domicílio")).querySelector("input").click(); });
      expect(campo("Rua").value).toBe("Avenida Paulista"); // veio do pedido
      await digitar(el.querySelector("[data-testid=\"campo-documento-nota\"]"), "529.982.247-25");
      await digitar(campo("Número"), numeroNaNota);
    }
    await act(async () => { principal().click(); }); // fecha
    await esperar(300);
    impresso = "";
    const imprimir = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").trim().startsWith("Imprimir retirada / entrega"));
    await act(async () => { imprimir.click(); });
    // abrirCupomTermico agora é assíncrono (tenta o ACBrMonitor antes de cair na janela do
    // navegador, ver pdvCuponsTermicos.js) — sem isso, a leitura de `impresso` corre antes do
    // fallback de janela escrever o conteúdo.
    await esperar(50);
  }

  it("sem endereço na nota: imprime o informado no pedido", async () => {
    await fecharEImprimir();
    expect(impresso).toContain("COMPROVANTE DE ENTREGA");
    expect(impresso).toContain("Avenida Paulista, 1000 · Bela Vista · São Paulo - SP · CEP 01310100");
  });
  it("operador corrigiu o endereço na nota: imprime o corrigido", async () => {
    await fecharEImprimir({ numeroNaNota: "2000" });
    expect(impresso).toContain("Avenida Paulista, 2000");
    expect(impresso).not.toContain("Avenida Paulista, 1000");
  });
});

// CPF/CNPJ informado no passo "Fechar" tem de chegar ao rascunho da nota (e daí ao XML).
describe("PDV: CPF/CNPJ na nota", () => {
  let reservas;
  beforeEach(() => { reservas = []; try { localStorage.clear(); } catch { /* sem storage */ } });
  const emit = () => ({ ...EMIT_COMPLETO, lojaId: 9, nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao" });
  const digitar = async (input, v) => act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  async function fecharComCpf(cpf, { viaF12 = false } = {}) {
    const { default: CashierPdv } = await import("./CashierPdv.jsx");
    globalThis.fetch = async (url, init) => { chamadas.push(`fetch:${url}:${JSON.parse(init.body).acao}`); return { status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 7 }) }; };
    const base = supabaseCom(EMIT_BANCO_HML);
    const supabase = { ...base, rpc: async (nome, p) => { if (nome === "app_fiscal_reservar_documento") reservas.push(p); return base.rpc(nome, p); } };
    el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
    await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={[{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }, { id: 4, nome: "PIX", tipo: "pix", active: true }]}
      lojaInfo={{ id: 9, nome: "Burger Station" }} currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }}
      products={PRODUTOS} emitenteFiscal={emit()} ctxFiscal={CTX} configFiscalVenda={CONFIG} supabase={supabase} baixarComandas={async () => ({ alertas: [] })} />));
    await esperar(50);
    const principal = () => el.querySelector("[data-testid=\"btn-finalizar-f12\"]");
    await act(async () => { principal().click(); }); // → Pagamento
    await lancarValorCampo("5698");
    await esperar();
    await act(async () => { principal().click(); }); // → Fechar
    await esperar();
    if (cpf != null) await digitar(el.querySelector("[data-testid=\"campo-documento-nota\"]"), cpf);
    if (viaF12) await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F9", bubbles: true })); });
    else await act(async () => { principal().click(); }); // fecha e emite
    await esperar(300);
  }
  it("CPF digitado no passo Fechar vai para o rascunho da nota", async () => {
    await fecharComCpf("529.982.247-25");
    expect(reservas).toHaveLength(1);
    expect(reservas[0].p_rascunho.cpf).toBe("52998224725");
  });
  it("fechar com a tecla F9 (Pagar — era F12/Finalizar antes do remapeamento de 04/12/2026) depois de digitar o CPF: o CPF vai na nota (não o valor antigo)", async () => {
    await fecharComCpf("529.982.247-25", { viaF12: true });
    expect(reservas).toHaveLength(1);
    expect(reservas[0].p_rascunho.cpf).toBe("52998224725");
  });
  it("CNPJ digitado também", async () => {
    await fecharComCpf("11222333000181");
    expect(reservas[0].p_rascunho.cpf).toBe("11222333000181");
  });
  it("sem documento: rascunho sem CPF", async () => {
    await fecharComCpf(null);
    expect(reservas[0].p_rascunho.cpf).toBe("");
  });
  it("documento inválido: não fecha e avisa (nada é reservado)", async () => {
    await fecharComCpf("12345678900");
    expect(reservas).toHaveLength(0);
  });
});
