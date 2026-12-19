// @vitest-environment jsdom  -- DOM simulado para montar o componente
import { act } from 'react';
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A emissão pelo caixa só liga com esta variável (build). Ligada AQUI, antes de carregar a tela: o teste não pode depender do .env.local
// de quem roda (no GitHub a variável não existe e a emissão nem era tentada).
vi.stubEnv("VITE_FISCAL_EMISSAO_PDV", "true");
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,AAAA" } }));
vi.mock("../../../lib/fiscal/qzTray.js", () => ({ imprimirViaQz: vi.fn() }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, el;
beforeEach(async () => {
  const { imprimirViaQz } = await import("../../../lib/fiscal/qzTray.js");
  imprimirViaQz.mockReset().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" });
});
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; vi.restoreAllMocks(); });
const esperar = (ms = 40) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const clicar = async (alvo) => act(async () => { alvo.click(); });

const EMIT_BANCO = { id: 1, loja_id: 9, nfce_habilitada: true, nfe_habilitada: false, nfce_ambiente: "homologacao", crt: "4", uf: "SP", razao_social: "Burger Teste Ltda", inscricao_estadual: "110042490114", cep: "01001000", logradouro: "Rua das Flores", numero: "100", bairro: "Centro", municipio: "São Paulo", codigo_municipio_ibge: "3550308", nfce_serie: 1 };
const agoraISO = () => new Date().toISOString();
const ITENS = [{ productId: 45, name: "X-Salada", price: 26.4, quantity: 2 }];
const PEDIDO = (id, extra = {}) => ({ id, lojaId: 9, table: "Mesa 01", command: "C1", status: "delivered", paymentStatus: "paid", createdAtISO: agoraISO(), pagamentoForma: "PIX", items: ITENS, ...extra });
const REGISTRO = (id, extra = {}) => ({
  codigo: `PAG-${id}`, pedidos_ids: [id], mesa: "Mesa 01", tipo_escolhido: "balcao", total: 58.08, criado_em: agoraISO(),
  composicao: { subtotal: 52.8, taxaServico: 5.28, acrescimo: 0, descontoManual: 0, descontoCupom: 0, total: 58.08 },
  pagamento: { total: 58.08, troco: 0, detalhes: [{ forma: "PIX", valor: 58.08 }] },
  pedidos: [{ id, lojaId: 9, table: "Mesa 01", command: "C1", items: ITENS }], ...extra,
});
const PRODUTOS = [{ id: 45, name: "X-Salada", lojaId: 9, active: true, lojaFiscalRegraId: 3, fiscal: {} }];
const CTX = { lojaFiscalRegras: [{ id: 3, ncmCodigo: "21069090", cfopCodigo: "5102", csosn: "102", cstPis: "49", cstCofins: "49" }] };
const FORMAS = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true, lojaId: 9 }, { id: 4, nome: "PIX", tipo: "pix", active: true, lojaId: 9 }];

function banco({ documentos = [], registros = [], reservas = [], semMigracao = false } = {}) {
  return {
    auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) },
    rpc: async (nome, p) => {
      if (nome === "app_fiscal_listar_documentos") return { data: { ok: true, documentos }, error: null };
      if (nome === "app_venda_caixa_listar") return semMigracao ? { data: null, error: { code: "PGRST202", message: "x" } } : { data: { ok: true, vendas: registros }, error: null };
      if (nome === "app_fiscal_emitente_da_loja") return { data: { ok: true, emitente: EMIT_BANCO }, error: null };
      if (nome === "app_fiscal_config_venda") return { data: { ok: true, mapa_meios: { "id:1": "01", "id:4": "17" }, taxa_servico_tratamento: "outras_despesas" }, error: null };
      if (nome === "app_fiscal_reservar_documento") { reservas.push(p); return { data: { ok: true, documento_id: "D1", modelo: 65, serie: 1, numero: 4, ambiente: "homologacao", status: "reservado" }, error: null }; }
      return { data: { ok: true }, error: null };
    },
  };
}

async function montar({ orders = [], impressoras = [], ...opcoes }) {
  const { default: VendasSemNotaFiscal } = await import("./VendasSemNotaFiscal.jsx");
  const supabase = banco(opcoes);
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<VendasSemNotaFiscal supabase={supabase} lojaInfo={{ id: 9, nome: "Burger Station" }} orders={orders} produtos={PRODUTOS} formasPagamento={FORMAS} ctxFiscal={CTX} impressoras={impressoras} />));
  await esperar(80);
}
const digitar = async (input, v) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, v);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

