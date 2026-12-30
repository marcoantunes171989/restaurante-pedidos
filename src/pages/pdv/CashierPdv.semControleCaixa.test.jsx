// @vitest-environment jsdom
// Sem controle financeiro do caixa (migration 360): o rodapé do PDV desabilita o F12 e o topo mostra o PDV padrão.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

async function montar(politicaCaixa) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={[]} formasPagamento={[]} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} politicaCaixa={politicaCaixa}
    pdvAtual={{ codigo: "T1", nome: "PDV Teste" }} fetchMovimentosCaixa={async () => []} fecharCaixa={vi.fn()} notify={vi.fn()} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}

describe("PDV sem controle financeiro do caixa", () => {
  it("F12 fica sem botão (e sem agir) e o topo mostra o PDV padrão", async () => {
    await montar({ controla: false });
    expect(el.querySelector('[data-testid="atalho-f12"]')).toBeNull();
    expect(el.querySelector('[data-testid="acao-fechar-caixa"]')).toBeNull();
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", bubbles: true })); });
    expect(el.querySelector('[data-testid="tela-fechamento-caixa"]')).toBeNull();
    expect(el.querySelector('[data-testid="status-caixa"]').textContent).toContain("PDV T1 · PDV Teste");
  });
  it("com controle ligado, o F12 continua ativo", async () => {
    await montar({ controla: true });
    expect(el.querySelector('[data-testid="acao-fechar-caixa"]')).not.toBeNull();
  });
});
