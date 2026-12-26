// @vitest-environment jsdom
// Tara por cliente nas duas telas de pesagem: com 2+ tipos de prato, o operador escolhe o prato de cada
// lançamento; e o que foi posto na balança fora da venda (configuração, item tirado) não vira cobrança errada.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

import PdvPesarPrato from "./PdvPesarPrato";
import PdvPesagemComanda from "./PdvPesagemComanda";
import { definirPesoSimulado, salvarConfigBalanca } from "../../lib/balanca/conexaoBalanca";
import { marcarBalancaVazia } from "../../lib/balanca/pesagemAutomatica";
import { reiniciarSimulador } from "../../lib/balanca/simuladorBalanca";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

const PRODUTOS = [
  { id: 90, name: "Refeição por kg", price: 79.9, active: true, operacao: { vendaPorPeso: true } },
  { id: 7, name: "Refri lata", price: 7, active: true, category: "Bebidas" },
];
const RASO = { id: "raso", nome: "Prato raso", taraKg: 0.35 };
const FUNDO = { id: "fundo", nome: "Prato fundo", taraKg: 0.5 };
// O cliente anterior usou o prato fundo: a configuração ainda guarda essa tara.
const balanca = (extra = {}) => salvarConfigBalanca(1, { ativa: true, conexao: "simulada", produtoId: 90, recipientes: [RASO, FUNDO], recipienteId: "fundo", taraKg: 0.5, ...extra });

let raiz; let el;
beforeEach(() => { localStorage.clear(); reiniciarSimulador(); marcarBalancaVazia(); });
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; });

const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const qs = (id) => [...el.querySelectorAll(`[data-testid="${id}"]`)];
const esperar = (ms) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });
async function ate(cond, ms = 6000) {
  for (let t = 0; t < ms; t += 100) { if (cond()) return true; await esperar(100); }
  return cond();
}
const clicar = (alvo) => act(async () => { alvo.click(); });
const enter = (alvo = document.activeElement) => act(async () => { alvo.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
const escolher = async (id) => { q(`recipiente-${id}`).focus(); await clicar(q(`recipiente-${id}`)); };
const digitar = (campo, valor) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
  campo.dispatchEvent(new Event("input", { bubbles: true }));
});
async function montar(no) {
  el = document.createElement("div"); document.body.appendChild(el); raiz = createRoot(el);
  await act(async () => raiz.render(no));
}
const desmontar = () => act(async () => { raiz.unmount(); el.remove(); });

async function pesarPrato() {
  const onLancar = vi.fn(async () => true);
  await montar(<PdvPesarPrato products={PRODUTOS} lojaId={1} onLancar={onLancar} onFechar={() => {}} />);
  return onLancar;
}
async function pesagemComanda() {
  const onLancarNaComanda = vi.fn(async () => true);
  await montar(<PdvPesagemComanda products={PRODUTOS} lojaId={1} prefixoLoja="HAM" onLancarNaComanda={onLancarNaComanda} onFechar={() => {}} />);
  return onLancarNaComanda;
}
async function lerComanda(valor) {
  await digitar(q("pesagem-comanda"), valor);
  await enter(q("pesagem-comanda"));
}
const tirarDaLista = () => clicar(el.querySelector('[aria-label="Tirar o prato da lista"]'));

