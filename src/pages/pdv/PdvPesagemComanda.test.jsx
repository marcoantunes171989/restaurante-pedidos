// @vitest-environment jsdom
// Pesagem por comanda (balcão de comida por quilo): a balança simulada é o emulador da Toledo Prix
// (mesmos bytes do cabo), então estes testes passam pela leitura contínua de verdade.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("qz-tray", () => ({ default: {} }));

import PdvPesagemComanda from "./PdvPesagemComanda";
import { definirPesoSimulado, salvarConfigBalanca } from "../../lib/balanca/conexaoBalanca";
import { marcarBalancaVazia } from "../../lib/balanca/pesagemAutomatica";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30000 });

const PRODUTOS = [
  { id: 132, name: "Refeição por kg", price: 79.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 7, name: "Refri lata", price: 7, active: true, category: "Bebidas" },
  { id: 8, name: "Suco 500 ml", price: 12, active: true, category: "Bebidas" },
];

let raiz, el;
beforeEach(() => { definirPesoSimulado(0); marcarBalancaVazia(); localStorage.clear(); salvarConfigBalanca(9, { ativa: true, conexao: "simulada", taraKg: 0.3, autoLancar: true }); });
afterEach(() => { act(() => raiz?.unmount()); el?.remove(); raiz = el = null; });

