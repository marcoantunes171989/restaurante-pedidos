// @vitest-environment jsdom
// Confere que a tecla PRESSIONADA respeita o remapeamento feito na tela "Atalhos do
// Caixa" (Configurações → Atalhos do caixa) — ver src/lib/pdvAtalhosLayout.js. O caixa
// continua decidindo tudo pela tecla PADRÃO de cada ação; só a tecla física que o
// dispara muda.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aplicarRemapeamento, salvarAtalhosPersonalizadosPdv,
  aplicarRemapeamentoCtrl, salvarAtalhosCtrlPersonalizados,
} from "../../lib/pdvAtalhosLayout";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 }); // a 1ª importação do PDV completo é lenta quando a suíte roda em paralelo (mesmo padrão de CashierPdv.nota.test.jsx)

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; localStorage.clear(); });

const LOJA_ID = 9;
const AGORA = new Date().toISOString();
const ORDERS = [{ id: "P1", lojaId: LOJA_ID, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 45, name: "Burger", price: 50, quantity: 1 }] }];
const FORMAS = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }];

async function montar() {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={FORMAS} lojaInfo={{ id: LOJA_ID, nome: "Burger Station" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const tecla = async (key, extra = {}) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra })); });
// Fecha um modal próprio (ex.: PdvDesconto) que trata Escape no próprio onKeyDown
// (bubble via React, não no listener global de CashierPdv) — precisa ser disparado
// num elemento DENTRO da árvore, não em window, pra bolhar pelo container do React.
const fecharComEscNoElemento = async (elemento) => act(async () => { elemento.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

async function abrirMesa01() {
  const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
  await act(async () => { mesa.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

/** Abre "Receber pagamento" (F9 padrão) e lança o valor cheio, pra ter um pagamento pra estornar. */
async function lancarPagamentoCheio() {
  await act(async () => { q("btn-finalizar-f12")?.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
  const valorQueFalta = [...el.querySelectorAll("button")].find((b) => (b.textContent || "").startsWith("Valor que falta"));
  await act(async () => { valorQueFalta?.click(); });
  await act(async () => { q("receber-pagamento-lancar")?.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
}

describe("PDV: atalhos fixos remapeados (tela Atalhos do Caixa)", () => {
  it("sem remapeamento: F5 abre Desconto (comportamento padrão, sem regressão)", async () => {
    await montar();
    await abrirMesa01();
    await tecla("F5");
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(q("modal-desconto")).not.toBeNull();
  });

  it("com Desconto remapeado para F9 (trocado com Pagar): a tecla F9 abre Desconto, e F5 passa a abrir Pagar", async () => {
    const { mapa } = aplicarRemapeamento("desconto", "F9", {});
    salvarAtalhosPersonalizadosPdv(LOJA_ID, mapa);

    await montar();
    await abrirMesa01();

    await tecla("F9");
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(q("modal-desconto")).not.toBeNull();
    expect(q("receber-pagamento-valor")).toBeNull(); // F9 não abriu mais "Pagar"

    // fecha o Desconto (Esc) antes de testar a outra tecla
    await fecharComEscNoElemento(q("modal-desconto"));
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });

    await tecla("F5");
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(q("receber-pagamento-valor")).not.toBeNull(); // F5 agora abre "Pagar" (trocado)
    expect(q("modal-desconto")).toBeNull();
  });
});

describe("PDV: Ctrl+E remapeado (tela Atalhos do Caixa)", () => {
  it("sem remapeamento: Ctrl+E pede o PIN pra estornar (comportamento padrão, sem regressão)", async () => {
    await montar();
    await abrirMesa01();
    await lancarPagamentoCheio();

    await tecla("e", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(q("modal-senha-supervisor")).not.toBeNull();
  });

  it("com Estornar remapeado para Ctrl+R (atribuição simples, SEM swap — Ctrl+E fica órfão): " +
     "Ctrl+R pede o PIN, e o Ctrl+E antigo NÃO faz mais nada", async () => {
    const { mapa } = aplicarRemapeamentoCtrl("estornar", "ctrl+r", {});
    salvarAtalhosCtrlPersonalizados(LOJA_ID, mapa);

    await montar();
    await abrirMesa01();
    await lancarPagamentoCheio();

    // a tecla antiga (órfã) não pode disparar o estorno por engano
    await tecla("e", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(q("modal-senha-supervisor")).toBeNull();

    // a tecla nova funciona
    await tecla("r", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(q("modal-senha-supervisor")).not.toBeNull();
  });
});
