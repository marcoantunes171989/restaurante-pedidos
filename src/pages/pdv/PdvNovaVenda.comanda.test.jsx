// @vitest-environment jsdom
// Venda balcão com produto de peso variável: a comanda do cliente (cartão) pode ser informada ANTES
// ou DEPOIS da pesagem, e a venda fica vinculada a ela (pedido do usuário, 07/12/2026).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { comandaValida, normalizarComanda } from "./pdvHelpers";

// A pesagem em si tem testes próprios (PdvPesarPrato.test.jsx): aqui ela "lança" um prato pronto.
const PRATO = { pesoBrutoKg: 0.942, taraKg: 0.3, pesoLiquidoKg: 0.642, precoKg: 79.9, total: 51.3, ok: true };
const titulosPesagem = [];
vi.mock("./PdvPesarPrato", () => ({
  default: ({ produtoFixo, contaTitulo, onLancar }) => {
    titulosPesagem.push(contaTitulo);
    return <button type="button" data-testid="pesagem-falsa" onClick={() => onLancar(produtoFixo, PRATO)}>lançar prato</button>;
  },
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PRODUTOS = [
  { id: 132, name: "Refeição por kg", price: 79.9, active: true, category: "Buffet", operacao: { vendaPorPeso: true } },
  { id: 7, name: "Refri lata", price: 7, active: true, category: "Buffet" },
];

let root, el;
afterEach(() => { if (root) act(() => root.unmount()); el?.remove(); root = el = null; titulosPesagem.length = 0; });
const q = (id) => el.querySelector(`[data-testid="${id}"]`);
const espera = (ms = 10) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
async function digitar(campo, valor) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(campo, valor);
    campo.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function montar(extra = {}) {
  const { default: PdvNovaVenda } = await import("./PdvNovaVenda.jsx");
  const onCriar = vi.fn();
  el = document.createElement("div"); document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => root.render(<PdvNovaVenda products={PRODUTOS} prefixoLoja="HAM" lojaId={9} onCriar={onCriar} {...extra} />));
  return { onCriar };
}
async function pesarPrato() {
  await act(async () => { q("novavenda-produto-132").click(); });
  await act(async () => { q("pesagem-falsa").click(); });
  await espera();
}

describe("normalizarComanda / comandaValida", () => {
  it("leitor que manda só o número ganha o prefixo da loja; formato PREFIXO-NÚMERO", () => {
    expect(normalizarComanda("990001", "HAM")).toBe("HAM-990001");
    expect(normalizarComanda(" ham-990001 ", "HAM")).toBe("HAM-990001");
    expect(normalizarComanda("990001", "")).toBe("990001");
    expect(comandaValida("HAM-990001")).toBe(true);
    expect(comandaValida("HAM990001")).toBe(false);
    expect(comandaValida("XX")).toBe(false);
  });
});

describe("Nova venda em Mesa sem comanda", () => {
  it("manda a mesa escolhida com um código automático (antes ia comanda vazia e o pedido era recusado)", async () => {
    const { onCriar } = await montar();
    const abaMesa = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Mesa");
    await act(async () => { abaMesa.click(); });
    await digitar(el.querySelector('input[placeholder="Ex.: 04"]'), "4");
    await act(async () => { q("novavenda-produto-7").click(); });
    await act(async () => { q("nova-venda-cozinha").click(); });
    expect(onCriar).toHaveBeenCalledTimes(1);
    const dado = onCriar.mock.calls[0][0];
    expect(dado.table).toBe("Mesa 04");
    expect(dado.command).toMatch(/^HAM-\d{6}$/);
  });
});

describe("Nova venda balcão com peso variável e comanda", () => {
  it("comanda ANTES da pesagem: a pesagem já mostra a comanda e a venda vai vinculada a ela", async () => {
    const { onCriar } = await montar();
    await digitar(q("nova-venda-comanda"), "990001");
    expect(q("nova-venda-comanda-vinculo").textContent).toContain("HAM-990001");
    await pesarPrato();
    expect(titulosPesagem.at(-1)).toBe("Nova venda · comanda HAM-990001");
    expect(q("prato-comanda").textContent).toBe("Comanda HAM-990001");
    expect(q("nova-venda-aviso-sem-comanda")).toBeNull();
    await act(async () => { q("nova-venda-receber").click(); });
    expect(onCriar).toHaveBeenCalledWith(expect.objectContaining({
      table: "Balcão", command: "HAM-990001",
      items: [expect.objectContaining({ name: "Refeição por kg", unidade: "kg", quantity: 0.642 })],
    }));
  });

  it("comanda DEPOIS da pesagem: avisa que o prato está sem comanda e vincula quando a comanda é lida", async () => {
    const { onCriar } = await montar();
    await pesarPrato();
    expect(titulosPesagem.at(-1)).toMatch(/comanda pode ser informada depois/);
    expect(q("nova-venda-aviso-sem-comanda")).toBeTruthy();
    expect(el.querySelector('[data-testid="linha-prato-pesado"]').textContent).toContain("Sem comanda");
    await digitar(q("nova-venda-comanda"), "HAM-123456");
    expect(q("nova-venda-aviso-sem-comanda")).toBeNull();
    expect(q("prato-comanda").textContent).toBe("Comanda HAM-123456");
    await act(async () => { q("nova-venda-receber").click(); });
    expect(onCriar.mock.calls[0][0]).toMatchObject({ table: "Balcão", command: "HAM-123456" });
  });

  it("sem comanda continua possível (código automático da loja)", async () => {
    const { onCriar } = await montar();
    await pesarPrato();
    await act(async () => { q("nova-venda-receber").click(); });
    expect(onCriar.mock.calls[0][0].command).toMatch(/^HAM-\d{6}$/);
  });

  it("comanda inválida bloqueia Receber e explica o formato", async () => {
    const { onCriar } = await montar();
    await pesarPrato();
    await digitar(q("nova-venda-comanda"), "XX");
    expect(q("nova-venda-receber").disabled).toBe(true); // bloqueia já enquanto digita
    await act(async () => { q("nova-venda-comanda").dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }); // saiu do campo
    expect(q("nova-venda-comanda-erro").textContent).toMatch(/HAM-000001/);
    expect(q("nova-venda-receber").disabled).toBe(true);
    expect(onCriar).not.toHaveBeenCalled();
  });

  it("comanda que já tem conta aberta: avisa que os itens entram nela", async () => {
    const contaDaComanda = vi.fn((cmd) => (cmd === "HAM-990001" ? { titulo: "Balcão", total: 64.13, mesmaConta: true } : null));
    await montar({ contaDaComanda });
    await digitar(q("nova-venda-comanda"), "HAM-990001");
    expect(contaDaComanda).toHaveBeenCalledWith("HAM-990001");
    expect(q("nova-venda-comanda-vinculo").textContent).toMatch(/Já tem conta aberta .*64,13.*os itens entram nela/);
  });

  it("o campo da comanda só existe no balcão (retirada/delivery/mesa têm a própria identificação)", async () => {
    await montar();
    expect(q("nova-venda-comanda")).toBeTruthy();
    const mesa = [...el.querySelectorAll("button")].find((b) => b.textContent === "Mesa");
    await act(async () => { mesa.click(); });
    expect(q("nova-venda-comanda")).toBeNull();
  });
});

describe("Nova venda — comanda conferida no cadastro da loja", () => {
  const CADASTRO = [{ codigo: "HAM-000001", lojaId: 9, ativo: true }];
  it("não cadastrada bloqueia; só o número de uma cadastrada vira HAM-000001 com ✓", async () => {
    const { onCriar } = await montar({ comandasRegistradas: CADASTRO });
    await pesarPrato();
    await digitar(q("nova-venda-comanda"), "HAM-000077");
    await act(async () => { q("nova-venda-comanda").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(q("nova-venda-comanda-erro").textContent).toMatch(/não está cadastrada/);
    expect(q("nova-venda-receber").disabled).toBe(true);
    await digitar(q("nova-venda-comanda"), "1");
    await act(async () => { q("nova-venda-comanda").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(q("nova-venda-comanda").value).toBe("HAM-000001");
    expect(q("nova-venda-comanda-vinculo").textContent).toMatch(/Cadastrada/);
    await act(async () => { q("nova-venda-receber").click(); });
    expect(onCriar.mock.calls[0][0].command).toBe("HAM-000001");
  });
});
