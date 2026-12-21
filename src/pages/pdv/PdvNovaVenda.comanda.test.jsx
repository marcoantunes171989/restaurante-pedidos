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
    expect(normalizarComanda("101", "HAM")).toBe("HAM-000101");
    expect(normalizarComanda(" ham-000101 ", "HAM")).toBe("HAM-000101");
    expect(normalizarComanda("101", "")).toBe("101");
    expect(comandaValida("HAM-000101")).toBe(true);
    expect(comandaValida("HAM000101")).toBe(false);
    expect(comandaValida("XX")).toBe(false);
  });

  it("zeros à esquerda não contam: 2, 02, 0002 e 000002 são a mesma comanda", () => {
    for (const digitado of ["2", "02", "0002", "000002", "HAM-2", "ham-0002"]) {
      expect(normalizarComanda(digitado, "HAM")).toBe("HAM-000002");
    }
  });

  it("até 4 dígitos (sem contar zeros à esquerda): 12345 e 0 não viram comanda", () => {
    expect(comandaValida(normalizarComanda("9999", "HAM"))).toBe(true);
    expect(comandaValida(normalizarComanda("12345", "HAM"))).toBe(false);
    expect(comandaValida(normalizarComanda("0", "HAM"))).toBe(false);
    expect(comandaValida("HAM-990001")).toBe(false);
  });

  it("com o cadastro, devolve o código EXATO cadastrado (mesmo com outro padrão de zeros)", () => {
    const comandas = [{ codigo: "HAM-0002", lojaId: 9, ativo: true }];
    expect(normalizarComanda("2", "HAM", { comandas, lojaId: 9 })).toBe("HAM-0002");
    expect(normalizarComanda("000002", "HAM", { comandas, lojaId: 9 })).toBe("HAM-0002");
    expect(normalizarComanda("3", "HAM", { comandas, lojaId: 9 })).toBe("HAM-000003");
  });
});

describe("Nova venda em Mesa: mesa e comanda cadastradas", () => {
  const MESAS = [{ id: 1, numero: 4, active: true }];
  it("exige mesa cadastrada e comanda; manda a mesa e a comanda informadas", async () => {
    const { onCriar } = await montar({ mesas: MESAS });
    const abaMesa = [...el.querySelectorAll("button")].find((b) => b.textContent.trim() === "Mesa");
    await act(async () => { abaMesa.click(); });
    await act(async () => { q("novavenda-produto-7").click(); });
    // Mesa inexistente e sem comanda: bloqueado.
    await digitar(q("nova-venda-mesa"), "9");
    expect(q("nova-venda-erro-mesa").textContent).toContain("não está cadastrada");
    await digitar(q("nova-venda-comanda"), "101");
    expect(q("nova-venda-cozinha").disabled).toBe(true);
    // Mesa cadastrada + comanda: libera.
    await digitar(q("nova-venda-mesa"), "4");
    expect(q("nova-venda-erro-mesa")).toBeNull();
    await act(async () => { q("nova-venda-cozinha").click(); });
    expect(onCriar).toHaveBeenCalledTimes(1);
    const dado = onCriar.mock.calls[0][0];
    expect(dado.table).toBe("Mesa 04");
    expect(dado.command).toBe("HAM-000101");
  });
  it("sem comanda não envia, em nenhum canal", async () => {
    const { onCriar } = await montar({ mesas: MESAS });
    await act(async () => { q("novavenda-produto-7").click(); });
    expect(q("nova-venda-cozinha").disabled).toBe(true);
    expect(q("nova-venda-receber").disabled).toBe(true);
    expect(onCriar).not.toHaveBeenCalled();
  });
});

