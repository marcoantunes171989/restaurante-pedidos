// @vitest-environment jsdom
// Atalhos do tipo de nota no passo Fechar (F2 Venda Balcão, F3 NFC-e, F4 NF-e).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aplicarRemapeamento, aplicarRemapeamentoNota, salvarAtalhosNotaPersonalizados, salvarAtalhosPersonalizadosPdv } from "../../lib/pdvAtalhosLayout";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.stubEnv("VITE_FISCAL_EMISSAO_PDV", "true");
// Banco simulado: aqui só se escolhe o tipo, nada é emitido.
const SUPABASE = {
  auth: { getSession: async () => ({ data: { session: null } }) },
  rpc: async () => ({ data: { ok: false }, error: null }),
  from: () => ({ select: () => ({ eq: async () => ({ data: [], error: null }) }) }),
};
vi.setConfig({ testTimeout: 60000 }); // a 1ª importação do PDV completo é lenta na suíte em paralelo

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; localStorage.clear(); });

const LOJA_ID = 9;
const AGORA = new Date().toISOString();
const ORDERS = [{ id: "P1", lojaId: LOJA_ID, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 45, name: "Burger", price: 50, quantity: 1 }] }];
const FORMAS = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }];

async function montar(emitente) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={FORMAS} lojaInfo={{ id: LOJA_ID, nome: "Burger Station" }} emitenteFiscal={{ lojaId: LOJA_ID, nfceAmbiente: "homologacao", nfeAmbiente: "homologacao", ...emitente }} supabase={SUPABASE}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }} />));
  await esperar();
}
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const tecla = async (key, extra = {}) => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra })); }); await esperar(); };
const clicar = async (alvo) => { await act(async () => { alvo.click(); }); await esperar(); };
const marcado = (tipo) => q(`tipo-${tipo}`).getAttribute("aria-checked") === "true";

async function irAoFechamento() {
  await clicar([...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01")));
  await clicar(q("btn-finalizar-f12"));
  await clicar([...el.querySelectorAll("button")].find((b) => (b.textContent || "").startsWith("Valor que falta")));
  await clicar(q("receber-pagamento-lancar"));
  await tecla("F9");
  expect(q("passo-fechar")).not.toBeNull();
}

const AS_DUAS = { nfceHabilitada: true, nfeHabilitada: true };

describe("PDV: atalhos do tipo de nota no fechamento", () => {
  it("F2, F3 e F4 escolhem o tipo, e o botão mostra a tecla", async () => {
    await montar(AS_DUAS);
    await irAoFechamento();
    expect(q("tipo-balcao").textContent).toContain("F2");
    await tecla("F2");
    expect(marcado("balcao")).toBe(true);
    await tecla("F4");
    expect(marcado("nfe")).toBe(true);
    await tecla("F3");
    expect(marcado("nfce")).toBe(true);
  });

  it("tipo desligado na loja não muda a escolha nem abre outra coisa", async () => {
    await montar({ nfceHabilitada: true });
    await irAoFechamento();
    await tecla("F4");
    expect(marcado("nfce")).toBe(true);
    expect(q("passo-fechar")).not.toBeNull();
    expect(el.textContent).not.toContain("Enviar à cozinha");
  });

  it("usa a tecla personalizada neste computador", async () => {
    salvarAtalhosNotaPersonalizados(LOJA_ID, aplicarRemapeamentoNota("balcao", "F8", {}).mapa);
    await montar(AS_DUAS);
    await irAoFechamento();
    await tecla("F8");
    expect(marcado("balcao")).toBe(true);
  });

  it("com Pagar em outra tecla, o botão Concluir venda mostra a tecla nova", async () => {
    salvarAtalhosPersonalizadosPdv(LOJA_ID, aplicarRemapeamento("pagar", "F7", {}).mapa);
    await montar(AS_DUAS);
    await clicar([...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01")));
    expect(q("btn-finalizar-f12").textContent).toContain("F7");
  });
});

describe("PDV: fora do fechamento as mesmas teclas seguem como antes", () => {
  const abrirMesa = async () => {
    await montar(AS_DUAS);
    await clicar([...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01")));
  };

  it("na conta aberta, F2 foca a busca", async () => {
    await abrirMesa();
    await tecla("F2");
    expect(document.activeElement).toBe(el.querySelector("#pdv-busca-global"));
  });

  it("na conta aberta, F3 abre a consulta de preço", async () => {
    await abrirMesa();
    await tecla("F3");
    expect(document.querySelector('[data-testid="consulta-preco-busca"]')).not.toBeNull();
  });

  it("na conta aberta, F4 abre a Nova venda", async () => {
    await abrirMesa();
    await tecla("F4");
    expect(document.querySelector('[data-testid="nova-venda-busca"]')).not.toBeNull();
  });

  it("tecla apertada antes do fechamento não escolhe o tipo de nota", async () => {
    await montar(AS_DUAS);
    await clicar([...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01")));
    await clicar(q("btn-finalizar-f12"));
    await tecla("F4"); // passo Pagamento
    expect(q("passo-fechar")).toBeNull();
  });

  it("no Pagamento, F4 não abre Nova venda nem sai do recebimento", async () => {
    await abrirMesa();
    await clicar(q("btn-finalizar-f12"));
    await tecla("F4");
    expect(q("receber-pagamento-valor")).not.toBeNull();
    expect(document.querySelector('[data-testid="nova-venda-busca"]')).toBeNull();
  });

  it("no Pagamento, a tecla trocada para Nova venda também fica bloqueada", async () => {
    salvarAtalhosPersonalizadosPdv(LOJA_ID, aplicarRemapeamento("novaVenda", "F7", {}).mapa);
    await abrirMesa();
    await clicar(q("btn-finalizar-f12"));
    await tecla("F7");
    expect(q("receber-pagamento-valor")).not.toBeNull();
    expect(document.querySelector('[data-testid="nova-venda-busca"]')).toBeNull();
  });

  it("trocar a tecla geral não muda a do fechamento, e vice-versa", async () => {
    salvarAtalhosPersonalizadosPdv(LOJA_ID, aplicarRemapeamento("buscar", "F6", {}).mapa);
    await montar(AS_DUAS);
    await irAoFechamento();
    await tecla("F2");
    expect(marcado("balcao")).toBe(true);
  });
});
