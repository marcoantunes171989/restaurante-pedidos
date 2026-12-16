// @vitest-environment jsdom
// A finalizadora "iFood" é só da integração: não pode sair na pré-conta como forma que o
// cliente aceita pagar no caixa (achado em HML, 16/12/2026).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const espera = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const AGORA = new Date().toISOString();

it("a pré-conta lista as formas do caixa, sem o iFood", async () => {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(
    <CashierPdv
      orders={[{ id: "P1", lojaId: 9, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 1, name: "Burger", price: 50, quantity: 1 }] }]}
      formasPagamento={[{ id: 1, nome: "Dinheiro" }, { id: 2, nome: "PIX" }, { id: 3, nome: "iFood", tipo: "ifood" }]}
      lojaInfo={{ id: 9, nome: "Burger Station" }}
      currentUser={{ id: 24, name: "Caixa", role: "cashier", accessIds: ["cashier"] }}
      caixaAberto={{ id: 1, valorAbertura: 100 }} fetchMovimentosCaixa={async () => []} notify={() => {}} auditar={() => {}}
    />,
  ));
  await espera(50);
  await act(async () => { [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01")).click(); });
  await espera();
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F10", bubbles: true })); });
  await espera();

  const cupom = document.querySelector('[data-testid="pre-conta-iframe"]').getAttribute("srcdoc");
  expect(cupom).toContain("Dinheiro · PIX");
  expect(cupom).not.toContain("iFood");
});