describe("Pesar prato: a tara é escolhida a cada cliente", () => {
  it("automático: prato já na balança espera a escolha e, depois do lançamento, a escolha zera", async () => {
    balanca();
    definirPesoSimulado(0.942);
    const primeiro = await pesarPrato();
    await esperar(1500);
    expect(primeiro).not.toHaveBeenCalled();
    expect(q("tara-destaque").textContent).toMatch(/Escolha o prato/);
    expect(q("recipiente-fundo").getAttribute("aria-pressed")).toBe("false");
    await enter(window);
    expect(primeiro).not.toHaveBeenCalled();
    await escolher("raso");
    expect(await ate(() => primeiro.mock.calls.length === 1)).toBe(true);
    expect(primeiro.mock.calls[0][1]).toMatchObject({ taraKg: 0.35, pesoLiquidoKg: 0.592 });

    await desmontar();
    definirPesoSimulado(0); marcarBalancaVazia();
    definirPesoSimulado(0.942);
    const segundo = await pesarPrato();
    await esperar(1500);
    expect(segundo).not.toHaveBeenCalled();
    expect(q("tara-destaque").textContent).toMatch(/Escolha o prato/);
  });

  it("manual: Enter só lança depois da escolha, e o foco sai do botão do prato", async () => {
    balanca({ autoLancar: false });
    definirPesoSimulado(0.942);
    const onLancar = await pesarPrato();
    await esperar(300);
    await enter(window);
    await esperar(300);
    expect(onLancar).not.toHaveBeenCalled();
    expect(q("lancar-prato").disabled).toBe(true);
    await escolher("raso");
    expect(document.activeElement).toBe(q("modal-pesar-prato"));
    expect(q("tara-destaque").textContent).toContain("Prato raso · 350 g");
    expect(await ate(() => !q("lancar-prato").disabled)).toBe(true);
    await enter();
    expect(onLancar).toHaveBeenCalledTimes(1);
    expect(onLancar.mock.calls[0][1]).toMatchObject({ taraKg: 0.35 });
  });

  it("com um tipo só, segue como antes", async () => {
    balanca({ recipientes: [RASO], recipienteId: "raso", taraKg: 0.35 });
    definirPesoSimulado(0.942);
    const onLancar = await pesarPrato();
    expect(await ate(() => onLancar.mock.calls.length === 1)).toBe(true);
    expect(q("tara-destaque")).toBeNull();
  });

  it("prato vazio cadastrado pela balança: ao sair da configuração exige esvaziar, nem com Enter entra", async () => {
    for (const autoLancar of [true, false]) {
      balanca({ autoLancar, recipientes: [], recipienteId: null, taraKg: 0 });
      definirPesoSimulado(0); marcarBalancaVazia();
      const onLancar = await pesarPrato();
      await clicar(el.querySelector('[aria-label="Configurar balança"]'));
      definirPesoSimulado(0.35); // prato vazio
      await clicar(q("recipiente-ler"));
      expect(await ate(() => q("recipiente-gramas").value === "350")).toBe(true);
      await digitar(q("recipiente-nome"), "Prato raso");
      await clicar(q("recipiente-salvar")); // adicionou, mas não tocou em "Usar"
      await clicar(q("ir-para-pesagem"));
      await esperar(1200);
      await enter(window);
      await esperar(300);
      expect(onLancar).not.toHaveBeenCalled();
      expect(q("resultado-pesagem").textContent).toMatch(autoLancar ? /Tire o prato da balança/ : /Tire o prato e aperte Enter com a balança vazia/);

      definirPesoSimulado(0);
      if (!autoLancar) await enter(window); // manual: pesa de novo e vê a balança vazia
      await esperar(900);
      definirPesoSimulado(0.6);
      if (!autoLancar) { await enter(window); await esperar(300); await enter(window); }
      expect(await ate(() => onLancar.mock.calls.length === 1)).toBe(true);
      await desmontar();
    }
  });
});

