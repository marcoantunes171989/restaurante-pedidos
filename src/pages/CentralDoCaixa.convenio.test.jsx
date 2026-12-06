// @vitest-environment jsdom
// Caixa Operacional: venda em Convênio não emite NFC-e individual (vira título a
// receber + NF-e consolidada no fechamento) e imprime as 2 vias na hora.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.stubEnv("VITE_FISCAL_EMISSAO_PDV", "true");
vi.setConfig({ testTimeout: 60000 });
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,AAAA" } }));
// Impressão de 80mm NÃO fiscal (comprovante de convênio) tenta o ACBrMonitor antes da janela
// do navegador (ver pdvCuponsTermicos.js) — mockado aqui pra sempre cair rápido no fallback de
// janela, sem esperar uma conexão de verdade (qz-tray) que não existe no teste. Sem isso, a 2ª
// via (disparada num setTimeout de 400ms, sem await — ver imprimirComprovanteConvenio) podia
// só abrir a janela DEPOIS do teste da vez acabar, vazando pro teste seguinte (ex.: a venda em
// Dinheiro "via" o comprovante de convênio do teste anterior).
vi.mock("../lib/fiscal/acbrEscPos.js", () => ({
  imprimirViaAcbr: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }),
  abrirGavetaViaAcbr: vi.fn().mockResolvedValue({ ok: false, erro: "QZ_INDISPONIVEL" }),
}));

let root, el, chamadas, janelas;
beforeEach(() => {
  chamadas = []; janelas = [];
  vi.spyOn(window, "open").mockImplementation(() => {
    const j = { escritos: [], closed: false, document: { write(h) { j.escritos.push(h); }, open() {}, close() {} }, close() { j.closed = true; } };
    janelas.push(j);
    return j;
  });
});
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; vi.restoreAllMocks(); });
const esperar = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const btn = (txt) => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === txt);

const CONTA = { id: "P1", lojaId: 9, table: "Mesa 4 · Salão", command: "C1", status: "delivered", paymentStatus: "open", createdAtISO: "2026-11-20T10:00:00Z", customer: "Fulano", clienteTelefone: "18990000000", items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 2 }] };
const EMIT = { razaoSocial: "Burger Teste Ltda", nfceHabilitada: true, nfeHabilitada: false, nfceAmbiente: "homologacao", lojaId: 9 };
const FORMAS = [
  { id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true },
  { id: 2, nome: "Convênio", tipo: "convenio", active: true },
];
const CLIENTE_CONVENIADO = [{ id: 1, nome: "Fulano", telefone: "18990000000", empresaConvenioId: 7 }];

async function pagar(formaNome, { clientes = CLIENTE_CONVENIADO } = {}) {
  const { default: CentralDoCaixa } = await import("./CentralDoCaixa.jsx");
  const supabase = { auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) }, rpc: async () => ({ data: { ok: true }, error: null }) };
  globalThis.fetch = async (url, init) => { const b = JSON.parse(init.body); chamadas.push(`fetch:${b.acao}`); return { status: 200, json: async () => ({ ok: true }) }; };
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<CentralDoCaixa lojaInfo={{ id: 9, nome: "Burger Station" }} contas={[CONTA]} totalCom={() => 51.8} haTxt={() => "agora"} numeroPedido={{}} telMascarado={(t) => t} subtotalDe={() => 51.8}
    formasPagamento={FORMAS} baixarComandas={async () => ({ alertas: [] })} supabase={supabase} emitenteFiscal={EMIT} clientes={clientes}
    configFiscalVenda={{ mapaMeios: {}, regras: {} }} ctxFiscal={{}} produtos={[]} />));
  await esperar(50);
  await act(async () => { btn("Detalhes").click(); });
  await act(async () => { btn(formaNome).click(); });
  await act(async () => { btn("Finalizar pagamento")?.click(); });
  await act(async () => { btn("Confirmar pagamento")?.click(); });
  await esperar(500);
}

describe("Caixa operacional: Convênio exige cliente vinculado a uma empresa", () => {
  it("sem cliente vinculado: trava o botão e avisa, sem chegar na confirmação", async () => {
    await pagar("Convênio", { clientes: [] });
    expect(btn("Confirmar pagamento")).toBeUndefined();
    expect(el.textContent).toContain("Identifique o cliente desta conta para usar Convênio.");
  });
  it("cliente identificado mas sem empresa conveniada: também trava", async () => {
    await pagar("Convênio", { clientes: [{ id: 1, nome: "Fulano", telefone: "18990000000", empresaConvenioId: null }] });
    expect(btn("Confirmar pagamento")).toBeUndefined();
    expect(el.textContent).toContain("não está vinculado a uma empresa conveniada");
  });
});

describe("Caixa operacional: venda em Convênio não gera NFC-e individual", () => {
  it("Convênio: não abre janela de NFC-e nem chama a emissão fiscal", async () => {
    await pagar("Convênio");
    expect(chamadas).not.toContain("fetch:danfe");
    expect(chamadas).not.toContain("fetch:reservar");
  });

  it("Convênio: imprime as 2 vias do comprovante (cliente + estabelecimento)", async () => {
    await pagar("Convênio");
    const html = janelas.map((j) => j.escritos.join("")).join("\n---\n");
    expect(html).toContain("COMPROVANTE DE CONVÊNIO");
    expect(html).toContain("1ª VIA — CLIENTE");
    expect(html).toContain("2ª VIA — FICA NO ESTABELECIMENTO");
    expect(html).toContain("Assinatura do cliente");
    expect(html).toContain("em emissão"); // sem NFC-e, o nº do cupom fiscal nunca sai
  });

  it("Dinheiro: não imprime o comprovante de convênio (só a venda em Convênio dispara isso)", async () => {
    // A emissão completa da NFC-e já é coberta, com o mock fiscal completo, em
    // CentralDoCaixa.nota.test.jsx — aqui só confere que Dinheiro não aciona o
    // caminho novo do convênio.
    await pagar("Dinheiro");
    const html = janelas.map((j) => j.escritos.join("")).join("\n---\n");
    expect(html).not.toContain("COMPROVANTE DE CONVÊNIO");
  });
});
