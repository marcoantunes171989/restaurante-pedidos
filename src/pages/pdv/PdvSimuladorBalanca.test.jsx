// @vitest-environment jsdom
// Cadastro de pratos com tara + simulador, dentro da janela "Pesar prato" (modo manual, para conferir antes de lançar).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

import PdvPesarPrato from "./PdvPesarPrato";
import PdvPesagemComanda from "./PdvPesagemComanda";
import { lerConfigBalanca, salvarConfigBalanca } from "../../lib/balanca/conexaoBalanca";
import { marcarBalancaVazia } from "../../lib/balanca/pesagemAutomatica";
import { reiniciarSimulador } from "../../lib/balanca/simuladorBalanca";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const PRODUTOS = [{ id: 90, name: "Refeição por kg", price: 79.9, active: true, operacao: { vendaPorPeso: true } }];

let raiz; let el;
beforeEach(() => { localStorage.clear(); reiniciarSimulador(); marcarBalancaVazia(); });
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; });

const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const botao = (texto) => [...el.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(texto));
const esperar = (ms) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });
const clicar = (alvo) => act(async () => { alvo.click(); });
const digitar = (id, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(q(id), valor);
  q(id).dispatchEvent(new Event("input", { bubbles: true }));
});
async function montar(no) {
  el = document.createElement("div"); document.body.appendChild(el); raiz = createRoot(el);
  await act(async () => raiz.render(no));
}

describe("pratos com tara e simulador", () => {
  it("cadastra na configuração, escolhe na pesagem e desconta a tara certa", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", autoLancar: false });
    const onLancar = vi.fn(async () => true);
    await montar(<PdvPesarPrato products={PRODUTOS} lojaId={1} onLancar={onLancar} onFechar={() => {}} />);
    await clicar(el.querySelector('[aria-label="Configurar balança"]'));
    await digitar("recipiente-nome", "Prato fundo");
    await digitar("recipiente-gramas", "420");
    await clicar(q("recipiente-salvar"));
    expect(q("linha-recipiente").textContent).toContain("Prato fundo · 420 g");
    await clicar(q("ir-para-pesagem"));
    await esperar(300); // saiu da configuração: a pesagem precisa ver a balança vazia

    await clicar(botao("Prato fundo ·"));
    expect(lerConfigBalanca(1).taraKg).toBe(0.42);

    // O prato do teste é o mesmo tipo cadastrado (420 g) + 480 g de comida.
    await act(async () => {
      const select = q("sim-prato-tipo");
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, lerConfigBalanca(1).recipientes[0].id);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await clicar(botao("Prato médio"));
    await esperar(1800);
    expect(q("sim-bruto").textContent).toBe("0,900 kg");
    expect(q("sim-liquido").textContent).toBe("0,480 kg");
    expect(q("peso-liquido").textContent).toBe("0,480 kg");
    await clicar(q("lancar-prato"));
    expect(onLancar.mock.calls[0][1]).toMatchObject({ pesoBrutoKg: 0.9, taraKg: 0.42, pesoLiquidoKg: 0.48 });
  }, 20000);

  it("Enter num botão do simulador não lança o prato", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada", autoLancar: false });
    const onLancar = vi.fn(async () => true);
    await montar(<PdvPesarPrato products={PRODUTOS} lojaId={1} onLancar={onLancar} onFechar={() => {}} />);
    await clicar(botao("Prato médio"));
    await esperar(1800);
    await act(async () => { q("sim-tirar").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(onLancar).not.toHaveBeenCalled();
  }, 20000);

  it("Pesagem por comanda: com a configuração aberta, o prato vazio posto na balança não entra na lista", async () => {
    salvarConfigBalanca(1, { ativa: true, conexao: "simulada" });
    await montar(<PdvPesagemComanda products={PRODUTOS} lojaId={1} onFechar={() => {}} />);
    await clicar(el.querySelector('[aria-label="Configurar balança"]'));
    const janela = q("modal-pesar-prato");
    await clicar(janela.querySelector('[data-testid="sim-colocar"]'));
    await esperar(2200);
    expect(q("pesagem-linha-prato")).toBeNull();
    await clicar(janela.querySelector('[data-testid="recipiente-ler"]'));
    await esperar(600);
    expect(janela.querySelector('[data-testid="recipiente-gramas"]').value).toBe("350");
  }, 20000);
});
