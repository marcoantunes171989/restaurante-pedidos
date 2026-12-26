// @vitest-environment jsdom
// Etapa 4 da V3 (seção 4.2/6): teclas 1–9 escolhem a forma de pagamento pela posição,
// e Ctrl+E estorna o último pagamento lançado — sempre com PIN de supervisor.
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

const AGORA = new Date().toISOString();
const ORDERS = [{ id: "P1", lojaId: 9, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 45, name: "Burger", price: 50, quantity: 1 }] }];
const FORMAS = [
  { id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true },
  { id: 2, nome: "PIX", tipo: "pix", active: true },
  { id: 3, nome: "Crédito", tipo: "credito", active: true },
];

async function montar({ supabase } = {}) {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={FORMAS} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }} supabase={supabase} />));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
}
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const btn = (txt) => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === txt);
const tecla = async (key, extra = {}) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, ...extra })); });

/** Digita um valor em reais no campo "Valor a pagar" e clica em Lançar (tela Receber Pagamento). */
async function lancarValor(valor) {
  const campo = q("receber-pagamento-valor");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { q("receber-pagamento-lancar").click(); });
}

async function abrirMesaEIrParaPagamento() {
  const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
  await act(async () => { mesa.click(); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  await act(async () => { q("btn-finalizar-f12").click(); }); // → Pagamento
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

describe("PDV: atalhos do fechamento (Etapa 4 da V3)", () => {
  it("tecla física 1 seleciona a 1ª forma de pagamento (Dinheiro)", async () => {
    await montar({});
    await abrirMesaEIrParaPagamento();
    await tecla("1");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(btn("Dinheiro")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("tecla física 2 seleciona a 2ª forma de pagamento (PIX)", async () => {
    await montar({});
    await abrirMesaEIrParaPagamento();
    await tecla("2");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(btn("PIX")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("Esc no passo de pagamento volta pros produtos, mesmo sem nada focado na tela (ex.: depois de escolher a forma pela tecla 1-9, sem clique nenhum)", async () => {
    await montar({});
    await abrirMesaEIrParaPagamento();
    await tecla("1"); // escolhe forma pelo teclado — não move o foco do DOM
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(q("receber-pagamento-valor")).not.toBeNull();
    await tecla("Escape");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(q("receber-pagamento-valor")).toBeNull();
  });

  it("conta quitada ignora 1–9: a forma não muda e o troco continua na tela", async () => {
    await montar({});
    await abrirMesaEIrParaPagamento();
    await tecla("1");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    await lancarValor("10000"); // R$ 100 em dinheiro numa conta menor
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(el.textContent).toContain("Troco a devolver");
    await tecla("2");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(btn("Dinheiro")?.getAttribute("aria-pressed")).toBe("true");
    expect(btn("PIX")?.getAttribute("aria-pressed")).toBe("false");
    expect(el.textContent).toContain("Troco a devolver");
  });

  it("Ctrl+E sem nenhum pagamento lançado não abre nada", async () => {
    await montar({});
    await abrirMesaEIrParaPagamento();
    await tecla("e", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(q("modal-senha-supervisor")).toBeNull();
  });

  it("Ctrl+E com um pagamento lançado abre o PIN; PIN certo estorna o pagamento", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true, usuario: { id: 9, nome: "Marcos Supervisor" } }, error: null });
    await montar({ supabase: { rpc } });
    await abrirMesaEIrParaPagamento();
    await tecla("1"); // escolhe Dinheiro
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    await lancarValor("50");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(el.textContent).toContain("Pagamentos lançados (1)");

    await tecla("e", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(q("modal-senha-supervisor")).not.toBeNull();

    const pin = el.querySelector('input[aria-label="PIN do supervisor"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(pin, "1234");
      pin.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { q("senha-supervisor-confirmar").click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    expect(rpc).toHaveBeenCalledWith("app_pdv_verificar_pin_supervisor", { p_loja_id: 9, p_pin: "1234" });
    expect(q("modal-senha-supervisor")).toBeNull();
    expect(el.textContent).not.toContain("Pagamentos lançados (1)");
  });

  it("Ctrl+E com PIN incorreto mantém o pagamento (não estorna)", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: false, code: "INVALID_PIN" }, error: null });
    await montar({ supabase: { rpc } });
    await abrirMesaEIrParaPagamento();
    await tecla("1");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    await lancarValor("50");
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    await tecla("e", { ctrlKey: true });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    const pin = el.querySelector('input[aria-label="PIN do supervisor"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(pin, "0000");
      pin.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { q("senha-supervisor-confirmar").click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    expect(q("senha-supervisor-erro")).not.toBeNull();
    expect(el.textContent).toContain("Pagamentos lançados (1)");
  });
});
