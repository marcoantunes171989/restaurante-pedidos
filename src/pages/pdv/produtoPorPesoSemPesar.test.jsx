// @vitest-environment jsdom
// Achado testando em HML (07/12/2026): clicar no produto "Vendido por peso" na Nova venda
// lançava 1 unidade a R$ 79,90 sem pesar. Agora, em todo lugar que lista produtos no caixa,
// o produto por peso abre a pesagem — o peso vem só da balança.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

import { ModalIncluirProduto } from "./PdvModais";
import PdvNovaVenda from "./PdvNovaVenda";
import { salvarConfigBalanca } from "../../lib/balanca/conexaoBalanca";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root; let el;
const QUILO = { id: 132, name: "Refeição por kg (teste balança)", price: 79.9, active: true, operacao: { vendaPorPeso: true }, category: "Buffet" };
const REFRI = { id: 7, name: "Refri lata", price: 7, active: true, category: "Buffet" };
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const montar = async (jsx) => { el = document.createElement("div"); document.body.appendChild(el); root = createRoot(el); await act(async () => root.render(jsx)); };
afterEach(() => { act(() => root?.unmount()); el?.remove(); root = el = null; localStorage.clear(); });
const botaoComTexto = (txt) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(txt));

describe("produto por peso nunca entra sem pesar", () => {
  it("Adicionar item: pede a pesagem em vez de lançar", async () => {
    const onIncluir = vi.fn();
    const onPesarProduto = vi.fn();
    await montar(<ModalIncluirProduto products={[QUILO, REFRI]} onIncluir={onIncluir} onPesarProduto={onPesarProduto} onFechar={() => {}} />);
    await act(async () => botaoComTexto("Refeição por kg").click());
    expect(onIncluir).not.toHaveBeenCalled();
    expect(onPesarProduto).toHaveBeenCalledWith(QUILO, expect.objectContaining({ comanda: "" }));
  });

  it("Nova venda: abre a pesagem e o carrinho recebe o prato em kg", { timeout: 15000 }, async () => {
    salvarConfigBalanca(9, { ativa: true, conexao: "simulada", taraKg: 0.3 });
    const onCriar = vi.fn();
    await montar(<PdvNovaVenda products={[QUILO, REFRI]} lojaId={9} prefixoLoja="HAM" onCriar={onCriar} onFechar={() => {}} />);
    // Toda venda exige comanda ANTES do produto (cadastro vazio = sem conferência de cadastro).
    const digitarNo = (id, valor) => act(async () => {
      const c = document.querySelector(`[data-testid="${id}"]`);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(c, valor);
      c.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { botaoComTexto("Refeição por kg").click(); });
    await digitarNo("vincular-comanda", "7");
    await act(async () => { document.querySelector('[data-testid="vincular-confirmar"]').click(); await esperar(300); });
    expect(document.querySelector('[data-testid="modal-pesar-prato"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="linha-prato-pesado"]')).toBeNull();

    // balança simulada com 0,942 kg → 0,642 kg líquido
    const campo = document.querySelector('[data-testid="peso-simulado"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, "0,942");
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // o cliente põe o prato: o peso para e o prato entra sozinho no carrinho (sem Enter)
    await act(async () => { document.querySelector('[data-testid="sim-colocar"]').click(); });
    for (let i = 0; i < 40 && document.querySelector('[data-testid="modal-pesar-prato"]'); i += 1) await act(async () => { await esperar(100); });

    expect(document.querySelector('[data-testid="modal-pesar-prato"]')).toBeNull();
    const linha = document.querySelector('[data-testid="linha-prato-pesado"]');
    expect(linha.textContent).toContain("0,642 kg");
    expect(linha.textContent).toMatch(/51,30/);

    // F9 (receber) manda o item em kg para criar a venda
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "F9" })); });
    const { items } = onCriar.mock.calls[0][0];
    expect(items[0]).toMatchObject({ productId: 132, quantity: 0.642, price: 79.9, unidade: "kg" });
  });
});