describe("Nova venda balcão com peso variável e comanda", () => {
  it("comanda ANTES da pesagem: a pesagem já mostra a comanda e a venda vai vinculada a ela", async () => {
    const { onCriar } = await montar();
    await digitar(q("nova-venda-comanda"), "101");
    expect(q("nova-venda-comanda-vinculo").textContent).toContain("HAM-000101");
    await pesarPrato();
    expect(titulosPesagem.at(-1)).toBe("Nova venda · comanda HAM-000101");
    expect(q("prato-comanda").textContent).toBe("Comanda HAM-000101");
    expect(q("nova-venda-aviso-sem-comanda")).toBeNull();
    await act(async () => { q("nova-venda-receber").click(); });
    expect(onCriar).toHaveBeenCalledWith(expect.objectContaining({
      table: "Balcão", command: "HAM-000101",
      items: [expect.objectContaining({ name: "Refeição por kg", unidade: "kg", quantity: 0.642 })],
    }));
  });

  it("comanda DEPOIS da pesagem: avisa que o prato está sem comanda e vincula quando a comanda é lida", async () => {
    const { onCriar } = await montar();
    await pesarPrato();
    expect(titulosPesagem.at(-1)).toMatch(/comanda pode ser informada depois/);
    expect(q("nova-venda-aviso-sem-comanda")).toBeTruthy();
    expect(el.querySelector('[data-testid="linha-prato-pesado"]').textContent).toContain("Sem comanda");
    await digitar(q("nova-venda-comanda"), "HAM-000303");
    expect(q("nova-venda-aviso-sem-comanda")).toBeNull();
    expect(q("prato-comanda").textContent).toBe("Comanda HAM-000303");
    await act(async () => { q("nova-venda-receber").click(); });
    expect(onCriar.mock.calls[0][0]).toMatchObject({ table: "Balcão", command: "HAM-000303" });
  });

  it("digitar 2, 02 ou 000002 acha a mesma comanda cadastrada e a venda usa o código do cadastro", async () => {
    const comandasRegistradas = [{ codigo: "HAM-000002", lojaId: 9, ativo: true }, { codigo: "HAM-000005", lojaId: 9, ativo: true }];
    for (const digitado of ["2", "02", "000002"]) {
      const { onCriar } = await montar({ comandasRegistradas });
      await pesarPrato();
      await digitar(q("nova-venda-comanda"), digitado);
      expect(q("nova-venda-comanda-erro")).toBeNull();
      expect(q("nova-venda-comanda-vinculo").textContent).toContain("HAM-000002");
      await act(async () => { q("nova-venda-receber").click(); });
      expect(onCriar.mock.calls[0][0]).toMatchObject({ table: "Balcão", command: "HAM-000002" });
      act(() => root.unmount()); el.remove(); root = el = null;
    }
  });

  it("comanda que não existe no cadastro ou com mais de 4 dígitos é recusada", async () => {
    const comandasRegistradas = [{ codigo: "HAM-000002", lojaId: 9, ativo: true }];
    const { onCriar } = await montar({ comandasRegistradas });
    await pesarPrato();
    await digitar(q("nova-venda-comanda"), "9");
    await act(async () => { q("nova-venda-comanda").dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(q("nova-venda-comanda-erro").textContent).toMatch(/não está cadastrada/);
    await digitar(q("nova-venda-comanda"), "12345");
    expect(q("nova-venda-receber").disabled).toBe(true);
    await act(async () => { q("nova-venda-comanda").dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    expect(q("nova-venda-comanda-erro").textContent).toMatch(/até 4 dígitos/);
    expect(onCriar).not.toHaveBeenCalled();
  });

  it("sem comanda NÃO deixa receber (comanda obrigatória)", async () => {
    const { onCriar } = await montar();
    await pesarPrato();
    expect(q("nova-venda-receber").disabled).toBe(true);
    await act(async () => { q("nova-venda-receber").click(); });
    expect(onCriar).not.toHaveBeenCalled();
  });

  it("comanda inválida bloqueia Receber e explica o formato", async () => {
    const { onCriar } = await montar();
    await pesarPrato();
    await digitar(q("nova-venda-comanda"), "XX");
    expect(q("nova-venda-receber").disabled).toBe(true); // bloqueia já enquanto digita
    await act(async () => { q("nova-venda-comanda").dispatchEvent(new FocusEvent("focusout", { bubbles: true })); }); // saiu do campo
    expect(q("nova-venda-comanda-erro").textContent).toMatch(/até 4 dígitos.*HAM-000002/);
    expect(q("nova-venda-receber").disabled).toBe(true);
    expect(onCriar).not.toHaveBeenCalled();
  });

  it("comanda que já tem conta aberta: avisa que os itens entram nela", async () => {
    const contaDaComanda = vi.fn((cmd) => (cmd === "HAM-000101" ? { titulo: "Balcão", total: 64.13, mesmaConta: true } : null));
    await montar({ contaDaComanda });
    await digitar(q("nova-venda-comanda"), "HAM-000101");
    expect(contaDaComanda).toHaveBeenCalledWith("HAM-000101");
    expect(q("nova-venda-comanda-vinculo").textContent).toMatch(/Já tem conta aberta .*64,13.*os itens entram nela/);
  });

  it("o campo da comanda existe em todos os canais (inclusive mesa)", async () => {
    await montar();
    expect(q("nova-venda-comanda")).toBeTruthy();
    const mesa = [...el.querySelectorAll("button")].find((b) => b.textContent === "Mesa");
    await act(async () => { mesa.click(); });
    expect(q("nova-venda-comanda")).toBeTruthy();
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
