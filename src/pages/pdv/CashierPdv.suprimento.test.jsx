// @vitest-environment jsdom
// F11 → Suprimento: mesmas regras da sangria (caixa aberto, PIN quando a loja exige, comprovante).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const pin = { exigido: false, verificar: vi.fn() };
vi.mock("../../hooks/useExigirPinSupervisor", () => ({ useExigirPinSupervisor: () => pin.exigido }));
vi.mock("../../lib/supervisorPdv", () => ({ verificarPinSupervisor: (...a) => pin.verificar(...a) }));
const imprimir = vi.fn();
vi.mock("./pdvCuponsTermicos.js", async (original) => ({ ...(await original()), imprimirComprovanteSangria: (...a) => imprimir(...a) }));
vi.mock("qz-tray", () => ({ default: {} }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; vi.clearAllMocks(); pin.exigido = false; });

const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const passar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

async function abrirSuprimento(registrarMovimentoCaixa) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  const movimentos = [{ tipo: "venda", valor: 100, descricao: "Venda Dinheiro · Mesa 01" }];
  await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[]} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 1, name: "Caixa", accessIds: ["cashier"] }} caixaAberto={{ id: 1, valorAbertura: 500 }}
    fetchMovimentosCaixa={async () => movimentos} registrarMovimentoCaixa={registrarMovimentoCaixa} notify={vi.fn()} />));
  await passar();
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F11", bubbles: true })); });
  await passar();
  await act(async () => q("movimento-suprimento").click());
  const campo = q("sangria-valor");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "80,00");
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => q("sangria-confirmar").click());
  await passar();
}

describe("PDV: suprimento pelo F11", () => {
  it("sem PIN exigido grava o suprimento, imprime o comprovante e fecha a janela", async () => {
    const registrar = vi.fn(async () => true);
    await abrirSuprimento(registrar);
    expect(registrar).toHaveBeenCalledWith("suprimento", 80, "Reforço de troco", "");
    expect(imprimir).toHaveBeenCalledWith(expect.objectContaining({ tipo: "suprimento", valor: 80, dinheiroAntes: 600, dinheiroDepois: 680, autorizadoPorNome: "Caixa" }));
    expect(q("modal-sangria")).toBeNull();
  });

  it("com PIN exigido nada é gravado antes da autorização do supervisor", async () => {
    pin.exigido = true;
    const registrar = vi.fn(async () => true);
    await abrirSuprimento(registrar);
    expect(document.body.textContent).toContain("Suprimento de caixa exige o PIN de um supervisor.");
    expect(registrar).not.toHaveBeenCalled();
  });

  it("falha ao gravar mantém a janela aberta e não imprime", async () => {
    await abrirSuprimento(vi.fn(async () => undefined));
    expect(q("modal-sangria")).toBeTruthy();
    expect(imprimir).not.toHaveBeenCalled();
  });
});