const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const qs = (id) => [...el.querySelectorAll(`[data-testid="${id}"]`)];
const esperar = (ms) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function ate(cond, ms = 6000) {
  for (let t = 0; t < ms; t += 100) { if (cond()) return true; await esperar(100); }
  return cond();
}
async function digitar(campo, valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const tecla = (key, alvo = window) => act(async () => { alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });

async function montar(extra = {}) {
  const onLancarNaComanda = vi.fn(async () => true);
  const onReceberAgora = vi.fn();
  const onFechar = vi.fn();
  el = document.createElement("div"); document.body.appendChild(el);
  raiz = createRoot(el);
  await act(async () => raiz.render(<PdvPesagemComanda products={PRODUTOS} lojaId={9} prefixoLoja="HAM"
    onLancarNaComanda={onLancarNaComanda} onReceberAgora={onReceberAgora} onFechar={onFechar} {...extra} />));
  return { onLancarNaComanda, onReceberAgora, onFechar };
}
async function lerComanda(valor) {
  await digitar(q("pesagem-comanda"), valor);
  await tecla("Enter", q("pesagem-comanda"));
}

describe("Pesagem por comanda", () => {
  it("comanda PRIMEIRO: lê o cartão, o prato parado entra e vai sozinho para a comanda; tela pronta para o próximo", async () => {
    const { onLancarNaComanda } = await montar();
    await lerComanda("990001");
    expect(q("pesagem-aviso").textContent).toMatch(/HAM-990001: aguardando o prato/);
    definirPesoSimulado(0.942);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    expect(q("pesagem-contagem")).toBeTruthy();
    expect(await ate(() => onLancarNaComanda.mock.calls.length === 1, 7000)).toBe(true);
    const venda = onLancarNaComanda.mock.calls[0][0];
    expect(venda.command).toBe("HAM-990001");
    expect(venda.items).toEqual([expect.objectContaining({ name: "Refeição por kg", unidade: "kg", quantity: 0.642 })]);
    await esperar(50);
    expect(q("pesagem-comanda").value).toBe("");
    expect(qs("pesagem-linha-prato")).toHaveLength(0);
    expect(q("pesagem-historico").textContent).toContain("HAM-990001");
  });

  it("prato PRIMEIRO: registra o prato, pede a comanda e lança quando o cartão é lido", async () => {
    const { onLancarNaComanda } = await montar();
    definirPesoSimulado(0.942);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    expect(q("pesagem-aviso").textContent).toMatch(/leia a comanda/);
    expect(document.activeElement).toBe(q("pesagem-comanda"));
    await lerComanda("HAM-123456");
    expect(q("pesagem-contagem")).toBeTruthy();
    await act(async () => { q("pesagem-lancar").click(); }); // "Enter agora"
    expect(onLancarNaComanda).toHaveBeenCalledWith({ command: "HAM-123456", items: [expect.objectContaining({ unidade: "kg" })] });
  });

  it("bebida no meio: tocar num produto pausa o lançamento; Enter lança prato + bebida na mesma comanda", async () => {
    const { onLancarNaComanda } = await montar();
    await lerComanda("HAM-990001");
    definirPesoSimulado(0.942);
    expect(await ate(() => !!q("pesagem-contagem"))).toBe(true);
    const bebida = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Refri lata"));
    await act(async () => { bebida.click(); });
    expect(q("pesagem-contagem")).toBeNull();
    expect(q("pesagem-aviso").textContent).toMatch(/pausado/);
    await esperar(4500);
    expect(onLancarNaComanda).not.toHaveBeenCalled(); // pausado de verdade
    await tecla("Enter");
    expect(onLancarNaComanda).toHaveBeenCalledTimes(1);
    expect(onLancarNaComanda.mock.calls[0][0].items).toEqual([
      expect.objectContaining({ unidade: "kg" }),
      expect.objectContaining({ name: "Refri lata", quantity: 1 }),
    ]);
  });

  it("o mesmo prato nunca entra duas vezes: só registra de novo depois de a balança esvaziar", async () => {
    await montar();
    definirPesoSimulado(0.942);
    expect(await ate(() => qs("pesagem-linha-prato").length === 1)).toBe(true);
    await esperar(1500); // prato continua na balança
    expect(qs("pesagem-linha-prato")).toHaveLength(1);
    expect(q("pesagem-estado").textContent).toMatch(/registrado/);
    definirPesoSimulado(0);
    await esperar(800);
    definirPesoSimulado(0.5);
    expect(await ate(() => qs("pesagem-linha-prato").length === 2)).toBe(true);
  });

  it("só bebida, sem comanda: Receber agora (F9) vai para o pagamento com código automático", async () => {
    const { onReceberAgora, onLancarNaComanda } = await montar();
    const suco = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Suco 500 ml"));
    await act(async () => { suco.click(); suco.click(); });
    await tecla("F9");
    expect(onReceberAgora).toHaveBeenCalledWith({ command: expect.stringMatching(/^HAM-\d{6}$/), items: [expect.objectContaining({ name: "Suco 500 ml", quantity: 2 })] });
    expect(onLancarNaComanda).not.toHaveBeenCalled();
  });

  it("sem comanda, Lançar avisa e leva ao campo da comanda", async () => {
    const { onLancarNaComanda } = await montar();
    const refri = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Refri lata"));
    await act(async () => { refri.click(); });
    await act(async () => { q("pesagem-lancar").click(); });
    expect(onLancarNaComanda).not.toHaveBeenCalled();
    expect(q("pesagem-aviso").textContent).toMatch(/Leia a comanda/);
    expect(document.activeElement).toBe(q("pesagem-comanda"));
  });

  it("Esc: primeiro limpa o cliente atual, depois sai — e não chega na tela do caixa por trás", async () => {
    const { onFechar } = await montar();
    const caixaPorTras = vi.fn();
    window.addEventListener("keydown", caixaPorTras);
    await digitar(q("pesagem-comanda"), "HAM-990001");
    await tecla("Escape");
    expect(q("pesagem-comanda").value).toBe("");
    expect(onFechar).not.toHaveBeenCalled();
    await tecla("Escape");
    expect(onFechar).toHaveBeenCalledTimes(1);
    expect(caixaPorTras).not.toHaveBeenCalled();
    window.removeEventListener("keydown", caixaPorTras);
  });

  it("comanda com conta aberta mostra o total que já existe", async () => {
    await montar({ contaDaComanda: (c) => (c === "HAM-990001" ? { titulo: "Balcão", total: 64.13, mesmaConta: true } : null) });
    await digitar(q("pesagem-comanda"), "990001");
    expect(q("pesagem-comanda-vinculo").textContent).toMatch(/Conta aberta: R\$\s*64,13/);
  });
});

describe("Pesagem por comanda — cadastro de comandas e câmera", () => {
  const CADASTRO = [{ codigo: "HAM-000001", lojaId: 9, ativo: true }, { codigo: "HAM-000002", lojaId: 9, ativo: false }];

  it("comanda NÃO cadastrada: avisa e não lança; cadastrada: mostra ✓ Cadastrada e lança", async () => {
    const { onLancarNaComanda } = await montar({ comandasRegistradas: CADASTRO });
    await lerComanda("HAM-000099");
    expect(q("pesagem-comanda-erro").textContent).toMatch(/não está cadastrada/);
    const refri = [...el.querySelectorAll("button")].find((b) => b.textContent.includes("Refri lata"));
    await act(async () => { refri.click(); });
    await act(async () => { q("pesagem-lancar").click(); });
    expect(onLancarNaComanda).not.toHaveBeenCalled();
    await lerComanda("1"); // só o número → HAM-000001
    expect(q("pesagem-comanda").value).toBe("HAM-000001");
    expect(q("pesagem-comanda-cadastrada").textContent).toMatch(/Cadastrada/);
    await act(async () => { q("pesagem-lancar").click(); });
    expect(onLancarNaComanda).toHaveBeenCalledWith({ command: "HAM-000001", items: [expect.objectContaining({ name: "Refri lata" })] });
  });

  it("comanda inativa é recusada com explicação", async () => {
    await montar({ comandasRegistradas: CADASTRO });
    await lerComanda("2");
    expect(q("pesagem-comanda-erro").textContent).toMatch(/inativa/);
  });

  it("botão da câmera: sem câmera no aparelho, digita no leitor e a comanda entra conferida", async () => {
    await montar({ comandasRegistradas: CADASTRO });
    await act(async () => { q("pesagem-camera").click(); });
    expect(document.querySelector('[data-testid="leitor-erro"]').textContent).toMatch(/não acessa a câmera/);
    await digitar(document.querySelector('[data-testid="leitor-digitar"]'), "1");
    await act(async () => { document.querySelector('[data-testid="leitor-usar"]').click(); });
    expect(document.querySelector('[data-testid="leitor-comanda-camera"]')).toBeNull();
    expect(q("pesagem-comanda").value).toBe("HAM-000001");
    expect(q("pesagem-aviso").textContent).toMatch(/HAM-000001: aguardando o prato/);
  });

  it("Esc com a câmera aberta fecha só a câmera", async () => {
    const { onFechar } = await montar();
    await act(async () => { q("pesagem-camera").click(); });
    await tecla("Escape");
    expect(document.querySelector('[data-testid="leitor-comanda-camera"]')).toBeNull();
    expect(onFechar).not.toHaveBeenCalled();
  });
});
