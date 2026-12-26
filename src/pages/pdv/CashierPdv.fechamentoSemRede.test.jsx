// @vitest-environment jsdom
// F12: se o banco não responde na hora de fechar, o caixa não fecha com o esperado errado.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../hooks/useExigirPinSupervisor", () => ({ useExigirPinSupervisor: () => false }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });
const q = (id) => document.querySelector(`[data-testid="${id}"]`);
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const clicar = async (alvo) => { await act(async () => alvo.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))); await esperar(); };

async function fecharPeloF12(fetchMovimentosCaixa) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  const fecharCaixa = vi.fn(async () => null); const notify = vi.fn();
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[{ id: 1, nome: "Dinheiro", active: true }]} lojaInfo={{ id: 9, nome: "Loja" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 5, lojaId: 9, valorAbertura: 100, abertoEmISO: "2026-12-25T10:00:00Z" }}
    fetchMovimentosCaixa={fetchMovimentosCaixa} fecharCaixa={fecharCaixa} notify={notify} />));
  await esperar();
  await clicar(q("atalho-f12"));
  await clicar(q("fechamento-informar"));
  await clicar(q("fechamento-encerrar"));
  return { fecharCaixa, notify };
}

it("sem resposta do banco: avisa e não fecha", async () => {
  const { fecharCaixa, notify } = await fecharPeloF12(vi.fn(async () => { throw new Error("rede"); }));
  expect(notify).toHaveBeenCalledWith("error", expect.stringContaining("Não foi possível conferir"));
  expect(fecharCaixa).not.toHaveBeenCalled();
});

it("com resposta: fecha com o esperado lido do banco", async () => {
  const { fecharCaixa } = await fecharPeloF12(vi.fn(async () => [{ id: 1, tipo: "venda", valor: 50, descricao: "Venda Dinheiro", criadoEmISO: "2026-12-25T11:00:00Z" }]));
  expect(fecharCaixa.mock.calls[0]?.[1]).toBe(150);
});
