// @vitest-environment jsdom
// Cancelamento de item com PIN do supervisor (achado em HML, 07/12/2026): o prato PESADO
// (comida por quilo) nunca saía da conta — a regra "o peso vem da balança e não pode ser
// alterado" também barrava a remoção (quantidade 0). Item comum já saía.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const pinSupervisorMock = vi.fn(async () => ({ ok: true, usuario: { id: 2, nome: "Marco" } }));
vi.mock("../../lib/supervisorPdv", () => ({ verificarPinSupervisor: (...a) => pinSupervisorMock(...a) }));
vi.mock("qz-tray", () => ({ default: {} }));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; });

const AGORA = new Date().toISOString();
const PRATO = { productId: 132, name: "Refeição por kg", price: 79.9, quantity: 0.642, unidade: "kg", pesagem: { pesoBrutoKg: 0.642, taraKg: 0, precoKg: 79.9 } };
const ORDERS = [
  { id: "P1", lojaId: 9, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA,
    items: [{ productId: 1, name: "Burger", price: 50, quantity: 1 }, PRATO] },
];
const espera = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

async function montar(editarItensPedido, cancelarContaCaixa, supabase = null) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={[]} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 24, name: "Caixa", role: "cashier", accessIds: ["cashier"] }} caixaAberto={{ id: 1, valorAbertura: 100 }}
    fetchMovimentosCaixa={async () => []} supabase={supabase} editarItensPedido={editarItensPedido} cancelarContaCaixa={cancelarContaCaixa} notify={() => {}} auditar={() => {}} />));
  await espera(50);
  const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
  await act(async () => { mesa.click(); });
  await espera();
}

async function digitarPin(pin = "123456") {
  const input = document.querySelector('[data-testid="modal-senha-supervisor"] input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, pin);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { document.querySelector('[data-testid="senha-supervisor-confirmar"]').click(); });
  await espera(30);
}

async function cancelarItemComPin(nome) {
  // ↓ até a linha do item e Del (mesma confirmação do botão de lixeira).
  for (let i = 0; i < 4; i += 1) {
    const foco = el.querySelector('[data-testid="linha-item-foco"]');
    if (foco && foco.textContent.includes(nome)) break;
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
    await espera(10);
  }
  expect(el.querySelector('[data-testid="linha-item-foco"]').textContent).toContain(nome);
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true })); });
  await espera(10);
  const excluir = [...document.querySelectorAll('[aria-label="Confirmar exclusão"] button')].find((b) => b.textContent.includes("Excluir"));
  await act(async () => { excluir.click(); });
  await espera(10);
  const input = document.querySelector('[data-testid="modal-senha-supervisor"] input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "123456");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { document.querySelector('[data-testid="senha-supervisor-confirmar"]').click(); });
  await espera(30);
}

describe("Cancelar item com PIN do supervisor", () => {
  it("prato pesado (kg) sai da conta", async () => {
    const editarItensPedido = vi.fn(async () => true);
    await montar(editarItensPedido);
    await cancelarItemComPin("Refeição por kg");
    expect(pinSupervisorMock).toHaveBeenCalled();
    expect(editarItensPedido).toHaveBeenCalledWith("P1", [expect.objectContaining({ name: "Burger" })]);
  });

  it("item comum continua saindo", async () => {
    const editarItensPedido = vi.fn(async () => true);
    await montar(editarItensPedido);
    await cancelarItemComPin("Burger");
    expect(editarItensPedido).toHaveBeenCalledWith("P1", [expect.objectContaining({ name: "Refeição por kg", unidade: "kg" })]);
  });
});

describe("Cancelar conta com PIN do supervisor (usuário só caixa)", () => {
  it("o PIN digitado vai junto para o servidor conferir e cancelar (migration 304)", async () => {
    const cancelarContaCaixa = vi.fn(async () => ({ ok: true, cancelados: 1 }));
    await montar(vi.fn(async () => true), cancelarContaCaixa);
    const botao = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancelar conta");
    await act(async () => { botao.click(); });
    await espera(10);
    const motivo = [...document.querySelectorAll('[data-testid="modal-cancelar-conta"] button')].find((b) => b.textContent.includes("Desistência do cliente"));
    await act(async () => { motivo.click(); });
    await act(async () => { document.querySelector('[data-testid="continuar-cancelar-conta"]').click(); });
    await espera(10);
    await digitarPin("246810");
    expect(cancelarContaCaixa).toHaveBeenCalledWith(["P1"], "Desistência do cliente", { pin: "246810", autorizadoPor: "Marco", semPin: false });
  });

  it("parâmetro 'Exigir PIN' desmarcado: cancela sem janela de PIN e pede ao servidor conferir (semPin)", async () => {
    const cancelarContaCaixa = vi.fn(async () => ({ ok: true, cancelados: 1 }));
    const supabase = { rpc: vi.fn(async (nome) => (nome === "app_pin_supervisor_config" ? { data: { exigir: false, temSupervisor: false }, error: null } : { data: null, error: { message: "indisponivel" } })) };
    await montar(vi.fn(async () => true), cancelarContaCaixa, supabase);
    const botao = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancelar conta");
    await act(async () => { botao.click(); });
    await espera(10);
    const motivo = [...document.querySelectorAll('[data-testid="modal-cancelar-conta"] button')].find((b) => b.textContent.includes("Desistência do cliente"));
    await act(async () => { motivo.click(); });
    expect(document.querySelector('[data-testid="continuar-cancelar-conta"]').textContent).toBe("Cancelar conta");
    await act(async () => { document.querySelector('[data-testid="continuar-cancelar-conta"]').click(); });
    await espera(30);
    expect(document.querySelector('[data-testid="modal-senha-supervisor"]')).toBeNull();
    expect(cancelarContaCaixa).toHaveBeenCalledWith(["P1"], "Desistência do cliente", { pin: "", autorizadoPor: "Caixa", semPin: true });
  });

  it("erro do servidor (ex.: PIN incorreto) fica na janela do PIN", async () => {
    const cancelarContaCaixa = vi.fn(async () => ({ ok: false, erro: "PIN incorreto." }));
    await montar(vi.fn(async () => true), cancelarContaCaixa);
    const botao = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cancelar conta");
    await act(async () => { botao.click(); });
    await espera(10);
    const motivo = [...document.querySelectorAll('[data-testid="modal-cancelar-conta"] button')].find((b) => b.textContent.includes("Teste"));
    await act(async () => { motivo.click(); });
    await act(async () => { document.querySelector('[data-testid="continuar-cancelar-conta"]').click(); });
    await espera(10);
    await digitarPin();
    expect(document.querySelector('[data-testid="senha-supervisor-erro"]').textContent).toBe("PIN incorreto.");
  });
});

describe('Tecla "−" não remove item sem autorização', () => {
  const tecla = async (key) => {
    const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    await act(async () => { window.dispatchEvent(e); });
    await espera(10);
    return e;
  };

  it("com 1 unidade abre a confirmação de exclusão e não grava nada", async () => {
    const editarItensPedido = vi.fn(async () => true);
    await montar(editarItensPedido);
    for (let i = 0; i < 4; i += 1) {
      if (el.querySelector('[data-testid="linha-item-foco"]')?.textContent.includes("Burger")) break;
      await tecla("ArrowDown");
    }
    await tecla("-");
    expect(document.querySelector('[aria-label="Confirmar exclusão"]')).not.toBeNull();
    expect(editarItensPedido).not.toHaveBeenCalled();
    // com a janela aberta, F5 não pode recarregar a página (perderia parcelas e desconto)
    expect((await tecla("F5")).defaultPrevented).toBe(true);
  });
});