describe("Pesagem por comanda: tara por cliente, item tirado e configuração", () => {
  it("2 tipos: espera a escolha (mesmo com o prato já na balança) e zera depois de lançar", async () => {
    balanca();
    definirPesoSimulado(0.942);
    const onLancar = await pesagemComanda();
    await lerComanda("101");
    await esperar(1500);
    expect(qs("pesagem-linha-prato")).toHaveLength(0);
    expect(q("pesagem-estado").textContent).toMatch(/Escolha o prato/);
    await escolher("raso");
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    expect(document.activeElement).toBe(q("tela-pesagem-comanda"));
    expect(q("tara-destaque").textContent).toContain("Prato raso · 350 g");
    await enter();
    expect(onLancar).toHaveBeenCalledTimes(1);
    expect(onLancar.mock.calls[0][0].items[0].pesagem).toMatchObject({ taraKg: 0.35 });
    await esperar(800);
    definirPesoSimulado(0);
    await esperar(800);
    definirPesoSimulado(0.8); // próximo cliente
    await esperar(1500);
    expect(qs("pesagem-linha-prato")).toHaveLength(0);
    expect(q("tara-destaque").textContent).toMatch(/Escolha o prato/);
  });

  it("2 tipos: tirar o item sem levantar o prato libera a troca e pesa de novo, uma linha só", async () => {
    balanca();
    definirPesoSimulado(0.942);
    await pesagemComanda();
    await escolher("raso");
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    await tirarDaLista();
    await esperar(1200);
    expect(qs("pesagem-linha-prato")).toHaveLength(0);
    expect(q("pesagem-estado").textContent).toMatch(/Escolha o prato/);
    await escolher("fundo");
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    await esperar(1200);
    expect(qs("pesagem-linha-prato")).toHaveLength(1);
    expect(q("pesagem-linha-prato").textContent).toContain("0,442 kg");
  });

  it("sem tipos: item tirado com o prato na balança volta a ser pesado, sem lançar sozinho", async () => {
    balanca({ recipientes: [], recipienteId: null, taraKg: 0.3 });
    const onLancar = await pesagemComanda();
    await lerComanda("101");
    definirPesoSimulado(0.942);
    expect(await ate(() => !!q("pesagem-contagem"))).toBe(true);
    await tirarDaLista();
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    expect(q("pesagem-contagem")).toBeNull();
    await esperar(4500);
    expect(onLancar).not.toHaveBeenCalled();
    expect(qs("pesagem-linha-prato")).toHaveLength(1);
  });

  it("tirar o item de um prato que já saiu não duplica o que está na balança", async () => {
    balanca({ recipientes: [], recipienteId: null, taraKg: 0.3 });
    await pesagemComanda();
    definirPesoSimulado(0.942);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    definirPesoSimulado(0); await esperar(800);
    definirPesoSimulado(0.7);
    expect(await ate(() => qs("pesagem-linha-prato").length === 2)).toBe(true);
    await tirarDaLista(); // o primeiro, que já saiu da balança
    await esperar(1500);
    expect(qs("pesagem-linha-prato")).toHaveLength(1);
    expect(q("pesagem-linha-prato").textContent).toContain("0,400 kg");
  });

  it("Limpar com o prato na balança: não recaptura, pede para tirar", async () => {
    balanca({ recipientes: [], recipienteId: null, taraKg: 0.3 });
    await pesagemComanda();
    definirPesoSimulado(0.942);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    await clicar(q("pesagem-limpar"));
    await esperar(1500);
    expect(qs("pesagem-linha-prato")).toHaveLength(0);
    expect(q("pesagem-estado").textContent).toMatch(/Tire o prato/);
  });

  it("sobra de poucos gramas conta como balança vazia e libera o próximo prato", async () => {
    balanca({ recipientes: [], recipienteId: null, taraKg: 0.3 });
    await pesagemComanda();
    definirPesoSimulado(0.942);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    definirPesoSimulado(0.004); await esperar(800); // farelo na balança
    definirPesoSimulado(0.7);
    expect(await ate(() => qs("pesagem-linha-prato").length === 2)).toBe(true);
  });

  it("trocar de comanda zera o prato escolhido", async () => {
    balanca();
    await pesagemComanda();
    await lerComanda("101");
    await escolher("raso");
    expect(q("recipiente-raso").getAttribute("aria-pressed")).toBe("true");
    await lerComanda("102");
    expect(q("recipiente-raso").getAttribute("aria-pressed")).toBe("false");
    expect(q("tara-destaque").textContent).toMatch(/Escolha o prato/);
  });

  it("Sair com prato não lançado: a próxima pesagem exige a balança vazia", async () => {
    balanca({ recipientes: [], recipienteId: null, taraKg: 0.3 });
    await pesagemComanda();
    definirPesoSimulado(0.942);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    await clicar(q("pesagem-sair"));
    await desmontar();
    await pesagemComanda();
    await esperar(1500);
    expect(qs("pesagem-linha-prato")).toHaveLength(0);
    expect(q("pesagem-estado").textContent).toMatch(/Tire o prato/);
  });

  it("prato vazio deixado na configuração não entra como comida ao tocar em Pronto", async () => {
    balanca({ recipientes: [], recipienteId: null, taraKg: 0 });
    await pesagemComanda();
    await clicar(el.querySelector('[aria-label="Configurar balança"]'));
    definirPesoSimulado(0.35);
    await clicar(q("recipiente-ler"));
    expect(await ate(() => q("recipiente-gramas").value === "350")).toBe(true);
    await digitar(q("recipiente-nome"), "Prato raso");
    await clicar(q("recipiente-salvar"));
    await clicar(q("ir-para-pesagem"));
    await esperar(1500);
    expect(qs("pesagem-linha-prato")).toHaveLength(0);
    expect(q("pesagem-estado").textContent).toMatch(/Tire o prato/);
    definirPesoSimulado(0); await esperar(800);
    definirPesoSimulado(0.6);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
  });
});
