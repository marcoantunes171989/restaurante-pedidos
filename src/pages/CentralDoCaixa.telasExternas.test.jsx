// @vitest-environment jsdom
// Caixa Operacional: mesma regra do PDV principal — telas fiscais externas
// (Notas emitidas, Cancelar NFC-e/NF-e, XMLs) só aparecem no menu do checkout
// para administrador (currentUser.superAdmin ou accessIds contendo "admin").
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 30000 });

let root, el;
beforeEach(() => { vi.spyOn(window, "open").mockImplementation(() => null); });
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; vi.restoreAllMocks(); });
const btn = (txt) => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === txt);

const CONTA = { id: "P1", lojaId: 9, table: "Mesa 4 · Salão", command: "C1", status: "delivered", paymentStatus: "open", createdAtISO: "2026-11-20T10:00:00Z", items: [{ productId: 45, name: "X-Salada", price: 25.9, quantity: 2 }] };

async function abrirCheckout(currentUser) {
  const { default: CentralDoCaixa } = await import("./CentralDoCaixa.jsx");
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<CentralDoCaixa lojaInfo={{ id: 9, nome: "Burger Station" }} contas={[CONTA]} totalCom={() => 51.8} haTxt={() => "agora"} numeroPedido={{}} telMascarado={(t) => t}
    formasPagamento={[{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }]} baixarComandas={async () => ({ alertas: [] })} currentUser={currentUser} />));
  await act(async () => { btn("Receber").click(); }); // abre a CashierCheckout (overlay), não a expansão inline do AccountCard
}

describe("Caixa operacional: telas fiscais externas no menu do checkout", () => {
  it("administrador (superAdmin): o botão de menu aparece com as 4 telas", async () => {
    await abrirCheckout({ superAdmin: true });
    const menu = el.querySelector('button[aria-label="Menu"]');
    expect(menu).toBeTruthy();
    await act(async () => { menu.click(); });
    const itens = [...el.querySelectorAll('[role="menuitem"]')].map((b) => b.textContent.trim());
    expect(itens).toEqual(["Notas emitidas", "Cancelar NFC-e", "XMLs fiscais", "Cancelar NF-e"]);
  });

  it("administrador por accessIds (sem superAdmin): também libera o menu", async () => {
    await abrirCheckout({ superAdmin: false, accessIds: ["cashier", "admin"] });
    expect(el.querySelector('button[aria-label="Menu"]')).toBeTruthy();
  });

  it("operador comum: o botão de menu nem aparece", async () => {
    await abrirCheckout({ superAdmin: false, accessIds: ["cashier"] });
    expect(el.querySelector('button[aria-label="Menu"]')).toBeFalsy();
  });

  it("sem usuário identificado: também não aparece", async () => {
    await abrirCheckout(null);
    expect(el.querySelector('button[aria-label="Menu"]')).toBeFalsy();
  });
});
