// @vitest-environment jsdom
// Esc na conta aberta volta ao mapa de mesas (mesmo que o botão "Sair"), pela tecla e pelo
// rodapé; com uma janela por cima, o Esc fica com a janela e a conta continua aberta.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = window.matchMedia || ((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
globalThis.ResizeObserver = globalThis.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
globalThis.IntersectionObserver = globalThis.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
vi.setConfig({ testTimeout: 60000 });

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); document.body.innerHTML = ""; root = el = null; localStorage.clear(); });

const AGORA = new Date().toISOString();
const ORDERS = [{ id: "P1", lojaId: 9, table: "Mesa 01", command: "C-P1", status: "delivered", paymentStatus: "open", createdAtISO: AGORA, updatedAtISO: AGORA, items: [{ productId: 45, name: "Burger", price: 50, quantity: 1 }] }];
const FORMAS = [{ id: 1, nome: "Dinheiro", tipo: "dinheiro", active: true }];

const esperar = async () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const tecla = async (key, extra = {}, alvo = window) => {
  await act(async () => { alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...extra })); });
  await esperar();
};
const botaoEscDoRodape = () => [...el.querySelectorAll("button")].find((b) => (b.textContent || "").replace(/\s/g, "") === "EscVoltar");
const contaAberta = () => q("voltar-mesas") !== null;

async function abrirMesa01() {
  const { default: CashierPdv } = await import("./CashierPdv.jsx");
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<CashierPdv orders={ORDERS} formasPagamento={FORMAS} lojaInfo={{ id: 9, nome: "Burger Station" }}
    currentUser={{ id: 1, name: "Admin", role: "admin", accessIds: ["cashier", "admin"] }} caixaAberto={{ id: 1 }} />));
  await esperar();
  const mesa = [...el.querySelectorAll("button")].find((b) => (b.getAttribute("title") || "").startsWith("Mesa 01"));
  await act(async () => { mesa.click(); });
  await esperar();
  expect(contaAberta()).toBe(true);
}

describe("PDV: Esc volta da conta aberta", () => {
  it("pela tecla Esc", async () => {
    await abrirMesa01();
    await tecla("Escape");
    expect(contaAberta()).toBe(false);
  });

  it("deixa a tela exatamente como o botão Sair, que mostra a tecla", async () => {
    const tela = () => el.innerHTML;
    await abrirMesa01();
    expect(q("voltar-mesas").textContent).toContain("Esc");
    await act(async () => { q("voltar-mesas").click(); });
    await esperar();
    const depoisDoSair = tela();
    act(() => root.unmount()); el.remove(); localStorage.clear();

    await abrirMesa01();
    await tecla("Escape");
    expect(tela()).toBe(depoisDoSair);
  });

  it("com o foco no campo de busca ou no CPF", async () => {
    await abrirMesa01();
    await tecla("Escape", {}, el.querySelector("input"));
    expect(contaAberta()).toBe(false);
  });

  it("pelo botão Esc · Voltar do rodapé", async () => {
    await abrirMesa01();
    await act(async () => { botaoEscDoRodape().click(); });
    await esperar();
    expect(contaAberta()).toBe(false);
  });

  it("com Desconto aberto, o Esc fecha a janela e a conta continua; o segundo Esc sai", async () => {
    await abrirMesa01();
    await tecla("F5");
    await tecla("Escape", {}, q("modal-desconto"));
    expect(q("modal-desconto")).toBeNull();
    expect(contaAberta()).toBe(true);
    await tecla("Escape");
    expect(contaAberta()).toBe(false);
  });

  it("janela aberta e foco fora dela: a conta não sai por baixo", async () => {
    await abrirMesa01();
    await tecla("F11"); // Sangria / suprimento
    await tecla("Escape");
    expect(contaAberta()).toBe(true);
  });

  it("com um diálogo de fora da tela por cima, não sai", async () => {
    await abrirMesa01();
    const dialogo = document.createElement("div");
    dialogo.setAttribute("aria-modal", "true");
    document.body.appendChild(dialogo);
    await tecla("Escape");
    expect(contaAberta()).toBe(true);
  });

  it("Esc já usado por outra parte da tela, ou tecla segurada, não sai", async () => {
    await abrirMesa01();
    const usar = (e) => e.preventDefault();
    document.addEventListener("keydown", usar);
    await tecla("Escape", {}, document.body);
    document.removeEventListener("keydown", usar);
    await tecla("Escape", { repeat: true });
    expect(contaAberta()).toBe(true);
  });

  it("no passo de pagamento, o Esc volta só um passo", async () => {
    await abrirMesa01();
    await tecla("F9");
    expect(q("receber-pagamento-valor")).not.toBeNull();
    await tecla("Escape");
    expect(q("receber-pagamento-valor")).toBeNull();
    expect(contaAberta()).toBe(true);
  });
});