describe("Venda Balcão (tela)", () => {
  it("lista só a venda paga que NÃO tem nota (a que já tem nota, em qualquer situação, não aparece)", async () => {
    await montar({ orders: [PEDIDO("PED-A"), PEDIDO("PED-B"), PEDIDO("PED-C", { paymentStatus: "open" })], registros: [REGISTRO("PED-A"), REGISTRO("PED-B")], documentos: [{ id: "d1", status: "rejeitado", pedidos_ids: ["PED-B"] }] });
    expect(q("vsn-lista").textContent).toContain("PED-A");
    expect(q("vsn-lista").textContent).not.toContain("PED-B");
    expect(q("vsn-lista").textContent).not.toContain("PED-C");
    expect(el.querySelectorAll('[data-testid="venda-balcao"]')).toHaveLength(1);
  });
  it("sem venda pendente: mostra que está tudo com nota", async () => {
    await montar({ orders: [PEDIDO("PED-B")], documentos: [{ id: "d1", status: "autorizado", pedidos_ids: ["PED-B"] }] });
    expect(q("vsn-vazio")).not.toBeNull();
  });
  it("não deixa alterar valores nem forma de pagamento; emite a NFC-e com o que o caixa cobrou", async () => {
    const reservas = [];
    const fetchMock = vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 4 }) }));
    globalThis.fetch = fetchMock;
    await montar({ orders: [PEDIDO("PED-A")], registros: [REGISTRO("PED-A")], reservas });
    await clicar(q("btn-abrir-emissao"));
    expect(q("total-nota").textContent).toContain("58,08");
    expect(q("pagamento-travado").textContent).toMatch(/PIX/);
    expect(q("painel-emissao-venda").querySelector("select")).toBeNull();
    expect(q("campo-taxa")).toBeNull();
    expect(q("tipo-balcao")).toBeNull();
    await clicar(q("btn-emitir-venda"));
    await esperar(300);
    expect(reservas).toHaveLength(1);
    expect(reservas[0].p_pedidos_ids).toEqual(["PED-A"]);
    expect(reservas[0].p_valor_total).toBe(58.08);
    expect(reservas[0].p_rascunho.venda.pagamentos.map((p) => p.valor)).toEqual([58.08]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(q("resultado-emissao").textContent).toMatch(/NFC-e nº 4 autorizada/);
    expect(q("btn-imprimir-nota")).not.toBeNull();
  });
  it("CPF/CNPJ digitado vai para o rascunho da nota (e daí para o XML)", async () => {
    const reservas = [];
    globalThis.fetch = vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 4 }) }));
    await montar({ orders: [PEDIDO("PED-A")], registros: [REGISTRO("PED-A")], reservas });
    await clicar(q("btn-abrir-emissao"));
    await digitar(el.querySelector('[data-testid="campo-documento-nota"]'), "529.982.247-25");
    await clicar(q("btn-emitir-venda"));
    await esperar(300);
    expect(reservas).toHaveLength(1);
    expect(reservas[0].p_rascunho.cpf).toBe("52998224725");
  });
  it("NF-e desligada na loja: o botão NF-e fica bloqueado", async () => {
    await montar({ orders: [PEDIDO("PED-A")], registros: [REGISTRO("PED-A")] });
    await clicar(q("btn-abrir-emissao"));
    expect(q("tipo-nfce").getAttribute("aria-checked")).toBe("true");
    expect(q("tipo-nfe").disabled).toBe(true);
  });
  it("Cupom fiscal usa o layout do cupom da NFC-e (produtos, totais e pagamento), sem as informações fiscais", async () => {
    await montar({ orders: [PEDIDO("PED-A")], registros: [REGISTRO("PED-A")] });
    await clicar(q("btn-cupom"));
    const papel = q("cupom-papel").getAttribute("srcdoc");
    for (const texto of ["NÃO É DOCUMENTO FISCAL", "Burger Teste Ltda", "Código", "Vl Unit", "X-Salada", "Qtde. total de itens", "52,80", "Acréscimos", "5,28", "58,08", "FORMA DE PAGAMENTO", "PIX"]) expect(papel).toContain(texto);
    for (const fiscal of ["Chave de Acesso", "Protocolo", "QR Code", "NFC-e nº", "Tributos", "Documento Auxiliar"]) expect(papel).not.toContain(fiscal);
  });
  it("venda sem o registro do fechamento: dá para consultar o cupom, mas não emitir", async () => {
    await montar({ orders: [PEDIDO("PED-A")] });
    expect(q("venda-sem-registro")).not.toBeNull();
    expect(q("btn-abrir-emissao")).toBeNull();
    expect(q("btn-cupom")).not.toBeNull();
  });
  it("sem a migration 208: avisa", async () => {
    await montar({ orders: [PEDIDO("PED-A")], semMigracao: true });
    expect(q("vsn-sem-registro").textContent).toMatch(/208/);
  });
  it("com impressora marcada para NFC-e em Setor Impressoras: imprime sozinha, sem precisar tocar em Imprimir nota fiscal", async () => {
    const DANFE = { numero: 4, serie: 1, chave: "3".repeat(44), urlChave: "https://www.nfce.fazenda.sp.gov.br/consulta", dhEmi: agoraISO(), homologacao: true, qrCode: "https://qr", emitente: { cnpj: "44422195000133", nome: "Burger Station", endereco: "Rua A, 1" }, itens: [{ cProd: "45", xProd: "X-Salada", qCom: 2, uCom: "UN", vUnCom: 26.4, vProd: 52.8 }], totais: { qtdItens: 1, vProd: 52.8, vNF: 58.08 }, pagamentos: [{ tPag: "17", vPag: 58.08 }], troco: 0, protocolo: { nProt: "135", dhRecbto: agoraISO() }, consumidor: null };
    let abertas = 0;
    const janela = { escritos: [], closed: false, document: { write(h) { janela.escritos.push(h); }, open() {}, close() {} }, close() { janela.closed = true; } };
    vi.spyOn(window, "open").mockImplementation(() => { abertas += 1; return janela; });
    globalThis.fetch = vi.fn(async (url, init) => {
      const b = JSON.parse(init.body);
      if (b.acao === "danfe") return { status: 200, json: async () => ({ ok: true, modelo: 65, danfe: DANFE }) };
      return { status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 4 }) };
    });
    await montar({ orders: [PEDIDO("PED-A")], registros: [REGISTRO("PED-A")], impressoras: [{ id: 1, nome: "Caixa 01", ativo: true, imprimeNfce: true, impressaoAuto: true }] });
    await clicar(q("btn-abrir-emissao"));
    await clicar(q("btn-emitir-venda"));
    await esperar(400);
    // 2 janelas: a NFC-e em si (reaproveita a janela aberta no clique) + a 2ª via "cupom não
    // fiscal" com assinatura, aberta em sequência — mesmo padrão do caixa.
    expect(abertas).toBe(2);
    expect(q("resultado-emissao").textContent).toMatch(/NFC-e nº 4 autorizada/);
    const html = janela.escritos.join("");
    expect(html).toContain("window.print()");
    expect(janela.closed).toBe(false);
  });
  it("com QZ Tray disponível nesta máquina: sai direto na impressora pelo Destino, a janela nunca é escrita", async () => {
    const { imprimirViaQz } = await import("../../../lib/fiscal/qzTray.js");
    imprimirViaQz.mockResolvedValue({ ok: true });
    const DANFE = { numero: 4, serie: 1, chave: "3".repeat(44), urlChave: "https://www.nfce.fazenda.sp.gov.br/consulta", dhEmi: agoraISO(), homologacao: true, qrCode: "https://qr", emitente: { cnpj: "44422195000133", nome: "Burger Station", endereco: "Rua A, 1" }, itens: [{ cProd: "45", xProd: "X-Salada", qCom: 2, uCom: "UN", vUnCom: 26.4, vProd: 52.8 }], totais: { qtdItens: 1, vProd: 52.8, vNF: 58.08 }, pagamentos: [{ tPag: "17", vPag: 58.08 }], troco: 0, protocolo: { nProt: "135", dhRecbto: agoraISO() }, consumidor: null };
    let abertas = 0;
    const janela = { escritos: [], closed: false, document: { write(h) { janela.escritos.push(h); }, open() {}, close() {} }, close() { janela.closed = true; } };
    vi.spyOn(window, "open").mockImplementation(() => { abertas += 1; return janela; });
    globalThis.fetch = vi.fn(async (url, init) => {
      const b = JSON.parse(init.body);
      if (b.acao === "danfe") return { status: 200, json: async () => ({ ok: true, modelo: 65, danfe: DANFE }) };
      return { status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 4 }) };
    });
    await montar({ orders: [PEDIDO("PED-A")], registros: [REGISTRO("PED-A")], impressoras: [{ id: 1, nome: "Caixa 01", destino: "EPSON TM-T20 (Caixa 01)", ativo: true, imprimeNfce: true, impressaoAuto: true }] });
    await clicar(q("btn-abrir-emissao"));
    await clicar(q("btn-emitir-venda"));
    await esperar(400);
    expect(imprimirViaQz).toHaveBeenCalledWith("EPSON TM-T20 (Caixa 01)", expect.any(String), { larguraMm: 80 });
    // a NFC-e em si nunca foi escrita na janela (quem imprimiu foi o QZ Tray) — só a 2ª via
    // "cupom não fiscal" (recurso à parte, sempre por janela) chega a escrever nela.
    expect(janela.escritos.join("")).not.toContain("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica");
  });
  it("sem impressora marcada: não abre janela nenhuma — continua precisando tocar em Imprimir nota fiscal", async () => {
    let abertas = 0;
    vi.spyOn(window, "open").mockImplementation(() => { abertas += 1; return null; });
    globalThis.fetch = vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, situacao: "autorizada", numero: 4 }) }));
    await montar({ orders: [PEDIDO("PED-A")], registros: [REGISTRO("PED-A")], impressoras: [] });
    await clicar(q("btn-abrir-emissao"));
    await clicar(q("btn-emitir-venda"));
    await esperar(300);
    expect(abertas).toBe(0);
    expect(q("btn-imprimir-nota")).not.toBeNull();
  });
});
