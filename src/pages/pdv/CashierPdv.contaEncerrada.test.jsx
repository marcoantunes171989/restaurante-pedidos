// @vitest-environment jsdom
// A conta é identificada pela mesa: o que foi lançado nesta tela (pagamento, desconto, cupom) não pode
// passar para o próximo cliente quando a conta é encerrada por outro caminho (outro aparelho, Pedidos,
// juntar mesas).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const AGORA = new Date().toISOString();
const pedido = (id, extra = {}) => ({
  id, lojaId: 9, table: "Mesa 01", command: `C-${id}`, status: "delivered", paymentStatus: "open",
  createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 1, name: "Burger", price: 50, quantity: 1 }], ...extra,
});
const FORMAS = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }];
const espera = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

let CashierPdv;
const avisos = [];
const desenhar = async (orders) => {
  await act(async () => root.render(<CashierPdv orders={orders} formasPagamento={FORMAS} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 24, name: "Caixa", role: "cashier", accessIds: ["cashier"] }} caixaAberto={{ id: 1, valorAbertura: 100 }}
    fetchMovimentosCaixa={async () => []} notify={(t, m) => avisos.push(m)} auditar={() => {}} />));
  await espera(30);
};
const abrirMesa = async () => {
  const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
  await act(async () => { mesa.click(); });
  await espera();
};
const tecla = async (key) => {
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
  await espera(10);
};

async function montar() {
  ({ default: CashierPdv } = await import("./CashierPdv.jsx"));
  avisos.length = 0;
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
}

/** Lança R$ 20,00 em dinheiro na conta aberta, sem finalizar. */
async function lancarParcela() {
  await act(async () => { el.querySelector('[data-testid="btn-finalizar-f12"]').click(); }); // → Pagamento
  await espera();
  await tecla("1");
  const campo = el.querySelector('[data-testid="receber-pagamento-valor"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "20,00");
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { el.querySelector('[data-testid="receber-pagamento-lancar"]').click(); });
  await espera(10);
}

describe("conta encerrada por outro caminho", () => {
  it("o pagamento lançado não passa para o próximo cliente da mesa, e o operador é avisado", async () => {
    await montar();
    await desenhar([pedido("P1")]);
    await abrirMesa();
    await lancarParcela();
    expect(document.body.textContent).toContain("20,00");

    await desenhar([pedido("P1", { paymentStatus: "paid" })]);
    expect(avisos.join(" | ")).toMatch(/Mesa 01 foi encerrada/);

    await desenhar([pedido("P1", { paymentStatus: "paid" }), pedido("P2")]);
    await abrirMesa();
    expect(document.body.textContent).not.toContain("20,00");
  });

  it("uma releitura vazia dos pedidos não apaga o que foi lançado", async () => {
    await montar();
    await desenhar([pedido("P1")]);
    await abrirMesa();
    await lancarParcela();

    await desenhar([]);
    await desenhar([pedido("P1")]);
    await abrirMesa();
    expect(document.body.textContent).toContain("20,00");
    expect(avisos.join(" | ")).not.toMatch(/foi encerrada/);
  });
});
